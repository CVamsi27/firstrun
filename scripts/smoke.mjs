import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "firstrun-package-"));
function run(cmd, args, cwd = dir) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 30000 });
  assert.equal(r.status, 0, r.error?.message ?? r.stderr + r.stdout);
  return r.stdout;
}
try {
  const [artifact] = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", dir], process.cwd()));
  assert.deepEqual(artifact.files.map((f) => f.path).sort(), [
    "LICENSE", "README.md", "bin/firstrun.mjs", "examples/claimguard.json",
    "examples/sunsetscan.json", "package.json",
  ]);
  writeFileSync(join(dir, "package.json"), '{"private":true}');
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./" + artifact.filename]);
  const help = run("./node_modules/.bin/firstrun", ["--help"]);
  assert.match(help, /INSTALLED_PACKAGE_DIR/);
  console.log("Verified FirstRun tarball, offline install and CLI", artifact.integrity);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
