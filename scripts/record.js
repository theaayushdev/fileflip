// Drives the real fileflip window to capture screenshots and demo-video keyframes.
// Run via: node scripts/make-media.js   (it launches Electron with FILEFLIP_SCRIPT=this file)
import fs from "node:fs";
import path from "node:path";
import { ipcMain, nativeTheme } from "electron";

const OUT = process.env.FILEFLIP_OUT;   // where PNGs + manifest go
const WORK = process.env.FILEFLIP_WORK; // scratch copy of docs/samples (outputs land here)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function record({ app, win, showPopup }) {
  // Keep the window open: success normally auto-closes it.
  ipcMain.removeHandler("close");
  ipcMain.handle("close", () => {});

  const wc = win.webContents;
  const js = (code) => wc.executeJavaScript(code);
  // Capture settled states even when Chromium throttles background animations.
  wc.setBackgroundThrottling(false);
  await wc.insertCSS(`
    * { transition: none !important; }
    .card .flipper, .card .face { transform: none !important; }
    .card:not(.flipped) .back, .card.flipped .front { display: none !important; }
  `);
  const capture = async () => {
    // Drain the previous frame on displays that only repaint on capture.
    await wc.capturePage();
    await wait(120);
    return (await wc.capturePage()).toPNG();
  };
  const save = async (name) => fs.writeFileSync(path.join(OUT, name), await capture());
  const setFiles = async (names) => { await showPopup(names.map((n) => path.join(WORK, n))); await wait(950); };
  const center = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
  const hover = async ([x, y]) => { wc.sendInputEvent({ type: "mouseMove", x, y }); await wait(220); };
  const click = async ([x, y]) => {
    wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
  };
  const waitForResult = async () => {
    for (let i = 0; i < 150; i++) {
      if (await js('document.querySelector("#card.flipped #out-name")?.textContent.length > 0')) {
        wc.invalidate();
        await wait(300);
        return;
      }
      await wait(100);
    }
    throw new Error("Timed out waiting for the result card");
  };
  const cleanOutputs = () => fs.readdirSync(WORK).filter((f) => /combined|^id-card\.(jpg|png)|\(\d\)/.test(f)).forEach((f) => fs.rmSync(path.join(WORK, f)));
  const PARK = [8, 8]; // in the transparent margin: hovers nothing

  await wait(600);

  // ---------- screenshots, light and dark ----------
  for (const theme of ["light", "dark"]) {
    nativeTheme.themeSource = theme;
    await hover(PARK);
    await setFiles([]); await save(`${theme}-empty.png`);
    await setFiles(["id-card.pdf"]); await save(`${theme}-single.png`);
    await setFiles(["id-front.png", "id-back.jpg"]); await save(`${theme}-multi.png`);
    await hover(await center('[data-target="img"] .label'));
    await click(await center('[data-target="img"] .label'));
    await wait(180); await save(`${theme}-hover.png`);
    await click(await center('[data-format="jpg"]')); await waitForResult();
    await hover(PARK); await wait(1400); await save(`${theme}-saved.png`); // after the card has flipped
    cleanOutputs();
  }

  // ---------- demo keyframes (light) ----------
  nativeTheme.themeSource = "light";
  const frames = [];
  const key = async (scene, cursor, ms, extra = {}) => {
    const file = `k${String(frames.length).padStart(3, "0")}.png`;
    fs.writeFileSync(path.join(OUT, "keys", file), await capture());
    frames.push({ file, scene, cursor, ms, ...extra });
  };
  fs.mkdirSync(path.join(OUT, "keys"), { recursive: true });

  // Scene 1: a 2-page PDF → one image under 300 KB
  await hover(PARK);
  await setFiles(["id-card.pdf"]);
  const start = [380, 250];
  await key(1, start, 1400, { appear: true });
  const chip = await center('.sizes button[data-kb="300"]');
  // select the chip directly (synthetic hovers near the buttons can land on IMG)
  await js(`document.querySelector('.sizes button[data-kb="300"]').click()`); await wait(150);
  await key(1, chip, 500, { moveFrom: start });
  await key(1, chip, 300, { press: true });
  const img = await center('[data-target="img"] .label');
  await hover(img); await key(1, img, 500, { moveFrom: chip });
  await click(img); await wait(60); await key(1, img, 500, { press: true });
  const jpg = await center('[data-format="jpg"]');
  await hover(jpg); await key(1, jpg, 1200, { moveFrom: img });
  await click(jpg);
  await waitForResult(); await wait(1300); // the card flips to the result
  await key(1, jpg, 2000);
  const saved = fs.readdirSync(WORK).find((f) => /^id-card\.jpg$/.test(f));
  frames.push({ result: saved && path.join(WORK, saved), scene: 2, ms: 3200 });

  // Scene 3: two photos → one PDF
  await hover(PARK);
  await setFiles(["id-front.png", "id-back.jpg"]);
  await key(3, start, 1300, { appear: true });
  const pdf = await center('[data-target="pdf"] .label');
  await hover(pdf); await key(3, pdf, 600, { moveFrom: start });
  await click(pdf); await wait(60); await key(3, pdf, 400, { press: true });
  await waitForResult(); await wait(950);
  await key(3, pdf, 2200);

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify({ frames, window: win.getContentSize() }, null, 2));
  app.exit(0);
}
