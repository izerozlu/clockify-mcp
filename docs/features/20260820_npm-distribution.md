# npm distribution via npx — Status & Follow-ups

Packages the server for distribution on the npm registry so users can install it
with `npx` instead of cloning and building from source. The published name is the
scoped `@io_zlu/clockify-mcp`. The server's runtime behavior and tool surface
are unchanged; this is purely packaging, metadata, and documentation.

---

## Implemented

- `src/server.ts`
  - Adds a `#!/usr/bin/env node` shebang so the file runs as an executable when
    invoked through the `bin` entry (required for `npx` and the `clockify-mcp` bin).
- `package.json`
  - Renames the package to the scoped name `@io_zlu/clockify-mcp` (the unscoped
    `clockify-mcp` name is unavailable).
  - Adds publishing metadata: `license` (MIT), `author`, `main`, `engines`
    (`node >=18`), `repository`, `bugs`, `homepage`, and `keywords`.
  - Adds a `prepublishOnly` script that runs `npm run build` before publish.
  - Adds `README.md` to the `files` allowlist so it ships in the tarball.
- `LICENSE`
  - New MIT license file, copyright 2026 izerozlu.
- `README.md`
  - Replaces the clone-and-build "Installation" flow with an "Install" section
    that uses `npx -y @io_zlu/clockify-mcp` for Claude Code and other MCP clients.
  - Adds an "Installing with an AI agent" note and a "From source (development)"
    section that keeps the clone/build instructions for contributors.
- `AGENTS.md`
  - Adds an "Installing this MCP for a user" section instructing agents to register
    the published npm package with `npx` rather than cloning or building.

---

## Real-environment verification status

Full end-to-end verification requires publishing to the npm registry, which is not
done in this diff.

### Verified

1. **Package contents.** `npm pack --dry-run` reported a clean tarball with the
   expected files.

### Pending

1. **Publish to npm.** Requires an interactive `npm login` as the `io_zlu` scope owner,
   then `npm publish --access public` (the scoped name needs `--access public`).
2. **Install via npx.** `npx -y @io_zlu/clockify-mcp` can only be verified after
   the package is published.

Not yet published. The package builds and packs cleanly, but the npm publish and
the npx install path remain unverified until publish happens.

---

## Out of scope / tracked follow-ups

- **npm publish** — The actual `npm publish --access public` step is a manual,
  authenticated action left to the maintainer; it is not part of this diff.
- **OCI / Docker distribution** — A `Dockerfile` and GHCR image
  (`ghcr.io/izerozlu/clockify-mcp`) with matching README steps are a separate,
  later feature.

---

## Risks and constraints (still active)

- **License assumption.** The MIT license was chosen as a default; confirm it is
  the intended license before publishing, since it becomes public and hard to
  retract once shipped.
- **Scoped-name publish flag.** Publishing a scoped package without
  `--access public` defaults to a private (paid) publish or fails; the publish
  command must include `--access public`.
