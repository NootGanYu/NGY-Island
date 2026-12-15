// Build from a pinned GoldTodo checkout and its lockfile-installed dependencies.
// No network or runtime lookup in the sibling checkout after installation.
import { cpSync, copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const source = resolve(process.env.GOLDTODO_SOURCE || join(root, "../GoldTodo"));
const require = createRequire(join(source, "package.json"));
const { build } = require("esbuild");
if (process.platform !== "win32" || process.arch !== "x64" || !process.version.startsWith("v24.")) {
  throw new Error("Use a Windows x64 Node 24 runtime");
}
const out = join(root, "src-tauri/target/todo-tools");
const runtime = join(out, "runtime");
const licenses = join(runtime, "licenses");
mkdirSync(licenses, { recursive: true });
const packages = join(source, "packages");
const result = await build({
  entryPoints: [join(here, "cli.mjs")], outfile: join(runtime, "ngy-todo.cjs"),
  bundle: true, platform: "node", target: "node24", format: "cjs", metafile: true,
  external: ["better-sqlite3"], nodePaths: [join(source, "node_modules")],
  alias: {
    "@todocue/engine": join(packages, "engine/src/index.ts"),
    "@todocue/shared": join(packages, "shared/src/index.ts"),
    "goldtodo-tasks": join(packages, "cli/src/commands/tasks.ts"),
  },
});
const deps = new Set(Object.keys(result.metafile.inputs).flatMap((input) => {
  const part = input.split("node_modules/")[1];
  return part ? [part.split("/")[0]] : [];
}));
const sqlite = join(source, "node_modules/better-sqlite3");
const target = join(runtime, "node_modules/better-sqlite3");
mkdirSync(join(target, "prebuilds"), { recursive: true });
cpSync(join(sqlite, "lib"), join(target, "lib"), { recursive: true });
for (const name of ["package.json", "prebuilds/win32-x64.node"]) {
  copyFileSync(join(sqlite, name), join(target, name));
}
for (const dep of [...deps, "better-sqlite3"]) {
  const base = join(source, "node_modules", dep);
  const meta = JSON.parse(readFileSync(join(base, "package.json")));
  console.log(meta.name, meta.version);
  cpSync(join(base, dep === "luxon" ? "LICENSE.md" : "LICENSE"), join(licenses, dep + ".txt"));
}
copyFileSync(join(source, "LICENSE"), join(licenses, "GoldTodo.txt"));
copyFileSync(process.execPath, join(runtime, "node.exe"));
copyFileSync(join(dirname(process.execPath), "LICENSE"), join(licenses, "Node.txt"));
cpSync(join(root, "skills/ngy-island"), join(out, "ngy-island"), { recursive: true });
copyFileSync(join(here, "install.ps1"), join(out, "install.ps1"));
console.log(out);
