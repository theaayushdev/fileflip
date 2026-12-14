const api = window.fileflip;
const $ = (id) => document.getElementById(id);
document.body.classList.add(api.platform);

let files = [];
let busy = false;
let focused = null;
let maxKB = Number(localStorage.getItem("maxKB") ?? 300);

const KIND = {
  pdf: { exts: ["pdf"] },
  word: { exts: ["doc", "docx", "odt", "rtf", "txt"] },
  image: { exts: ["png", "jpg", "jpeg", "webp", "bmp", "gif", "tif", "tiff", "avif", "heic", "heif"] },
};
const ext = (p) => p.split(".").pop().toLowerCase();
const base = (p) => p.split(/[\\/]/).pop();
const kindOf = (p) => Object.keys(KIND).find((k) => KIND[k].exts.includes(ext(p))) || "other";
const kb = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB");
const HINT_IDLE = "";
const HINT_EMPTY = "";

// ---------- the three bands: one rounded "sail" on the card's right edge, cut top to bottom ----------

const SVGNS = "http://www.w3.org/2000/svg";
const L = { x: 210, y0: 141, y1: 323 };                      // where the sail meets the card (tucked under its edge)
const OUT = [[254, 35], [448, 77], [456, 334], [282, 405]];  // outer edge: one smooth curve, top to bottom
const BANDS = [
  { target: "pdf", label: "PDF", key: "1", u: [0, 0.35] },
  { target: "docx", label: "DOCX", key: "2", u: [0.35, 0.66] },
  { target: "img", label: "IMG", key: "3", u: [0.66, 1] },
];
const GAP = 3;

const bez = (t) => {
  const m = 1 - t, [a, b, c, d] = OUT;
  return [0, 1].map((k) => m * m * m * a[k] + 3 * m * m * t * b[k] + 3 * m * t * t * c[k] + t * t * t * d[k]);
};
const leftAt = (t) => [L.x, L.y0 + (L.y1 - L.y0) * t];
const fmt = (p) => p.map((v) => v.toFixed(1)).join(" ");

/** A divider: a gentle curve from the card edge to the outer edge, sagging a little like the sketch. */
function divider(t, u, shift, n = 10) {
  const [ax, ay] = leftAt(t), [bx, by] = bez(u);
  const cx = (ax + bx) / 2, cy = (ay + by) / 2 + 11;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, m = 1 - k;
    pts.push([m * m * ax + 2 * m * k * cx + k * k * bx, m * m * ay + 2 * m * k * cy + k * k * by + shift]);
  }
  return pts;
}

function polyLen(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return d;
}

/** Closed polyline with rounded corners: trim r along the path each side of a corner, curve through it. */
function roundedPath(pts, corners) {
  const n = pts.length, P = pts.concat(pts, pts), cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const at = (d) => {
    let i = 1;
    while (cum[i] < d) i++;
    const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f];
  };
  const cs = corners.map(([i, r]) => ({ i: i + n, r })).sort((a, b) => a.i - b.i);
  let d = `M${fmt(at(cum[cs[0].i] + cs[0].r))}`;
  for (let k = 1; k <= cs.length; k++) {
    const prev = cs[k - 1], c = k < cs.length ? cs[k] : { i: cs[0].i + n, r: cs[0].r };
    const s0 = cum[prev.i] + prev.r, s1 = cum[c.i] - c.r;
    for (let j = prev.i + 1; j < c.i; j++) if (cum[j] > s0 && cum[j] < s1) d += ` L${fmt(P[j])}`;
    d += ` L${fmt(at(s1))} Q${fmt(P[c.i])} ${fmt(at(cum[c.i] + c.r))}`;
  }
  return d + " Z";
}

function bandShape(b, i) {
  const top = divider(i / 3, b.u[0], i === 0 ? 0 : GAP);
  const bot = divider((i + 1) / 3, b.u[1], i === 2 ? 0 : -GAP).reverse();
  const outer = [];
  for (let k = 1; k < 24; k++) outer.push(bez(b.u[0] + (b.u[1] - b.u[0]) * (k / 24)));
  const pts = [...top, ...outer, ...bot]; // TL → TR → down the outer curve → BR → BL
  const iTR = top.length - 1, iBR = top.length + outer.length, iBL = pts.length - 1;
  const d = roundedPath(pts, [[0, 10], [iTR, i === 0 ? 20 : 8], [iBR, i === 2 ? 20 : 8], [iBL, 10]]);
  const prog = "M" + [bez(b.u[0] + 0.03), ...outer.slice(1, -1), bez(b.u[1] - 0.03)].map(fmt).join(" L");
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return { d, prog, progLen: polyLen(outer), label: [cx + 3, cy] };
}

