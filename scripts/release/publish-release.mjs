// Publishes a multi-platform GitHub Release from a directory of prebuilt, signed
// platform assets (Windows NSIS/MSI and macOS .dmg + .app.tar.gz + .sig).
// Generates the unified latest.json and SHA256SUMS.txt, verifies release gates
// before and after upload, checks every uploaded asset's SHA-256 digest on
// GitHub, publishes the release, and refreshes beta-channel.
//
// Usage:
//   node scripts/release/publish-release.mjs --assets-dir <dir> \
//     [--require-platforms windows,macos-aarch64] [--base-url <url>] [--skip-ci-gate]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { BETA_CHANNEL_TAG, isPrerelease, shouldUpdateBetaManifest } from "./channel.mjs";
import { checkReleaseGate } from "./release-gate.mjs";

const CONFIG = "src-tauri/tauri.conf.json";
const CARGO = "src-tauri/Cargo.toml";
const REPO = "NootGanYu/NGY-Island";
const LEGACY_NAME_PATTERN = /focus[\s_-]?d(?![a-z])/i;
const CHECKSUM_EXTENSIONS = [".exe", ".msi", ".dmg", ".app.tar.gz"];
const ASSET_EXTENSIONS = [".exe", ".exe.sig", ".msi", ".msi.sig", ".dmg", ".app.tar.gz", ".app.tar.gz.sig"];

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    stdio: options.capture ? "pipe" : "inherit",
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) fail(`${command} failed: ${result.error.message}`);
  if (!options.allowFailure && result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return result;
}

let flags;
try {
  ({ values: flags } = parseArgs({
    options: {
      "assets-dir": { type: "string" },
      "require-platforms": { type: "string" },
      "base-url": { type: "string" },
      "skip-ci-gate": { type: "boolean" },
    },
  }));
} catch (error) {
  fail(error.message);
}

if (!flags["assets-dir"]) fail("--assets-dir is required.");
const assetsDir = resolve(flags["assets-dir"]);
if (!existsSync(assetsDir)) fail(`Missing assets directory: ${assetsDir}`);

const baseUrl = flags["base-url"] ?? "";
if (flags["base-url"] !== undefined && (!baseUrl || !URL.canParse(baseUrl) || new URL(baseUrl).protocol !== "https:")) {
  fail("--base-url requires a valid HTTPS URL.");
}

const gateOptions = { skipCiGate: Boolean(flags["skip-ci-gate"]) };
function verifyRevision(expectedRevision) {
  try {
    return checkReleaseGate({ ...gateOptions, expectedRevision });
  } catch (error) {
    fail(error.message);
  }
}

const revision = verifyRevision();

const version = JSON.parse(readFileSync(CONFIG, "utf8")).version;
const pkgVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
const cargoVersion = readFileSync(CARGO, "utf8").match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (!cargoVersion) fail(`Could not read the version from ${CARGO}.`);
if (pkgVersion !== version || cargoVersion !== version) {
  fail(`Version mismatch: package.json=${pkgVersion}, Cargo.toml=${cargoVersion}, tauri.conf.json=${version}.`);
}

const tag = `v${version}`;
const notesFile = `docs/releases/${tag}.md`;
if (!existsSync(notesFile)) fail(`Missing release notes: ${notesFile}`);

const auth = run("gh", ["auth", "status"], { capture: true, allowFailure: true });
if (auth.status !== 0) fail("gh is not authenticated. Run `gh auth login` first.");
const existing = run("gh", ["release", "view", tag, "--repo", REPO], { capture: true, allowFailure: true });
if (existing.status === 0) fail(`Release ${tag} already exists. Bump the version instead of replacing published update packages.`);

const manifestPath = join(assetsDir, "latest.json");
const manifestArgs = [
  "scripts/release/make-latest-json.mjs",
  "--assets-dir", assetsDir,
  "--notes-file", notesFile,
  "--output", manifestPath,
];
if (flags["require-platforms"]) manifestArgs.push("--require-platforms", flags["require-platforms"]);
if (baseUrl) manifestArgs.push("--base-url", baseUrl);
run("node", manifestArgs);

