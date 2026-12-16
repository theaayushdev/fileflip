// Local, short-lived HTTPS downloads. No filenames in the URL or server logs.
import { createServer } from "node:https";
import { randomBytes, X509Certificate } from "node:crypto";
import { BlockList, isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { open } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";

export function privateAddress(ip) {
  return isIPv4(ip) && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

export function localNetwork(interfaces = networkInterfaces()) {
  const skip = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|wg|zt|tailscale)/i;
  const networks = Object.entries(interfaces)
    .filter(([name]) => !skip.test(name))
    .flatMap(([name, addresses]) => (addresses || []).map(a => ({ ...a, name })))
    .filter(a => !a.internal && privateAddress(a.address) && a.cidr);
  return networks.find(a => /^(wl|en|eth|Wi-Fi|Ethernet)/i.test(a.name)) || networks[0];
}

const escape = name => name.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = names => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>fileflip</title><h1>fileflip</h1>
${names.map((n,i) => `<p><a href="./${i}" download>${escape(n)}</a></p>`).join("")}`;

export async function startShare(files, { network = localNetwork(), signal, onSent, onExpiry } = {}) {
  if (!network) throw new Error("Connect to a private Wi-Fi network.");
  const { address, cidr } = network;
  const loopback = address === "127.0.0.1";
  if (!loopback && !privateAddress(address)) throw new Error("Private network required.");
  const subnet = new BlockList();
  subnet.addSubnet(address, Number(cidr.split("/")[1]));
  const [{ generate }, { default: QRCode }] = await Promise.all([import("selfsigned"), import("qrcode")]);
  const keys = await generate([{ name: "commonName", value: "fileflip" }], {
    keySize: 2048, algorithm: "sha256", notAfterDate: new Date(Date.now() + 3600000),
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "extKeyUsage", serverAuth: true },
      { name: "subjectAltName", altNames: [{ type: 7, ip: address }] },
    ],
  });
  signal.throwIfAborted();
  const token = randomBytes(24).toString("base64url");
  const root = `/${token}/`;
  const names = files.map(f => path.basename(f));
  const handles = new Map();
  let timer;
  let stopped = false;
  const server = createServer({ key: keys.private, cert: keys.cert, minVersion: "TLSv1.2" }, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Connection", "close");
    const reject = () => { res.writeHead(404); res.end(); };
    const remote = req.socket.remoteAddress;
    if (stopped || req.method !== "GET" || !req.url.startsWith(root)) return reject();
    if (!subnet.check(remote) || !(loopback ? remote === address : privateAddress(remote))) return reject();
    if (names.length > 1 && req.url === root) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(page(names));
    }
    const entry = handles.get(req.url);
    if (!entry) return reject();
    // Claim before streaming so concurrent requests can't reuse a link.
    handles.delete(req.url);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": entry.size,
      "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(entry.name),
    });
    const stream = entry.handle.createReadStream({ end: entry.size - 1 });
    res.once("close", () => stream.destroy());
    res.once("finish", () => onSent?.(handles.size));
    stream.on("error", () => res.destroy()).pipe(res);
    if (!handles.size) server.close();
  });
  server.maxConnections = 12;
  server.setTimeout(30000, socket => socket.destroy());
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    for (const { handle } of handles.values()) handle.close().catch(() => {});
    handles.clear();
  }
  try {
    // Pin the selected files. A later rename or symlink swap cannot change the download.
    for (const [i, file] of files.entries()) {
      signal.throwIfAborted();
      const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
      const entry = { handle, name: names[i] };
      handles.set(names.length === 1 ? root : root + i, entry);
      const stat = await handle.stat();
      if (!stat.isFile() || !stat.size) throw new Error("Select a nonempty file.");
      entry.size = stat.size;
    }
    signal.throwIfAborted();
    await new Promise((resolve,reject) => { server.once("error",reject); server.listen(0,address,resolve); });
    signal.throwIfAborted();
    signal.addEventListener("abort", stop, { once: true });
    const url = `https://${address}:${server.address().port}${root}`;
    const svg = await QRCode.toString(url, { type: "svg", margin: 3 });
    signal.throwIfAborted();
    timer = setTimeout(() => { stop(); onExpiry?.(); }, 10 * 60_000);
    const fingerprint = new X509Certificate(keys.cert).fingerprint256;
    return { url, fingerprint, qr: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64") };
  } catch (error) {
    stop();
    throw error;
  }
}
