# FirstRun roadmap

## Alpha acceptance

- [x] Match a reviewed spec to a fenced README line and run the trusted Node entry with a fresh home and working directory.
- [x] Exercise plain and piped commands, intentional nonzero exits, output drift, timeouts and oversized output.
- [x] Bundle reusable checks for ClaimGuard and SunsetScan and verify an offline install.

- [x] Exercise the bundled specs against published ClaimGuard 0.3.3 and SunsetScan 0.4.3 in the [CI matrix](.github/workflows/verify.yml). Update the [fixture lockfile](test/consumers/package-lock.json) deliberately when reviewing another release.

## Next milestone

1. Use the two specs on each package candidate. Keep the projects' own smoke tests independent so they can run before this tool is published.
2. Try two unrelated CLI projects with different bin layouts. Record unsupported commands without saving their stdout or any user inputs.
3. Add a new syntax form only when a real fixture demonstrates it and the runner can still avoid shell evaluation. Keep the current spec format stable and add a version field for the schema before incompatible changes.

## Release decision

Use a standalone public release if two independent maintainers want a recurring CI check. Otherwise keep the MIT source and specs as a small reusable recipe. A release candidate must pass the Node matrix and an isolated tarball install with no runtime dependencies. Roll back by pinning the previous verified tarball and matching spec.
