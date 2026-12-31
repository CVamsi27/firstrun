#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";

const usage = "firstrun SPEC.json INSTALLED_PACKAGE_DIR [README_PREVIEW.md]";
const keys = new Set(["package", "version", "args", "input", "expect", "contains", "timeoutMs"]);
const nonempty = (value) => typeof value === "string" && value.length > 0;
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function read(path, label) {
  try {
    if (statSync(path).isFile()) return readFileSync(path, "utf8");
  } catch {}
  throw Error("Cannot read " + label);
}

function json(path, label) {
  const text = read(path, label);
  try {
    const data = JSON.parse(text);
    if (record(data)) return data;
  } catch {}
  throw Error("Expected a JSON object in " + label);
}

function parseSpec(file) {
  const spec = json(file, "spec");
  const { package: name, version, args, input, expect, contains, timeoutMs = 8000 } = spec;
  const fragments = Array.isArray(contains) ? contains : [contains];
  if (Object.keys(spec).some((k) => !keys.has(k)) ||
      !nonempty(name) || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(name) ||
      (version !== undefined && !nonempty(version)) ||
      !Array.isArray(args) || !args.every((a) => nonempty(a) && /^[A-Za-z0-9_./:=@-]+$/.test(a)) ||
      (input !== undefined && (typeof input !== "string" || /['\r\n\0]/.test(input))) ||
      !Number.isInteger(expect) || expect < 0 || expect > 255 ||
      !fragments.length || !fragments.every(nonempty) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw Error("Invalid FirstRun spec. Check the supported fields and argument syntax.");
  }
  return { name, version, args, input, expect, fragments, timeoutMs };
}

function inside(root, entry) {
  const path = realpathSync(join(root, entry));
  const rel = relative(root, path);
  if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel) || !statSync(path).isFile()) {
    throw Error("Expected a regular file inside the package");
  }
  return path;
}

function executable(root, pkg) {
  let entry = pkg.bin;
  if (record(entry)) {
    const values = Object.values(entry);
    const shortName = pkg.name.split("/").pop();
    entry = new Set(values).size === 1 ? values[0] : Object.hasOwn(entry, shortName) && entry[shortName];
  }
  if (!nonempty(entry) || isAbsolute(entry)) throw Error("Missing or ambiguous Node bin");
  return inside(root, entry);
}

// Require a literal match and never parse the README as executable shell syntax.
function firstCommand(markdown) {
  let fence;
  let shell = false;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!fence) {
      const match = /^([\x60]{3,}|~{3,})\s*(.*)$/.exec(line);
      if (!match) continue;
      fence = match[1];
      shell = /^(?:sh|bash|shell|console|zsh)?$/i.test(match[2]);
    } else if (line.startsWith(fence) && [...line].every((ch) => ch === fence[0])) {
      fence = undefined;
    } else if (shell && !line.startsWith("#") && /\bnpx\b/.test(line)) {
      return line.replace(/^\$ +/, "");
    }
  }
}

function check([file, directory, preview]) {
  const spec = parseSpec(file);
  const root = realpathSync(directory);
  const pkg = json(inside(root, "package.json"), "package.json");
  if (pkg.name !== spec.name || !nonempty(pkg.version) || (spec.version && pkg.version !== spec.version)) {
    throw Error("Package name or version differs from the reviewed spec");
  }
  const bin = executable(root, pkg);
  const prefix = spec.input === undefined ? "" : "printf '%s\\n' '" + spec.input + "' | ";
  const expected = prefix + ["npx", spec.name, ...spec.args].join(" ");
  const readme = read(preview ?? inside(root, "README.md"), "README");
  if (firstCommand(readme) !== expected) {
    throw Error("First README command is missing or differs from the reviewed spec. No CLI ran.");
  }

  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "firstrun-")));
  try {
    const result = spawnSync(process.execPath, [bin, ...spec.args], {
      cwd, shell: false, encoding: "utf8",
      input: spec.input === undefined ? "" : spec.input + "\n",
      timeout: spec.timeoutMs, killSignal: "SIGKILL", maxBuffer: 256 * 1024,
      env: { HOME: cwd, PATH: process.env.PATH, NO_COLOR: "1" },
    });
    if (result.error?.code === "ETIMEDOUT") throw Error("CLI timed out");
    if (result.error?.code === "ENOBUFS") throw Error("CLI output exceeded 256 KiB");
    if (result.error || result.signal || result.status === null) throw Error("CLI did not exit normally");
    const missingContainsIndexes = spec.fragments.flatMap((part, index) =>
      result.stdout.includes(part) ? [] : [index]);
    const outputMatched = missingContainsIndexes.length === 0;
    return {
      package: spec.name, version: pkg.version, source: preview ? "preview" : "installed",
      expectedExit: spec.expect, actualExit: result.status, outputMatched, missingContainsIndexes,
      pass: result.status === spec.expect && outputMatched,
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const argv = process.argv.slice(2);
if (argv.length === 1 && ["-h", "--help"].includes(argv[0])) {
  console.log(usage + "\nOnly run trusted installed Node CLIs. A clean directory is not a sandbox.");
} else {
  try {
    if (argv.length < 2 || argv.length > 3) throw Error(usage);
    const report = check(argv);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.pass ? 0 : 1;
  } catch (err) {
    console.log(JSON.stringify({ error: err.code ? "Cannot access a required file or directory" : err.message }));
    process.exitCode = 2;
  }
}
