import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import { test } from "node:test";
import { localNetwork, privateAddress, startShare } from "../src/share.js";
import { validateInputs } from "../src/validate.js";
import { startJob } from "../src/jobs.js";
import { sweepScratch } from "../src/scratch.js";
import { convert } from "../src/converter.js";
import { PDFDocument } from "pdf-lib";

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fileflip-tests-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("only private IPv4 interfaces are eligible", () => {
  for (const ip of ["127.0.0.1", "8.8.8.8", "172.32.1.1", "10.0.0.999", "::1"]) assert.equal(privateAddress(ip), false);
  assert.equal(localNetwork({ eth0: [{address:"203.0.113.2",cidr:"203.0.113.2/24"}] }), undefined);
  assert.equal(localNetwork({ wlan0: [{address:"192.168.1.3",cidr:"192.168.1.3/24"}] }).address, "192.168.1.3");
});

async function share(t, names) {
  const dir = temporary(t);
  const files = names.map(n => path.join(dir, n));
  for (const f of files) fs.writeFileSync(f, "example");
  const controller = new AbortController();
  t.after(() => controller.abort());
  const network = { address: "127.0.0.1", cidr: "127.0.0.1/8" };
  const {url, fingerprint} = await startShare(files, { network, signal: controller.signal });
  assert.match(url, /^https:\/\/127\.0\.0\.1:/);
  assert.equal(url.includes(names[0]), false);
  function download(target = url) {
    return new Promise((resolve, reject) => {
      // Test-only loopback certificate. Match its SHA-256 fingerprint before accepting data.
      const req = https.get(target, { rejectUnauthorized: false, agent: false }, res => {
        assert.equal(res.socket.getPeerCertificate().fingerprint256, fingerprint);
        let body = "";
        res.on("data", chunk => body += chunk);
        res.on("end", () => resolve({status: res.statusCode, body}));
        res.on("error", reject);
      });
      req.on("error", reject);
    });
  }
  return { url, controller, download };
}

test("HTTPS download works once and rejects other routes", async t => {
  const {url, download} = await share(t, ["test.txt"]);
  assert.equal((await download(url + "wrong")).status, 404);
  assert.deepEqual(await download(), {status:200, body:"example"});
  await assert.rejects(download());
});

test("each batch entry is single-use and dismissing the QR revokes pending downloads", async t => {
  const {url, controller, download} = await share(t, ["first.txt","second.txt"]);
  assert.match((await download()).body, /first.txt/);
  assert.equal((await download(url + "0")).status, 200);
  assert.equal((await download(url + "0")).status, 404);
  controller.abort();
  await assert.rejects(download(url + "1"));
});

test("mismatched types and oversized images are refused before conversion", async t => {
  const dir = temporary(t);
  const pdf = path.join(dir, "fake.pdf");
  fs.writeFileSync(pdf, "hello");
  await assert.rejects(validateInputs([pdf]), /match/);
  const doc = await PDFDocument.create();
  doc.addPage([14000,14000]);
  fs.writeFileSync(pdf, await doc.save());
  await assert.rejects(convert("img",[pdf]), /pixels/);
  const word = path.join(dir, "fake.docx");
  fs.writeFileSync(word, "PK");
  await assert.rejects(validateInputs([word]));
  await assert.rejects(validateInputs(Array(101).fill(pdf)), /100/);
});

test("cleanup skips live processes and unrelated directories", t => {
  const dir = temporary(t);
  const live = "private-" + process.pid + "-abcdef";
  const gone = "private-2147483646-abcdef";
  for (const name of [live, gone, "other"]) fs.mkdirSync(path.join(dir, name));
  sweepScratch([dir]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["other", live]);
});

test("jobs can be cancelled and time out", async () => {
  const job = {target:"img", files:["missing.pdf"]};
  const first = startJob(job);
  first.cancel();
  assert.equal((await first.result).error, "Cancelled.");
  assert.equal((await startJob(job, 1).result).error, "Conversion timed out.");
});

test("release verification rejects tampering and a different signer", async t => {
  const { generateKeyPairSync, createHash, sign } = await import("node:crypto");
  const { verifyRelease } = await import("../src/release.js");
  const dir = temporary(t);
  const artifact = path.join(dir, "release");
  const signature = artifact + ".sig";
  const key = artifact + ".pem";
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const format = {type:"spki",format:"pem"};
  fs.writeFileSync(key, publicKey.export(format));
  fs.writeFileSync(artifact, "release");
  fs.writeFileSync(signature, sign(null,createHash("sha256").update("release").digest(),privateKey));
  await verifyRelease(artifact, signature, key);
  fs.writeFileSync(artifact, "changed");
  await assert.rejects(verifyRelease(artifact, signature, key), /Invalid/);
  fs.writeFileSync(artifact, "release");
  fs.writeFileSync(key, generateKeyPairSync("ed25519").publicKey.export(format));
  await assert.rejects(verifyRelease(artifact, signature, key), /Invalid/);
});
