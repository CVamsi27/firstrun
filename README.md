# FirstRun

Check the first `npx` command in a Node package's README from an empty working directory. A linter that correctly reports a finding can exit 1 and pass. This caught a real example that relied on a file present only in the author's checkout.

MIT source alpha · Node 20+ · no dependencies in the CLI. The public npm registry returned 404 for `@veillelabs/firstrun` on 26 December 2026. Use the pinned source archive below or run from a checkout.

## Try it without a checkout

In a fresh directory, install a reviewed FirstRun revision and two published CLIs. Only run this with packages you trust. The install needs network access. The checks run the installed JavaScript directly.

```sh
npm install --ignore-scripts --no-audit --no-fund --no-save \
  https://codeload.github.com/CVamsi27/firstrun/tar.gz/f989f153d2c6e3aa7c4c2781aa62953e34906deb \
  @veillelabs/claimguard@0.3.3 @veillelabs/sunsetscan@0.4.3
runner=node_modules/@veillelabs/firstrun
node "$runner/bin/firstrun.mjs" "$runner/examples/claimguard.json" node_modules/@veillelabs/claimguard
node "$runner/bin/firstrun.mjs" "$runner/examples/sunsetscan.json" node_modules/@veillelabs/sunsetscan
```

Both reports should show `"pass": true`. ClaimGuard detects an unsupported refund claim and exits 1 as expected. SunsetScan lists rules and exits 0. FirstRun exits 0 for both.

## Try a local package candidate

From this repository, run `npm run verify` to test the CLI and install its packed tarball offline. For an end-to-end check of a trusted build, supply an already installed package directory. For example, with a locally packed ClaimGuard candidate from the sibling checkout, use a POSIX shell.

```sh
dir=$(mktemp -d)
(cd ../claimguard && npm pack --pack-destination "$dir")
npm install --prefix "$dir" --ignore-scripts --no-fund --no-audit "$dir"/*.tgz
node bin/firstrun.mjs examples/claimguard.json "$dir/node_modules/@veillelabs/claimguard"
```

A pass has `"expectedExit": 1`, `"actualExit": 1` and `"outputMatched": true`. The published ClaimGuard 0.2.0 README predates the fix. To check the revised text against an older binary, append the path to the proposed README as the third argument. A preview is labeled separately in the report.

## Review a command

```sh
firstrun SPEC.json INSTALLED_PACKAGE_DIR [README_PREVIEW.md]
```

[The ClaimGuard spec](examples/claimguard.json) checks a piped JSON line. [The SunsetScan spec](examples/sunsetscan.json) checks an informational command without stdin. Commit a spec beside a consumer's smoke tests and invoke FirstRun **after** installing the actual tarball.

```json
{
  "package": "@example/lint",
  "args": ["--text", "-"],
  "input": "bad example",
  "expect": 1,
  "contains": ["1 error", "line 1"]
}
```

This spec requires the following literal line in the README.

```sh
printf '%s\n' 'bad example' | npx @example/lint --text -
```

- The first non-comment line mentioning `npx` inside a bare, `sh`, `bash`, `zsh`, `shell` or `console` fence must match. An initial `$ ` prompt is optional. Backtick and tilde fences work. Prose, setup lines without `npx` and other languages are ignored.
- `args` is a list of literal words consisting of letters, digits and `_./:=@-`. Omit `input` for a plain invocation. An input line cannot contain a single quote, NUL, CR or LF. Variables, continuations, shell expansion and arbitrary pipelines are unsupported.
- `expect` is an exit status from 0 to 255. `contains` is a nonempty string or array of nonempty strings, all required in stdout. If an assertion fails, `missingContainsIndexes` lists its zero-based position in `contains` without printing the expected text or the output. A single string has index 0. Optional `version` pins the installed manifest. Optional `timeoutMs` defaults to 8000 and is limited to 60000.
- The command uses the package's sole bin, a shared alias target or the bin matching its unscoped name. The entry must be a JavaScript file inside the package.

## What the result means

| Exit | Meaning |
| --- | --- |
| 0 | The documented line, exit status and stdout checks match. |
| 1 | The CLI finished, but the status or a required output fragment differed. |
| 2 | The spec, README or package was invalid, or execution failed, timed out or exceeded the 256 KiB per-stream limit. |

Only use packages you trust. FirstRun starts the installed bin directly with Node and reviewed arguments. It never evaluates Markdown in a shell, downloads dependencies or checks npm registry resolution. It sets a temporary home and working directory, passes PATH and NO_COLOR, drops other inherited environment variables and omits raw child output from reports. The child still has normal filesystem and network access. A timeout targets the direct child only.

## Development and release

Run `npm ci --offline --ignore-scripts --no-audit` and `npm run verify`. The read-only workflow checks Node 20, 22, 24 and 26 on pull requests or manual dispatch. A separate [consumer fixture](test/consumers/package.json) installs locked registry artifacts with lifecycle scripts disabled. Run `npm ci --prefix test/consumers --ignore-scripts --no-audit --no-fund` and `npm test --prefix test/consumers` to repeat that step locally. The root verification stays offline. Use `npm pack --ignore-scripts` to prepare a local candidate. Release with `npm publish --access public` from a clean, verified tree on `main`. Track the next steps in [ROADMAP.md](ROADMAP.md).
