// Builds and signs macOS release artifacts (.dmg, .app.tar.gz, .app.tar.gz.sig)
// and stages them with versioned, architecture-qualified filenames ready for
// multi-platform latest.json generation and GitHub Releases upload.
//
// Usage:
//   node scripts/release/build-macos-release.mjs [--out-dir <dir>] [--target <rust-triple>] [--skip-gate]
//
// Required environment variables:
//   TAURI_UPDATER_PUBKEY                public key content (must match tauri.conf.json)
//   TAURI_SIGNING_PRIVATE_KEY           private key content or file path
//   TAURI_SIGNING_PRIVATE_KEY_PASSWORD  empty string if key has no password
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { cargoTargetDir } from "./cargo-target.mjs";
import { checkReleaseGate } from "./release-gate.mjs";

const CONFIG = "src-tauri/tauri.conf.json";
const OVERLAY = "src-tauri/tauri.release.conf.json";
const CARGO = "src-tauri/Cargo.toml";
const LEGACY_NAME_PATTERN = /focus[\s_-]?d(?![a-z])/i;

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { stdio: "inherit", encoding: "utf8" });
  if (result.error) fail(`${command} failed: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.platform !== "darwin") {
  fail("build-macos-release.mjs must be run on macOS.");
}

let flags;
try {
  ({ values: flags } = parseArgs({
    options: {
      "out-dir": { type: "string" },
      target: { type: "string" },
      "skip-gate": { type: "boolean" },
      "skip-ci-gate": { type: "boolean" },
    },
  }));
} catch (error) {
  fail(`Usage: node scripts/release/build-macos-release.mjs [--out-dir <dir>] [--target <triple>] [--skip-gate] [--skip-ci-gate]\n${error.message}`);
}

if (!flags["skip-gate"]) {
  try {
    checkReleaseGate({ skipCiGate: Boolean(flags["skip-ci-gate"]) });
  } catch (error) {
    fail(error.message);
  }
}

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const version = config.version;
const productName = config.productName;
const pkgVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
const cargoVersion = readFileSync(CARGO, "utf8").match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (!cargoVersion) fail(`Could not read the version from ${CARGO}.`);
if (pkgVersion !== version || cargoVersion !== version) {
  fail(`Version mismatch: package.json=${pkgVersion}, Cargo.toml=${cargoVersion}, tauri.conf.json=${version}.`);
}

const notesFile = `docs/releases/v${version}.md`;
if (!existsSync(notesFile)) fail(`Missing release notes: ${notesFile}`);

if (!process.env.TAURI_UPDATER_PUBKEY?.trim()) {
  fail("TAURI_UPDATER_PUBKEY is not set; the built app would reject every update.");
}
if (!process.env.TAURI_SIGNING_PRIVATE_KEY?.trim()) {
  fail("TAURI_SIGNING_PRIVATE_KEY is not set; cannot sign the updater artifacts.");
}
if (process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD === undefined) {
  fail('TAURI_SIGNING_PRIVATE_KEY_PASSWORD is not set. Set it to "" for keys without a password.');
}

const targetTriple = flags.target?.trim() || "";
const arch = targetTriple
  ? (targetTriple.startsWith("aarch64-") ? "aarch64" : targetTriple.startsWith("x86_64-") ? "x64" : "")
  : (process.arch === "arm64" ? "aarch64" : process.arch === "x64" ? "x64" : "");
if (!arch) fail(`Unsupported macOS architecture: ${targetTriple || process.arch}`);

process.env.CARGO_TARGET_DIR = cargoTargetDir();
const releaseDir = targetTriple
  ? resolve(process.env.CARGO_TARGET_DIR, targetTriple, "release")
  : resolve(process.env.CARGO_TARGET_DIR, "release");
const macosBundleDir = join(releaseDir, "bundle/macos");
const dmgBundleDir = join(releaseDir, "bundle/dmg");
const outDir = resolve(flags["out-dir"] ?? join(releaseDir, `macos-release-${arch}`));

run("node", ["scripts/release/prepare-release-config.mjs"]);

const buildArgs = ["tauri", "build", "--ci", "--config", OVERLAY, "--bundles", "app,dmg"];
if (targetTriple) buildArgs.push("--target", targetTriple);
run("pnpm", buildArgs);

if (!existsSync(macosBundleDir)) fail(`Missing macOS bundle directory: ${macosBundleDir}`);
if (!existsSync(dmgBundleDir)) fail(`Missing DMG bundle directory: ${dmgBundleDir}`);

const rawArchive = readdirSync(macosBundleDir).find((name) => name.endsWith(".app.tar.gz"));
if (!rawArchive) fail(`Missing .app.tar.gz updater archive in ${macosBundleDir}.`);
const rawSig = `${rawArchive}.sig`;
if (!existsSync(join(macosBundleDir, rawSig))) {
  fail(`Missing updater signature ${join(macosBundleDir, rawSig)}.`);
}

const dmg = readdirSync(dmgBundleDir).find((name) => name.endsWith(`_${version}_${arch}.dmg`) || name.endsWith(".dmg"));
if (!dmg) fail(`Missing .dmg installer in ${dmgBundleDir}.`);

const versionedArchive = `${productName}_${version}_${arch}.app.tar.gz`;
const versionedSig = `${versionedArchive}.sig`;
const versionedDmg = dmg.endsWith(`_${version}_${arch}.dmg`) ? dmg : `${productName}_${version}_${arch}.dmg`;

for (const name of [versionedArchive, versionedSig, versionedDmg]) {
  if (LEGACY_NAME_PATTERN.test(name)) {
    fail(`Release artifact contains legacy product name: ${name}`);
  }
}

mkdirSync(outDir, { recursive: true });
const stagedArchive = join(outDir, versionedArchive);
const stagedSig = join(outDir, versionedSig);
const stagedDmg = join(outDir, versionedDmg);

copyFileSync(join(macosBundleDir, rawArchive), stagedArchive);
copyFileSync(join(macosBundleDir, rawSig), stagedSig);
copyFileSync(join(dmgBundleDir, dmg), stagedDmg);

const checksumFile = join(outDir, `SHA256SUMS-macos-${arch}.txt`);
const checksumLines = [stagedDmg, stagedArchive].map((filePath) => {
  const hash = createHash("sha256").update(readFileSync(filePath)).digest("hex");
  return `${hash}  ${filePath.split("/").pop()}`;
});
writeFileSync(checksumFile, `${checksumLines.join("\n")}\n`);

console.log(`\n✓ Built signed macOS (${arch}) release artifacts for v${version}:`);
console.log(`  App bundle: ${join(macosBundleDir, `${productName}.app`)}`);
console.log(`  DMG:        ${stagedDmg}`);
console.log(`  Updater:    ${stagedArchive}`);
console.log(`  Signature:  ${stagedSig}`);
console.log(`  Checksums:  ${checksumFile}`);
