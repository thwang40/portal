#!/usr/bin/env node
/**
 * Encrypt the private app catalog into apps.enc.json for the public site.
 *
 * Usage (from the repo root):
 *   PORTAL_PASSWORD=… node scripts/encrypt.mjs
 *
 * Reads the plaintext catalog from PORTAL_APPS_SOURCE
 * (default: /workspace/portal-private/apps.source.json).
 * Optional: PORTAL_COMPANY_IP, PORTAL_OUT.
 *
 * Never logs the password or the plaintext catalog.
 */
import { webcrypto } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { subtle } = webcrypto;

const ITERATIONS = 210_000;
const HASH = "SHA-256";
const VERSION = 1;
const DEFAULT_SOURCE = "/workspace/portal-private/apps.source.json";
const DEFAULT_IP = "114.33.179.60";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = resolve(process.env.PORTAL_APPS_SOURCE || DEFAULT_SOURCE);
const outPath = resolve(process.env.PORTAL_OUT || resolve(repoRoot, "apps.enc.json"));
const companyIp = String(process.env.PORTAL_COMPANY_IP || DEFAULT_IP).trim();
const password = process.env.PORTAL_PASSWORD;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!password) fail("PORTAL_PASSWORD is not set.");
if (!companyIp) fail("PORTAL_COMPANY_IP is empty.");

const IPV4 =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
if (!IPV4.test(companyIp)) fail("PORTAL_COMPANY_IP is not a valid IPv4 address.");

function bytesToB64(bytes) {
  return Buffer.from(bytes).toString("base64");
}

function randomBytes(n) {
  const out = new Uint8Array(n);
  webcrypto.getRandomValues(out);
  return out;
}

async function deriveWrapKey(secret, salt) {
  const baseKey = await subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: HASH },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function wrapKey(secret, rawDataKey) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wrapKey = await deriveWrapKey(secret, salt);
  const wrapped = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv }, wrapKey, rawDataKey)
  );
  return {
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    wrappedKey: bytesToB64(wrapped),
  };
}

let sourceText;
try {
  sourceText = await readFile(sourcePath, "utf8");
} catch {
  fail("Could not read the app catalog source file. Set PORTAL_APPS_SOURCE if it lives elsewhere.");
}

let catalog;
try {
  catalog = JSON.parse(sourceText);
} catch {
  fail("The app catalog source file is not valid JSON.");
}

if (!catalog || !Array.isArray(catalog.categories) || !Array.isArray(catalog.apps)) {
  fail("The app catalog source file must have categories[] and apps[] arrays.");
}

const payload = new TextEncoder().encode(JSON.stringify(catalog));
const dataKey = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
  "encrypt",
  "decrypt",
]);
const rawDataKey = new Uint8Array(await subtle.exportKey("raw", dataKey));
const dataIv = randomBytes(12);
const ciphertext = new Uint8Array(
  await subtle.encrypt({ name: "AES-GCM", iv: dataIv }, dataKey, payload)
);

const envelope = {
  v: VERSION,
  kdf: { name: "PBKDF2", hash: HASH, iterations: ITERATIONS },
  pw: await wrapKey(password, rawDataKey),
  ip: await wrapKey(companyIp, rawDataKey),
  data: {
    iv: bytesToB64(dataIv),
    ciphertext: bytesToB64(ciphertext),
  },
};

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, JSON.stringify(envelope, null, 2) + "\n", "utf8");
console.log("Wrote encrypted catalog.");