const bandEl = {};
BANDS.forEach((b, i) => {
  const g = bandShape(b, i);
  const el = document.createElement("div");
  el.className = "band";
  el.dataset.target = b.target;
  el.style.clipPath = `path("${g.d}")`;
  el.style.transformOrigin = `${L.x}px ${(L.y0 + L.y1) / 2}px`;

  const fill = document.createElement("div");
  fill.className = "fill";

  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("width", "512");
  svg.setAttribute("height", "456");
  const rim = document.createElementNS(SVGNS, "path");
  rim.setAttribute("class", "rim");
  rim.setAttribute("d", g.d);
  const prog = document.createElementNS(SVGNS, "path");
  prog.setAttribute("class", "prog");
  prog.setAttribute("d", g.prog);
  prog.style.strokeDasharray = g.progLen;
  prog.style.strokeDashoffset = g.progLen;
  prog.style.setProperty("--len", g.progLen);
  svg.append(rim, prog);

  const label = document.createElement("div");
  label.className = "label";
  label.style.left = g.label[0] + "px";
  label.style.top = g.label[1] + "px";
  label.innerHTML = `<b></b><small data-hint="${b.target}"></small><kbd></kbd>`;
  label.querySelector("b").textContent = b.label;
  label.querySelector("kbd").textContent = b.key;

  el.append(fill, svg, label);
  el.onclick = () => run(b.target);
  el.onmouseenter = () => setFocus(null);
  $("bands").append(el);
  bandEl[b.target] = el;
});

// ---------- open / close animation ----------

function stagger(opening) {
  const order = opening ? BANDS : [...BANDS].reverse();
  order.forEach((b, i) => (bandEl[b.target].style.transitionDelay = `${(opening ? 90 : 0) + i * 55}ms`));
}
// Wayland overlay: the window covers the screen; put the card under the pointer.
// A window that appears under the pointer gets a mouse event about 50 ms after it is shown
// (main sends "shown" once it is maximized). Positions from before the last resize are stale.
const OVERLAY = new URLSearchParams(location.search).has("overlay");
if (OVERLAY) document.body.classList.add("overlay");
const CARD_CENTRE = { x: 124, y: 232 };
let placed = !OVERLAY;
let pointer = null;
let shown = false;
let waiting = null;
addEventListener("resize", () => (pointer = null));
const track = (e) => {
  pointer = [e.clientX, e.clientY];
  if (waiting) waiting();
};
addEventListener("mousemove", track, true);
addEventListener("mouseover", track, true);
api.onShown(() => { shown = true; if (waiting) waiting(); });

function placeAt([x, y]) {
  const st = $("stage"), m = 8;
  st.style.left = Math.round(Math.min(Math.max(x - CARD_CENTRE.x, m), innerWidth - 512 - m)) + "px";
  st.style.top = Math.round(Math.min(Math.max(y - CARD_CENTRE.y, m), innerHeight - 456 - m)) + "px";
}
function whenPlaced(fn) {
  if (placed) return fn();
  let timer = null;
  const finish = () => {
    waiting = null;
    clearTimeout(timer);
    if (pointer) placeAt(pointer);
    placed = true;
    fn();
  };
  waiting = () => {
    if (!shown) return;
    if (pointer) return finish();
    if (!timer) timer = setTimeout(finish, 400); // no pointer event: stay centred
  };
  waiting();
}

function open() {
  if (!placed) return whenPlaced(open);
  stagger(true);
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("closed")));
  // after the opening, hover should react at once
  setTimeout(() => Object.values(bandEl).forEach((el) => (el.style.transitionDelay = "0ms")), 900);
}
function close() {
  if (busy) return;
  stagger(false);
  document.body.classList.add("closed");
  if (OVERLAY) { placed = false; shown = false; pointer = null; } // shown again later: follow the pointer again
  setTimeout(() => api.close(), 380);
}

// ---------- render ----------

