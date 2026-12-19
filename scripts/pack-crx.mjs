import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getVersionInfo } from "./version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function encodeVarint(value) {
  let n = BigInt(value);
  const bytes = [];
  do {
    let byte = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) byte |= 0x80;
    bytes.push(byte);
  } while (n > 0n);
  return Buffer.from(bytes);
}

function encodeTag(fieldNumber, wireType) {
  return encodeVarint((fieldNumber << 3) | wireType);
}

function encodeBytesField(fieldNumber, buf) {
  return Buffer.concat([encodeTag(fieldNumber, 2), encodeVarint(buf.length), buf]);
}

export function deriveExtensionId(publicKeyDer) {
  const hash = crypto.createHash("sha256").update(publicKeyDer).digest();
  const crxId = hash.subarray(0, 16);
  const hex = crxId.toString("hex");
  let id = "";
  for (const ch of hex) {
    id += String.fromCharCode(97 + Number.parseInt(ch, 16));
  }
  return { crxId, extensionId: id };
}

export function packCrx3(zipBytes, privateKeyPem) {
  const privateKey = crypto.createPrivateKey(privateKeyPem);
  const publicKey = crypto.createPublicKey(privateKey);
  const publicKeyDer = publicKey.export({ type: "spki", format: "der" });

  const { crxId, extensionId } = deriveExtensionId(publicKeyDer);

  // SignedData { bytes crx_id = 1; }
  const signedHeaderData = encodeBytesField(1, crxId);

  // Sign: "CRX3 SignedData\x00" + uint32_le(signedHeaderData.length) + signedHeaderData + zipBytes
  const prefix = Buffer.from("CRX3 SignedData\x00", "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(signedHeaderData.length, 0);

  const signer = crypto.createSign("sha256");
  signer.update(prefix);
  signer.update(lenBuf);
  signer.update(signedHeaderData);
  signer.update(zipBytes);
  const signature = signer.sign(privateKey);

  // AsymmetricKeyProof { bytes public_key = 1; bytes signature = 2; }
  const keyProof = Buffer.concat([
    encodeBytesField(1, publicKeyDer),
    encodeBytesField(2, signature)
  ]);

  // CrxFileHeader { repeated AsymmetricKeyProof sha256_with_rsa = 2; bytes signed_header_data = 10000; }
  const header = Buffer.concat([
    encodeBytesField(2, keyProof),
    encodeBytesField(10000, signedHeaderData)
  ]);

  const magic = Buffer.from("Cr24", "ascii");
  const versionBuf = Buffer.alloc(4);
  versionBuf.writeUInt32LE(3, 0);
  const headerLenBuf = Buffer.alloc(4);
  headerLenBuf.writeUInt32LE(header.length, 0);

  return {
    crxBuffer: Buffer.concat([magic, versionBuf, headerLenBuf, header, zipBytes]),
    extensionId,
    publicKeyDer,
    signature,
    signedHeaderData
  };
}

export function generateUpdatesXml({ extensionId, codebaseUrl, version }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">',
    `  <app appid="${extensionId}">`,
    `    <updatecheck codebase="${codebaseUrl}" version="${version}" />`,
    "  </app>",
    "</gupdate>",
    ""
  ].join("\n");
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--zip") opts.zip = argv[++i];
    else if (a === "--key") opts.key = argv[++i];
    else if (a === "--out") opts.out = argv[++i];
    else if (a === "--updates-xml") opts.updatesXml = argv[++i];
    else if (a === "--codebase-url") opts.codebaseUrl = argv[++i];
    else if (a === "--version") opts.version = argv[++i];
  }
  return opts;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseArgs(process.argv.slice(2));
  const versionInfo = getVersionInfo();
  const distDir = path.join(ROOT, "dist");

  const zipPath = opts.zip || path.join(distDir, `welib-bypass-chromium-${versionInfo.rollingTag}.zip`);
  const keyPath = opts.key || process.env.CRX_KEY_PATH || path.join(ROOT, "key.pem");
  const outPath = opts.out || path.join(distDir, `welib-bypass-chromium-${versionInfo.rollingTag}.crx`);

  if (!fs.existsSync(zipPath)) {
    console.error(`Error: ZIP not found at ${zipPath}. Run "node scripts/build.mjs" first.`);
    process.exit(1);
  }
  if (!fs.existsSync(keyPath)) {
    console.error(`Error: Private key PEM not found at ${keyPath}.`);
    console.error("Generate one with: openssl genrsa -out key.pem 2048");
    process.exit(1);
  }

  const zipBytes = fs.readFileSync(zipPath);
  const privateKeyPem = fs.readFileSync(keyPath, "utf8");
  const { crxBuffer, extensionId } = packCrx3(zipBytes, privateKeyPem);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, crxBuffer);
  console.log(`Packed CRX3: ${path.relative(ROOT, outPath)}`);
  console.log(`Extension ID: ${extensionId}`);

  if (opts.updatesXml) {
    const version = opts.version || versionInfo.numericVersion;
    const codebaseUrl = opts.codebaseUrl || `https://github.com/jimed-rand/welib-bypass/releases/download/latest/${path.basename(outPath)}`;
    const xml = generateUpdatesXml({ extensionId, codebaseUrl, version });
    fs.mkdirSync(path.dirname(opts.updatesXml), { recursive: true });
    fs.writeFileSync(opts.updatesXml, xml);
    console.log(`Generated updates.xml: ${path.relative(ROOT, opts.updatesXml)}`);
  }
}
