import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildAll } from "../scripts/build.mjs";
import { packCrx3, generateUpdatesXml } from "../scripts/pack-crx.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const sharedCode = fs.readFileSync(path.join(ROOT, "src", "shared.js"), "utf8");
const sandbox = { URL, console };
vm.runInNewContext(sharedCode, sandbox, { filename: "src/shared.js" });
const shared = sandbox.WeLibShared;

function testSharedHelpers() {
  // Extensions include synced + requested formats
  for (const ext of [".pdf", ".epub", ".mobi", ".djvu", ".azw3", ".fb2", ".mp3", ".txt", ".cbr", ".cbz", ".zip", ".rtf", ".doc", ".m4a", ".ogg"]) {
    assert.ok(shared.DEFAULT_EXTENSIONS.includes(ext), `Missing extension ${ext}`);
    assert.equal(shared.hasBookExtension(`https://welib.gl/files/book${ext}?token=123`), true);
  }
  assert.equal(shared.hasBookExtension("https://welib.gl/index.html"), false);
  assert.equal(shared.hasBookExtension("https://welib.gl/files/book.txt", [".pdf"]), false);

  // Host matching
  assert.equal(shared.isAllowedHost("https://welib.gl/audiobooks/a.mp3"), true);
  assert.equal(shared.isAllowedHost("https://sub.x-cdn-x.com/book.pdf"), true);
  assert.equal(shared.isAllowedHost("https://evil.example/book.pdf"), false);
  assert.equal(shared.isAllowedHost("https://mirror.example/book.pdf", ["https://Mirror.Example/path"]), true);

  // Filename extraction & non-colliding fallback
  assert.equal(
    shared.extractFilename("https://welib.gl/books/My%20Book%3F.epub?sig=abc"),
    "My Book_.epub"
  );
  const f1 = shared.extractFilename("https://welib.gl/download/111?file=test.pdf");
  const f2 = shared.extractFilename("https://welib.gl/download/222?file=test.pdf");
  assert.notEqual(f1, f2, "Fallback filenames should not collide across different paths");
  assert.ok(f1.endsWith(".pdf") && f2.endsWith(".pdf"));

  // Windows reserved names & subfolder sanitization
  assert.equal(shared.sanitizeFilename("CON.pdf"), "_CON.pdf");
  assert.equal(shared.sanitizeSubfolder("../WeLib\\Sci-Fi//"), "WeLib/Sci-Fi");
  assert.equal(shared.buildDownloadPath("book.epub", "WeLib/Books"), "WeLib/Books/book.epub");

  // Default UI settings & unlimited history cleanup threshold
  assert.equal(shared.DEFAULT_SETTINGS.hidePopups, true);
  assert.equal(shared.DEFAULT_SETTINGS.showToasts, true);
  assert.equal(shared.DEFAULT_SETTINGS.showFloatingButton, true);
  assert.equal(shared.HISTORY_CLEANUP_THRESHOLD, 10000);
  assert.equal(shared.DEFAULT_SETTINGS.historyCleanupPromptPending, false);
  assert.equal(shared.DEFAULT_SETTINGS.historyCleanupAckAt, 0);
  console.log("PASS: shared helpers unit tests");
}

function testSyntax() {
  const jsFiles = ["shared.js", "background.js", "content.js", "popup.js", "options.js"];
  for (const file of jsFiles) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, "src", file)]);
  }
  console.log("PASS: JavaScript syntax checks");
}

function testBuildAndManifests() {
  const { versionInfo, targets, artifacts } = buildAll({ createArchives: true });

  // Validate numeric manifest version parts (1-4 ints, 0..65535)
  const parts = versionInfo.numericVersion.split(".");
  assert.ok(parts.length >= 1 && parts.length <= 4, "Invalid version segment count");
  for (const p of parts) {
    const n = Number(p);
    assert.ok(Number.isInteger(n) && n >= 0 && n <= 65535, `Version part out of range: ${p}`);
  }
  assert.match(versionInfo.rollingTag, /^\d{6}-[0-9a-f]{6}$/, "Invalid rolling tag format");

  for (const target of targets) {
    const dir = path.join(ROOT, "dist", target);
    const manifestPath = path.join(dir, "manifest.json");
    assert.ok(fs.existsSync(manifestPath), `Missing manifest for ${target}`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.version, versionInfo.numericVersion);
    assert.ok(fs.existsSync(path.join(dir, "popup.html")));
    assert.ok(fs.existsSync(path.join(dir, "options.html")));
    assert.ok(fs.existsSync(path.join(dir, "shared.js")));
    assert.ok(fs.existsSync(path.join(dir, "icons", "icon128.png")));
  }

  for (const [name, archivePath] of Object.entries(artifacts)) {
    assert.ok(fs.existsSync(archivePath), `Missing archive ${name}`);
    assert.ok(fs.statSync(archivePath).size > 0, `Empty archive ${name}`);
  }

  // Test CRX3 packing & signature verification with ephemeral RSA key
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const zipBytes = fs.readFileSync(artifacts.chromiumZip);
  const { crxBuffer, extensionId, signature, signedHeaderData } = packCrx3(zipBytes, privPem);

  assert.equal(crxBuffer.subarray(0, 4).toString("ascii"), "Cr24");
  assert.equal(crxBuffer.readUInt32LE(4), 3);
  const headerLen = crxBuffer.readUInt32LE(8);
  assert.equal(crxBuffer.length, 12 + headerLen + zipBytes.length);
  assert.match(extensionId, /^[a-p]{32}$/);

  const prefix = Buffer.from("CRX3 SignedData\x00", "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(signedHeaderData.length, 0);
  const verified = crypto.verify(
    "sha256",
    Buffer.concat([prefix, lenBuf, signedHeaderData, zipBytes]),
    publicKey,
    signature
  );
  assert.equal(verified, true, "CRX3 signature failed verification");

  const xml = generateUpdatesXml({
    extensionId,
    codebaseUrl: "https://example.com/welib-bypass.crx",
    version: versionInfo.numericVersion
  });
  assert.ok(xml.includes(`appid="${extensionId}"`));
  assert.ok(xml.includes(`version="${versionInfo.numericVersion}"`));

  console.log(`PASS: build, manifests, archives, and CRX3 verification (ID: ${extensionId})`);
}

testSharedHelpers();
testSyntax();
testBuildAndManifests();