function render() {
  $("empty").hidden = files.length > 0;
  $("single").hidden = files.length !== 1;
  $("multi").hidden = files.length < 2;

  if (files.length === 1) {
    const f = files[0];
    $("doc-ext").textContent = ext(f).toUpperCase().slice(0, 4);
    $("single-name").textContent = base(f);
    $("single-name").title = f;
    const folder = base(f.replace(/[\\/][^\\/]*$/, ""));
    $("single-meta").textContent = folder;
    api.fileSizes([f]).then(([size]) => { if (files[0] === f && size) $("single-meta").textContent = `${kb(size)} · ${folder}`; });
  }
  if (files.length > 1) {
    $("multi-count").textContent = `${files.length} files`;
    $("list").replaceChildren(
      ...files.map((f, i) => {
        const li = document.createElement("li");
        li.innerHTML = `<span class="n"></span><span class="f"></span><button class="x" title="Remove"><svg viewBox="0 0 12 12" width="8" height="8"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>`;
        li.querySelector(".n").textContent = i + 1;
        li.querySelector(".f").textContent = base(f);
        li.querySelector(".f").title = f;
        li.querySelector(".x").onclick = () => setFiles(files.filter((_, j) => j !== i));
        return li;
      })
    );
  }

  // hints, and what makes sense for this selection
  const one = files.length === 1;
  const onlyPdf = one && kindOf(files[0]) === "pdf";
  const onlyDocx = one && ext(files[0]) === "docx";
  const allImages = files.length > 0 && files.every((f) => kindOf(f) === "image");
  setBand("pdf", !files.length || onlyPdf, onlyPdf ? "Already a PDF" : one ? "Save as PDF" : files.length ? "Merge into one" : "");
  setBand("docx", !files.length || onlyDocx, onlyDocx ? "Already a DOCX" : one && !allImages ? "Editable Word" : files.length ? "One page each" : "");
  setBand("img", !files.length, one && !onlyPdf ? "As an image" : files.length ? "Pages side by side" : "");

  document.querySelectorAll(".sizes button").forEach((b) => b.classList.toggle("on", Number(b.dataset.kb) === maxKB));
  $("front-phone").disabled = $("front-folder").disabled = !files.length;
}

function setBand(target, disabled, hint) {
  const el = bandEl[target];
  el.classList.toggle("off", disabled);
  el.classList.remove("working", "done");
  el.querySelector("small").textContent = hint;
}

function setFocus(target) {
  focused = target;
  Object.entries(bandEl).forEach(([t, el]) => el.classList.toggle("focus", t === target));
}

function status(text, tone = "") {
  $("status").className = "status " + tone;
  $("status-text").textContent = text;
}

function showFiles(list) {
  files = list;
  flipBack();
  status(files.length ? HINT_IDLE : HINT_EMPTY);
  render();
}

async function setFiles(list) {
  showFiles(await api.setFiles(list));
}

// ---------- convert ----------

async function run(target) {
  const el = bandEl[target];
  if (busy || el.classList.contains("off")) return;
  if (result) flipBack();
  busy = true;
  Object.values(bandEl).forEach((b) => b.classList.remove("working", "done"));
  el.classList.add("working");
  el.querySelector("small").textContent = "Converting…";
  status("Converting…");

  const res = await api.convert(target, files, { maxKB: target === "img" ? maxKB : 0 });

  busy = false;
  render();
  if (res.ok) {
    el.classList.add("done");
    el.querySelector("small").textContent = "Saved · " + kb(res.size);
    status(`Saved ${res.name}`, "ok");
    showResult(res);
  } else {
    el.querySelector("small").textContent = "Failed";
    status(res.error, "err");
  }
}

// ---------- the back of the card: the result ----------

let result = null;
let draggingOut = false;

/** What the back shows: a converted result, or (Phone on the front) the original files. */
function showResult(res) {
  showBack({ files: [res.out], name: res.name, size: res.size, thumb: res.thumb });
  // let the band show "Saved" for a moment, then turn the card over
  setTimeout(() => result && result.files[0] === res.out && $("card").classList.add("flipped"), 450);
}

function showBack(res) {
  result = res;
  const x = ext(res.name);
  $("thumb").hidden = !res.thumb;
  if (res.thumb) $("thumb").src = res.thumb;
  $("thumb-doc").hidden = !!res.thumb;
  $("thumb-ext").textContent = x.toUpperCase().slice(0, 4);
  $("result").hidden = false;
  $("qr").hidden = true;
  $("phone").classList.remove("on");
  $("out-name").textContent = res.name;
  $("out-name").title = res.out;
  $("out-meta").textContent = `${kb(res.size)} · drag it anywhere`;
}

