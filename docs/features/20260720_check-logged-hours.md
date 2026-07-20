# Check logged hours per day — Status & Follow-ups

Adds a `check_logged_hours` MCP tool that reports how many hours are logged on each weekday in a
date range and flags days that fall short of an expected daily total (8h by default). It answers
"which days am I missing time on?" without opening the Clockify web app, and it pairs with the
existing `fill_standard_workdays` tool, which can then backfill the flagged days. The existing
`create_time_entry` and `fill_standard_workdays` tools are unchanged, and `listRecentEntries`
keeps its previous signature and behavior for callers that already use it.

---

## Implemented

- `src/server.ts`
  - Registers the `check_logged_hours` tool. Inputs: `startDate`, `period` (`month` | `week`),
    `endDate`, `expectedHours`, `workspace`. `startDate` takes precedence over `period`; if
    neither is given the tool returns an error asking for one. `endDate` defaults to today in
    `CLOCKIFY_TZ`.
  - Adds `periodStartDate(period, tz)`: `month` resolves to the first calendar day of the
    current month, `week` resolves to Monday of the current week.
  - Splits the old `todayInTimeZone` into `dateInTimeZone(instant, tz)` plus a
    `todayInTimeZone(tz)` wrapper, so an arbitrary instant (an entry's start time) can be mapped
    to a local calendar day rather than only "now".
  - Buckets entries by the local calendar date of their **start** time, sums the durations, and
    compares each weekday against `expectedHours` (`DEFAULT_EXPECTED_HOURS = 8`). Output is one
    line per weekday marked `✓`, `✗ (short by Nh)`, or `✗ (missing)`, followed by a
    complete/incomplete summary.
  - Skips entries with no `timeInterval.end` (still-running timers) and any non-finite or
    non-positive duration.
  - Reuses the existing workspace resolution flow: an ambiguous or missing workspace name
    returns the candidate list instead of guessing.
- `src/clockify.ts`
  - Adds `listTimeEntriesInRange(workspaceId, userId, startIso, endIso)` with `page-size=1000`,
    so a full month of entries comes back in one request.
  - Rewrites `listRecentEntries(workspaceId, userId, days)` as a thin wrapper over the new
    function. Its signature and default (`days = 30`) are unchanged.
  - Generalizes the fetch error message from "recent time entries" to "time entries".
- `README.md`
  - Documents `--scope user` on the `claude mcp add` command and what dropping it means.
  - Reformats the existing tool parameter tables (alignment only, no content change).
- `src/resolve.ts`
  - Formatting only: collapses the `Resolution<T>` union onto one line.
- `.gitignore`
  - Ignores the repo-local `MEMORY.md` scratch notes file.
- `AGENTS.md`
  - New file. Describes the project layout, the `docs/features/` convention and how agents
    should read and write it, and the repo's prose/commit conventions.

---

## Real-environment verification status

End-to-end verification needs a live Clockify account: a valid `API_KEY`, at least one
workspace, and existing time entries in the queried range. None of that is available in this
working tree, so the tool's output has not been checked against real Clockify data.

### Verified

1. **Type check / build.** `npm run build` (`tsc`) completes with no errors.
2. **Formatting.** `npx prettier --check .` reports all files conform.

The repo has no test suite, so no unit or integration tests were run. Treat the tool as
compiled-and-reviewed but not yet exercised against the Clockify API.

---

## Out of scope / tracked follow-ups

- **README entry for `check_logged_hours`.** The README still describes the server as exposing
  two tools and does not document the new one. Adding it is a docs-only follow-up.
- **Distribution (npm / OCI).** Publishing the server to npm and GHCR, and the matching README
  install sections, remain unstarted and unrelated to this diff.

---

## Risks and constraints (still active)

- **Entries are attributed to the local date of their start time.** An entry that crosses
  midnight in `CLOCKIFY_TZ` counts entirely toward the day it started on, so a night shift can
  make one day look over-logged and the next look empty.
- **Page size is a hard cap, not a paginator.** `listTimeEntriesInRange` requests 1000 entries
  and does not follow further pages. A range with more entries than that would silently
  under-report.
- **`expectedHours` is a flat per-weekday number.** Public holidays, part-time schedules, and
  approved leave are not modeled, so those days are always reported as short or missing.
