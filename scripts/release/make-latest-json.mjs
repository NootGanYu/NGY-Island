// Builds the updater manifest that the app downloads from
// https://github.com/NootGanYu/NGY-Island/releases/latest/download/latest.json
//
// Modes:
//   1. Default (single-machine Windows layout under CARGO_TARGET_DIR/release/bundle/{nsis,msi}):
//      node scripts/release/make-latest-json.mjs [--notes-file docs/releases/vX.Y.Z.md] [--base-url <url>]
//   2. Aggregated multi-platform directory (CI or staged local release assets):
//      node scripts/release/make-latest-json.mjs --assets-dir <dir> [--output <path>] \
//        [--require-platforms windows,macos-aarch64] [--notes-file <path>] [--base-url <url>]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { cargoTargetDir } from "./cargo-target.mjs";
import { msiNames } from "./msi-version.mjs";

const REPO = "NootGanYu/NGY-Island";
const CONFIG = "src-tauri/tauri.conf.json";

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readVersion() {
  return JSON.parse(readFileSync(CONFIG, "utf8")).version;
}

const version = readVersion();

let flags;
try {
  ({ values: flags } = parseArgs({
    options: {
      "notes-file": { type: "string" },
      "base-url": { type: "string" },
      "assets-dir": { type: "string" },
      output: { type: "string" },
      "require-platforms": { type: "string" },
    },
  }));
} catch (error) {
  fail(error.message);
}

const rawBaseUrl = flags["base-url"] !== undefined
  ? flags["base-url"].replace(/\/$/, "")
  : `https://github.com/${REPO}/releases/download/v${version}`;
if (!rawBaseUrl || !URL.canParse(rawBaseUrl) || new URL(rawBaseUrl).protocol !== "https:") {
  fail("--base-url requires a valid HTTPS URL.");
}

const notesFile = flags["notes-file"] ?? `docs/releases/v${version}.md`;
const notes = notesFile && existsSync(notesFile) ? readFileSync(notesFile, "utf8").trim() : "";

function readSignedAsset(dir, fileName, label) {
  const sigPath = join(dir, `${fileName}.sig`);
  if (!existsSync(sigPath)) {
    fail(`Missing ${sigPath}. Build ${label} with TAURI_SIGNING_PRIVATE_KEY set so updater artifacts are signed.`);
  }
  const signature = readFileSync(sigPath, "utf8").trim();
  if (!signature) fail(`Empty signature file: ${sigPath}`);
  return {
    fileName,
    filePath: join(dir, fileName),
    sigPath,
    entry: { signature, url: `${rawBaseUrl}/${fileName}` },
  };
}

function collectWindowsFromDirs(nsisDir, msiDir, required) {
  const nsisSuffix = `_${version}_x64-setup.exe`;
  const nsis = existsSync(nsisDir) ? readdirSync(nsisDir).find((name) => name.endsWith(nsisSuffix)) : undefined;
  const msi = existsSync(msiDir)
    ? readdirSync(msiDir).find((name) => msiNames(version).some((suffix) => name.endsWith(suffix)))
    : undefined;

  if (!nsis && !msi) {
    if (required) fail(`Missing Windows installers in ${nsisDir} / ${msiDir}.`);
    return null;
  }
  if (!nsis) fail(`Missing NSIS installer ending with ${nsisSuffix} in ${nsisDir}.`);
  const nsisAsset = readSignedAsset(nsisDir, nsis, "NSIS installer");
  if (!msi || !existsSync(join(msiDir, `${msi}.sig`))) {
    fail(`Missing signed MSI installer in ${msiDir}. Build both nsis and msi release bundles first.`);
  }
  const msiAsset = readSignedAsset(msiDir, msi, "MSI installer");
  return {
    platforms: {
      "windows-x86_64": nsisAsset.entry,
      "windows-x86_64-nsis": nsisAsset.entry,
      "windows-x86_64-msi": msiAsset.entry,
    },
    files: [nsisAsset.filePath, nsisAsset.sigPath, msiAsset.filePath, msiAsset.sigPath],
  };
}

function collectMacosFromDir(dir, arch, tauriArch, required) {
  const suffix = `_${version}_${arch}.app.tar.gz`;
  const archive = existsSync(dir) ? readdirSync(dir).find((name) => name.endsWith(suffix)) : undefined;
  if (!archive) {
    if (required) fail(`Missing macOS (${arch}) updater archive ending with ${suffix} in ${dir}.`);
    return null;
  }
  const asset = readSignedAsset(dir, archive, `macOS (${arch}) updater archive`);
  return {
    platforms: {
      [`darwin-${tauriArch}`]: asset.entry,
      [`darwin-${tauriArch}-app`]: asset.entry,
    },
    files: [asset.filePath, asset.sigPath],
  };
}

const requiredSet = new Set(
  (flags["require-platforms"] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
);
const validPlatforms = new Set(["windows", "macos-aarch64", "macos-x64"]);
for (const platform of requiredSet) {
  if (!validPlatforms.has(platform)) {
    fail(`Unknown platform in --require-platforms: ${platform}`);
  }
}

const platforms = {};
const uploadedFiles = [];
let target;

if (flags["assets-dir"]) {
  const assetsDir = resolve(flags["assets-dir"]);
  if (!existsSync(assetsDir)) fail(`Missing assets directory: ${assetsDir}`);
  const win = collectWindowsFromDirs(assetsDir, assetsDir, requiredSet.has("windows"));
  if (win) {
    Object.assign(platforms, win.platforms);
    uploadedFiles.push(...win.files);
  }
  const macArm = collectMacosFromDir(assetsDir, "aarch64", "aarch64", requiredSet.has("macos-aarch64"));
  if (macArm) {
    Object.assign(platforms, macArm.platforms);
    uploadedFiles.push(...macArm.files);
  }
  const macX64 = collectMacosFromDir(assetsDir, "x64", "x86_64", requiredSet.has("macos-x64"));
  if (macX64) {
    Object.assign(platforms, macX64.platforms);
    uploadedFiles.push(...macX64.files);
  }
  if (!Object.keys(platforms).length) {
    fail(`No signed updater artifacts found for v${version} in ${assetsDir}.`);
  }
  target = resolve(flags.output ?? join(assetsDir, "latest.json"));
} else {
  const releaseDir = resolve(cargoTargetDir(), "release");
  const nsisDir = join(releaseDir, "bundle/nsis");
  const msiDir = join(releaseDir, "bundle/msi");
  if (!existsSync(nsisDir)) {
    fail(`Missing ${nsisDir}. Run "pnpm tauri build" first.`);
  }
  const win = collectWindowsFromDirs(nsisDir, msiDir, true);
  Object.assign(platforms, win.platforms);
  uploadedFiles.push(...win.files);
  target = resolve(flags.output ?? join(nsisDir, "latest.json"));
}

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms,
};

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${target}`);
console.log("Upload these release assets:");
for (const file of uploadedFiles) {
  console.log(`  ${file}`);
}
console.log(`  ${target}`);
