# AGENTS.md

Instructions for AI agents working in this repository.

## What this project is

A stdio MCP server that talks to the Clockify REST API. All source lives in `src/`:

- `src/server.ts`: tool registration and input schemas, the MCP entry point.
- `src/clockify.ts`: thin wrappers around the Clockify REST endpoints.
- `src/resolve.ts`: resolves workspace and project names to ids.

`npm run build` compiles to `dist/`. Format with `npm run format` (Prettier config in
`.prettierrc.json`: single quotes, semicolons, 100 column width, 2 space indent).

## `docs/features/`

`docs/features/` is the feature history of this repo. It records **why** a change was made
and how it behaves, which is context that the code and `git log` do not carry on their own.

Layout:

- One file per feature, named `YYYYMMDD_slug.md` (date the feature was finalized).
- `docs/features/INDEX.md`: a newest-first markdown table summarizing every feature doc.

### How agents should use it

**Reading.** Before changing behavior in an area you are unfamiliar with, read
`docs/features/INDEX.md` first. It is written to be scannable, so you can find the relevant
feature from the table alone and open only the one or two docs you actually need instead of
reading every file. Use it to answer "does this already exist?", "why is it written this
way?", and "what were the constraints?".

**Writing.** When a feature is complete, add a feature doc and a matching `INDEX.md` row in
the same commit series as the code. The `/finalize-feature` skill does both: it generates the
doc from the uncommitted diff, updates the index, and commits everything in logical groups.
Prefer it over hand-writing the doc.

A feature doc should cover what the feature does, the user-facing surface it adds or changes
(tool names, parameters, environment variables), the notable decisions and trade-offs behind
it, and anything deliberately left out. It is not a changelog line and not a diff summary.

**Do not** put feature docs anywhere else, do not create nested folders under
`docs/features/`, and do not let `INDEX.md` drift out of sync with the files next to it.

## Conventions

- No em dashes in prose (docs, comments, commit messages). Use commas, parentheses, or
  separate sentences.
- No `Co-Authored-By` lines in commit messages.
- Workspaces and projects are always addressed by name in tool inputs, never by id. If a name
  is ambiguous or missing, tools return the candidate list instead of guessing.
- Local, gitignored notes for in-flight work live in `MEMORY.md` at the repo root. That file
  is scratch state, not documentation. Durable feature context belongs in `docs/features/`.