const entries = readdirSync(assetsDir).sort();
const badNames = entries.filter((name) => LEGACY_NAME_PATTERN.test(name));
if (badNames.length) fail(`Release artifacts contain legacy product names:\n${badNames.join("\n")}`);

const binaryAssets = entries
  .filter((name) => ASSET_EXTENSIONS.some((ext) => name.endsWith(ext)))
  .map((name) => join(assetsDir, name));

const checksumTargets = entries
  .filter((name) => CHECKSUM_EXTENSIONS.some((ext) => name.endsWith(ext)))
  .map((name) => join(assetsDir, name));

if (!checksumTargets.length) fail(`No installer artifacts found in ${assetsDir}.`);

const checksumPath = join(assetsDir, "SHA256SUMS.txt");
writeFileSync(
  checksumPath,
  checksumTargets
    .map((filePath) => `${createHash("sha256").update(readFileSync(filePath)).digest("hex")}  ${filePath.split(/[\\/]/).pop()}`)
    .join("\n") + "\n",
);

const assets = [...binaryAssets, manifestPath, checksumPath];
verifyRevision(revision);
const prerelease = isPrerelease(version);
run("gh", [
  "release", "create", tag, "--repo", REPO, "--target", revision, "--draft",
  ...(prerelease ? ["--prerelease"] : []),
  "--title", tag, "--notes-file", notesFile, ...assets,
]);

const releaseId = run("gh", ["release", "view", tag, "--repo", REPO, "--json", "databaseId", "--jq", ".databaseId"], { capture: true }).stdout.trim();
const remote = JSON.parse(run("gh", ["api", `repos/${REPO}/releases/${releaseId}`], { capture: true }).stdout);
for (const filePath of assets) {
  const name = filePath.split(/[\\/]/).pop();
  const asset = remote.assets.find((entry) => entry.name === name);
  const digest = `sha256:${createHash("sha256").update(readFileSync(filePath)).digest("hex")}`;
  if (!asset || asset.state !== "uploaded" || asset.digest !== digest) {
    fail(`Uploaded asset verification failed for ${name}. The release remains a draft.`);
  }
}

verifyRevision(revision);
run("gh", [
  "release", "edit", tag, "--repo", REPO, "--draft=false",
  ...(prerelease ? ["--prerelease", "--latest=false"] : ["--latest"]),
]);
console.log(`\n✓ Published ${tag}${prerelease ? " as a pre-release (beta channel only)" : ""}.`);

updateBetaChannel(revision);

function updateBetaChannel(target) {
  const dir = join(tmpdir(), `ngy-island-beta-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const exists = run("gh", ["release", "view", BETA_CHANNEL_TAG, "--repo", REPO], { capture: true, allowFailure: true });
  if (exists.status !== 0) {
    const notes = join(dir, "notes.md");
    writeFileSync(notes, "Update manifest of the beta channel, refreshed by every release. Do not delete.\n");
    run("gh", [
      "release", "create", BETA_CHANNEL_TAG, "--repo", REPO, "--target", target,
      "--prerelease", "--latest=false", "--title", BETA_CHANNEL_TAG, "--notes-file", notes,
    ]);
  }
  const current = run("gh", [
    "release", "download", BETA_CHANNEL_TAG, "--repo", REPO, "--pattern", "latest.json", "--dir", dir, "--clobber",
  ], { capture: true, allowFailure: true });
  const currentVersion = current.status === 0
    ? JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")).version
    : null;
  if (!shouldUpdateBetaManifest(version, currentVersion)) {
    console.log(`Beta channel keeps v${currentVersion}, which is newer than ${tag}.`);
    return;
  }
  run("gh", ["release", "upload", BETA_CHANNEL_TAG, manifestPath, "--repo", REPO, "--clobber"]);
  console.log(`✓ Beta channel now offers ${tag}.`);
}
