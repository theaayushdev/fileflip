// Run on an isolated display with a temporary Electron profile. Uses that display's clipboard.
import { clipboard, ClipboardItem } from "electron";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { copyFiles, pasteFiles, clearScreenshots } from "../src/clipboard.js";

export default async function popup({ app, win }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fileflip-popup-"));
  const js = code => win.webContents.executeJavaScript(code);
  const until = async code => {
    for (let i = 0; i < 100; i++) {
      if (await js(code)) return;
      await delay(50);
    }
    throw new Error("Timed out waiting for " + code);
  };
  function shortcut(keyCode) {
    win.webContents.sendInputEvent({type:"keyDown", keyCode, modifiers:["control"]});
    win.webContents.sendInputEvent({type:"keyUp", keyCode, modifiers:["control"]});
  }
  let exitCode = 1;
  try {
    await until('!document.body.classList.contains("closed")');
    assert.equal(win.webContents.getLastWebPreferences().sandbox, true);
    assert.equal(await js('typeof require'), "undefined");
    assert.deepEqual(await js('api.setFiles(["/unexpected.pdf"])'), []);
    assert.equal(await js('api.share(["/unexpected.pdf"]).then(r => r.ok, () => false)'), false);
    app.setPath("downloads", dir);
    const paths = ["id-back.jpg","id-front.png"].map(name => {
      const file = path.join(dir, name);
      fs.copyFileSync(path.join(import.meta.dirname,"../docs/samples",name), file);
      return file;
    });
    await copyFiles(paths);
    shortcut("V");
    await until("files.length === 2");
    assert.deepEqual(await js("files"), paths);
    assert.deepEqual(await js("api.fileSizes([location.href])"), []);
    await js('document.getElementById("reverse").click()');
    await until('files[0].endsWith("id-front.png")');
    await js('bandEl.img.click()');
    assert.equal(await js('!formats.hidden && !busy'), true);
    await js('choices[0].click()');
    assert.equal(await js('api.convert("img",files,{maxKB:300}).then(r => r.ok)'), false);
    await js('api.cancel()');
    await until('!busy');
    assert.equal(await js('result'), null);
    await js('run("pdf")');
    await until('result !== null');
    shortcut("C");
    await until('document.getElementById("out-meta").textContent.includes("Copied")');
    assert.deepEqual(await pasteFiles(), [path.join(dir,"id-front-combined.pdf")]);
    await js('setFiles([])');
    const data = fs.readFileSync(paths[1]);
    await clipboard.write([new ClipboardItem({ "image/png": new Blob([data], { type:"image/png" }) })]);
    shortcut("V");
    await until("files.length === 1");
    const [scratch] = await js("files");
    assert.ok(fs.existsSync(scratch));
    await js('run("pdf")');
    assert.equal(await js("result.files[0]"),path.join(dir,"Screenshot-1.pdf"));
    console.log("PASS sandbox preferences, IPC scope, clipboard, reordering, duplicate job, cancellation, screenshot conversion");
    exitCode = 0;
  } catch (error) { console.error(error); }
  finally {
    fs.rmSync(dir, { recursive:true, force:true });
    clearScreenshots();
    app.exit(exitCode);
  }
}
