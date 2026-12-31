import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const cli = resolve("bin/firstrun.mjs");
const command = "printf '%s\\n' 'hi $25' | npx @test/check --text -";
const markdown = (cmd) => "Run npx in the terminal.\n~~~sh\n" + cmd + "\n~~~\n";
const fixture = {
  package: "@test/check", version: "1.0.0", input: "hi $25",
  args: ["--text", "-"], contains: ["flagged", "line 1"], expect: 1,
};
const program = [
  'import { readFileSync, readdirSync } from "node:fs";',
  'if (readdirSync(".").length || process.env.PRIVATE_TOKEN || process.env.HOME !== process.cwd()) process.exit(7);',
  'if (readFileSync(0,"utf8") !== "hi $25\\n" || process.argv.slice(2).join(",") !== "--text,-") process.exit(8);',
  'console.log("flagged line 1 privateMark"); console.error("privateMark"); process.exitCode = 1;',
].join("\n");

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "test-firstrun-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (path, content) => writeFileSync(join(dir, path), content);
  const manifest = (bin) => write("package.json", JSON.stringify({ name: fixture.package, version: "1.0.0", bin }));
  manifest({ check: "entry.mjs", alias: "entry.mjs" });
  write("entry.mjs", program);
  write("README.md", markdown("$ " + command));
  function run(code, spec = {}, preview = []) {
    write("spec.json", JSON.stringify({ ...fixture, ...spec }));
    const r = spawnSync(process.execPath, [cli, "spec.json", ".", ...preview], {
      cwd: dir, env: { ...process.env, PRIVATE_TOKEN: "secret" }, encoding: "utf8", timeout: 8000,
    });
    assert.ifError(r.error);
    assert.equal(r.status, code, r.stdout + r.stderr);
    assert.equal(r.stderr, "");
    assert.doesNotMatch(r.stdout, /privateMark|secret|hi \$25/);
    return JSON.parse(r.stdout);
  }
  return { dir, write, manifest, run };
}

test("isolates the working directory and environment, accepts an expected finding", (t) => {
  const { run } = setup(t);
  const r = run(0);
  assert.equal(r.pass, true);
  assert.equal(r.actualExit, 1);
  assert.equal(r.outputMatched, true);
});

test("distinguishes wrong exit and missing output without leaking either stream", (t) => {
  const { run } = setup(t);
  assert.equal(run(1, { expect: 0 }).outputMatched, true);
  assert.equal(run(1, { contains: ["flagged", "absent"] }).outputMatched, false);
});

test("refuses README changes before running code, including an earlier unsupported command", (t) => {
  const { dir, write, run } = setup(t);
  const marker = join(dir, "called");
  write("entry.mjs", 'import fs from "node:fs"; fs.writeFileSync(' + JSON.stringify(marker) + ',"x")');
  for (const cmd of [command + " && true", "npx --yes @test/check", "env MODE=test npx @test/check"]) {
    write("README.md", markdown(cmd) + markdown(command));
    assert.match(run(2).error, /README/);
    assert.ok(!existsSync(marker));
  }
});

test("checks a preview with CRLF and ignores prose, comments and output fences", (t) => {
  const { write, manifest, run } = setup(t);
  manifest("./entry.mjs");
  write("README.md", "nothing here");
  write("preview.md", ("~~~text\nnpx old\n~~~\n~~~bash\n# npx comment\n" + command + "\n~~~").replaceAll("\n", "\r\n"));
  assert.equal(run(0, {}, ["preview.md"]).source, "preview");
  assert.match(run(2).error, /README/);
});

test("rejects invalid and misspelled settings, wrong package and version", (t) => {
  const { run } = setup(t);
  for (const spec of [{ package: "other" }, { version: "2.0.0" }, { args: ["a;rm"] }, { input: "x'y" },
    { expect: -1 }, { contains: [] }, { contains: "" }, { timeot: 25 }, { timeoutMs: 0 }]) {
    assert.ok(run(2, spec).error);
  }
});

test("rejects ambiguous executables and links that point outside the installed package", (t) => {
  const { dir, manifest, run } = setup(t);
  manifest({ one: "one.js", two: "two.js" });
  assert.match(run(2).error, /bin/);
  symlinkSync(cli, join(dir, "outside.mjs"));
  manifest("outside.mjs");
  assert.match(run(2).error, /inside/);
});

test("timeouts and excessive output are execution errors", (t) => {
  const { write, run } = setup(t);
  write("entry.mjs", "setInterval(()=>{}, 1000)");
  assert.match(run(2, { timeoutMs: 150 }).error, /timed out/);
  write("entry.mjs", 'process.stdout.write("x".repeat(400000))');
  assert.match(run(2).error, /output/);
});

test("plain npx accepts a single implicit bin with no stdin", (t) => {
  const { write, manifest, run } = setup(t);
  manifest({ single: "./entry.mjs" });
  write("entry.mjs", 'console.log("ok")');
  write("README.md", markdown("npx @test/check --help"));
  assert.equal(run(0, { input: undefined, args: ["--help"], expect: 0, contains: "ok" }).pass, true);
});

test("identifies all missing assertions by index without disclosing their contents", (t) => {
  const { run } = setup(t);
  const result = run(1, { contains: ["secret", "line 1", "absent"] });
  assert.deepEqual(result.missingContainsIndexes, [0, 2]);
  assert.deepEqual(run(0).missingContainsIndexes, []);
});