async function phoneFromFront() {
  if (!files.length || busy) return;
  const sizes = await api.fileSizes(files);
  showBack({ files: [...files], name: files.length === 1 ? base(files[0]) : `${files.length} files`, size: sizes.reduce((a, b) => a + b, 0), thumb: null });
  $("card").classList.add("flipped");
  togglePhone();
}

function flipBack() {
  if (!$("card").classList.contains("flipped") && !result) return;
  $("card").classList.remove("flipped");
  result = null;
  api.stopShare();
}

async function togglePhone() {
  if (!result) return;
  if (!$("qr").hidden) {
    api.stopShare();
    $("qr").hidden = true;
    $("result").hidden = false;
    $("phone").classList.remove("on");
    $("out-meta").textContent = `${kb(result.size)} · drag it anywhere`;
    return;
  }
  $("out-meta").textContent = "Starting…";
  const s = await api.share(result.files);
  if (!result) return;
  if (!s.ok) { $("out-meta").textContent = s.error; return; }
  $("qr-img").src = s.qr;
  $("qr").hidden = false;
  $("result").hidden = true;
  $("phone").classList.add("on");
  $("out-meta").textContent = result.files.length > 1 ? "Scan, then tap each file" : "Scan it on the same Wi-Fi";
}

// ---------- events ----------

document.querySelectorAll(".sizes button").forEach((b) => {
  b.onclick = () => {
    maxKB = Number(b.dataset.kb);
    localStorage.setItem("maxKB", maxKB);
    document.querySelectorAll(".sizes button").forEach((x) => x.classList.toggle("on", x === b));
  };
});
$("reverse").onclick = () => setFiles([...files].reverse());
document.querySelectorAll(".close").forEach((b) => (b.onclick = close));
$("flip-back").onclick = () => { flipBack(); render(); status(files.length ? HINT_IDLE : HINT_EMPTY); };
$("reveal").onclick = () => result && api.showInFolder(result.files[0]);
$("front-phone").onclick = phoneFromFront;
$("front-folder").onclick = () => files.length && api.showInFolder(files[0]);
$("phone").onclick = togglePhone;
$("result").addEventListener("dragstart", (e) => {
  e.preventDefault();
  if (!result) return;
  draggingOut = true;
  api.dragOut(result.files);
});
api.onDragDone(() => { draggingOut = false; $("card").classList.remove("drag"); });
api.onShareSent(() => { if (result) $("out-meta").textContent = "Sent to your phone ✓"; });

// the window is transparent around the shapes: a click on empty space closes, like clicking outside
document.addEventListener("mousedown", (e) => {
  if (e.target === document.body || e.target === document.documentElement || e.target.id === "stage") close();
});

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape") return close();
  if (result && (e.key === "Backspace" || e.key === "ArrowLeft")) { flipBack(); render(); return status(files.length ? HINT_IDLE : HINT_EMPTY); }
  const map = { 1: "pdf", 2: "docx", 3: "img", p: "pdf", d: "docx", i: "img" };
  const t = map[e.key.toLowerCase()];
  if (t) return run(t);
  const usable = BANDS.map((b) => b.target).filter((x) => !bandEl[x].classList.contains("off"));
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && usable.length) {
    e.preventDefault();
    const i = usable.indexOf(focused);
    const next = i < 0 ? (e.key === "ArrowDown" ? 0 : usable.length - 1) : (i + (e.key === "ArrowDown" ? 1 : usable.length - 1)) % usable.length;
    setFocus(usable[next]);
  }
  if (e.key === "Enter" && focused) run(focused);
});

// drag & drop: adds to the current files
const card = $("card");
["dragenter", "dragover"].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (!draggingOut) card.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === "drop" || !e.relatedTarget) card.classList.remove("drag"); }));
document.addEventListener("drop", (e) => {
  if (draggingOut) return;
  const dropped = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  if (dropped.length) setFiles([...files, ...dropped.filter((p) => !files.includes(p))]);
});

api.onFiles((list) => {
  const wasClosed = document.body.classList.contains("closed");
  showFiles(list);
  if (wasClosed) open();
});
api.getFiles().then((list) => { showFiles(list); open(); });
