const api = window.fileflip;
const $ = (id) => document.getElementById(id);
document.body.classList.add(api.platform);

let files = [];
let busy = false;
let closeTimer = null;
let maxKB = Number(localStorage.getItem("maxKB") ?? 300);

const KIND = {
  pdf: { exts: ["pdf"], badge: "pdf" },
  word: { exts: ["doc", "docx", "odt", "rtf", "txt"], badge: "word" },
  image: { exts: ["png", "jpg", "jpeg", "webp", "bmp", "gif", "tif", "tiff", "avif", "heic", "heif"], badge: "image" },
};
const ext = (p) => p.split(".").pop().toLowerCase();
const base = (p) => p.split(/[\\/]/).pop();
const kindOf = (p) => Object.keys(KIND).find((k) => KIND[k].exts.includes(ext(p))) || "other";
const kb = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB");

// ---------- render ----------

function render() {
  $("empty").hidden = files.length > 0;
  $("single").hidden = files.length !== 1;
  $("multi").hidden = files.length < 2;

  if (files.length === 1) {
    const f = files[0];
    $("badge").textContent = ext(f).toUpperCase();
    $("badge").className = "badge " + (KIND[kindOf(f)]?.badge || "");
    $("single-name").textContent = base(f);
    $("single-name").title = f;
    $("single-meta").textContent = "in " + base(f.replace(/[\\/][^\\/]*$/, ""));
  }
  if (files.length > 1) {
    $("multi-count").textContent = `${files.length} files`;
    $("list").replaceChildren(
      ...files.map((f, i) => {
        const li = document.createElement("li");
        li.innerHTML = `<span class="n">${i + 1}</span><span class="f"></span><button class="x" title="Remove"><svg viewBox="0 0 12 12" width="8" height="8"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>`;
        li.querySelector(".f").textContent = base(f);
        li.querySelector(".f").title = f;
        li.querySelector(".x").onclick = () => setFiles(files.filter((_, j) => j !== i));
        return li;
      })
    );
  }

  // hints and what makes sense for this selection
  const one = files.length === 1;
  const onlyPdf = one && kindOf(files[0]) === "pdf";
  const onlyDocx = one && ext(files[0]) === "docx";
  const allImages = files.length > 0 && files.every((f) => kindOf(f) === "image");
  setTarget("pdf", !files.length || onlyPdf, onlyPdf ? "Already a PDF" : one ? "Save as PDF" : "Merge into one PDF");
  setTarget("docx", !files.length || onlyDocx, onlyDocx ? "Already a DOCX" : one && !allImages ? "Editable Word file" : "One page per file");
  setTarget("img", !files.length, one && !onlyPdf ? "As an image" : "Pages side by side");

  document.querySelectorAll(".sizes button").forEach((b) => b.classList.toggle("on", Number(b.dataset.kb) === maxKB));
  requestAnimationFrame(drawWires);
}

function setTarget(target, disabled, hint) {
  const btn = document.querySelector(`.target[data-target="${target}"]`);
  btn.disabled = disabled || busy;
  document.querySelector(`[data-hint="${target}"]`).textContent = hint;
}

/** Curved wires from the right edge of the file box to each option — the lines in the sketch. */
function drawWires(active) {
  const stage = document.querySelector(".stage").getBoundingClientRect();
  const box = $("filebox").getBoundingClientRect();
  const x1 = box.right - stage.left;
  const paths = [...document.querySelectorAll(".target")].map((t, i, all) => {
    const r = t.getBoundingClientRect();
    const y1 = box.top - stage.top + box.height * ((i + 1) / (all.length + 1));
    const x2 = r.left - stage.left;
    const y2 = r.top - stage.top + r.height / 2;
    const mx = (x1 + x2) / 2;
    const on = active === t.dataset.target ? ' class="on"' : "";
    return `<path${on} d="M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}"/>`;
  });
  $("wires").innerHTML = paths.join("");
}

function status(text, tone = "") {
  $("status").className = "status " + tone;
  $("status-text").textContent = text;
}

async function setFiles(list) {
  files = await api.setFiles(list);
  $("reveal").hidden = true;
  status(files.length ? "Pick a format — or press 1, 2, 3" : "Drop files here, or select them and press Ctrl+Alt+C");
  render();
}

// ---------- convert ----------

async function run(target) {
  const btn = document.querySelector(`.target[data-target="${target}"]`);
  if (busy || btn.disabled) return;
  busy = true;
  clearTimeout(closeTimer);
  document.querySelectorAll(".target").forEach((b) => (b.disabled = true));
  btn.classList.add("working");
  drawWires(target);
  $("reveal").hidden = true;
  status("Converting…");

  const res = await api.convert(target, files, { maxKB: target === "img" ? maxKB : 0 });

  busy = false;
  btn.classList.remove("working");
  render();
  drawWires(target);
  if (res.ok) {
    status(`Saved ${res.name} · ${kb(res.size)}`, "ok");
    $("reveal").hidden = false;
    $("reveal").onclick = () => api.showInFolder(res.out);
    scheduleClose();
  } else {
    status(res.error, "err");
  }
}

/** Close a few seconds after success — unless the pointer is resting on the window. */
function scheduleClose() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => (document.querySelector(".panel").matches(":hover") ? scheduleClose() : api.close()), 4000);
}

// ---------- events ----------

document.querySelectorAll(".target").forEach((b) => {
  b.onclick = () => run(b.dataset.target);
  b.onmouseenter = () => !busy && drawWires(b.dataset.target);
  b.onmouseleave = () => !busy && drawWires();
});
document.querySelectorAll(".sizes button").forEach((b) => {
  b.onclick = () => {
    maxKB = Number(b.dataset.kb);
    localStorage.setItem("maxKB", maxKB);
    render();
  };
});
$("reverse").onclick = () => setFiles([...files].reverse());
$("close").onclick = () => api.close();

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return api.close();
  const map = { 1: "pdf", 2: "docx", 3: "img", p: "pdf", d: "docx", i: "img" };
  const t = map[e.key.toLowerCase()];
  if (t && !e.ctrlKey && !e.metaKey && !e.altKey) run(t);
});

// drag & drop: adds to the current files
const fb = $("filebox");
["dragenter", "dragover"].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); fb.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === "drop" || !e.relatedTarget) fb.classList.remove("drag"); }));
document.addEventListener("drop", (e) => {
  const dropped = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  if (dropped.length) setFiles([...files, ...dropped.filter((p) => !files.includes(p))]);
});

api.onFiles((list) => { files = list; $("reveal").hidden = true; status(files.length ? "Pick a format — or press 1, 2, 3" : "Drop files here, or select them and press Ctrl+Alt+C"); render(); });
window.addEventListener("resize", () => drawWires());
api.getFiles().then((list) => { files = list; status(files.length ? "Pick a format — or press 1, 2, 3" : "Drop files here, or select them and press Ctrl+Alt+C"); render(); });
