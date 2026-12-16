import { createHash, createPublicKey, verify } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";

// The user supplies a previously trusted publisher public key, never a key from the download.
export async function verifyRelease(artifact, signature, publicKey) {
  const key = createPublicKey(readFileSync(publicKey));
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Expected an Ed25519 publisher key.");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(artifact)) hash.update(chunk);
  if (!verify(null, hash.digest(), key, readFileSync(signature))) throw new Error("Invalid release signature.");
}
