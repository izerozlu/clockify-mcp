# Feature Index

Newest-first index of every feature doc in this folder. One row per `YYYYMMDD_*.md` file.

| Date | Doc | Title | Summary | Files | Tokens |
|------|-----|-------|---------|-------|--------|
| 2026-08-20 | [npm-distribution](20260820_npm-distribution.md) | npm distribution via npx | Packages the server for the npm registry so users install with npx instead of cloning and building | src/server.ts, package.json, LICENSE, README.md, AGENTS.md | npm, npx, publish, scoped package, @izerozlu/clockify-mcp, shebang, bin, prepublishOnly, license, distribution |
| 2026-08-18 | [time-entry-editing-and-tasks](20260818_time-entry-editing-and-tasks.md) | Time entry editing and task support | Adds list/update/delete time entry tools and optional task-by-name support across create and update | src/clockify.ts, src/resolve.ts, src/server.ts | list_time_entries, update_time_entry, delete_time_entry, task, listTasks, resolveTask, updateTimeEntry, deleteTimeEntry, timeInTimeZone, entriesOnDate, formatDuration, timezone, clockify |
| 2026-07-20 | [check-logged-hours](20260720_check-logged-hours.md) | Check logged hours per day | Adds a `check_logged_hours` MCP tool that reports hours logged per weekday and flags short days | src/server.ts, src/clockify.ts, README.md, src/resolve.ts, .gitignore, AGENTS.md | check_logged_hours, logged hours, weekday, expectedHours, period, listTimeEntriesInRange, dateInTimeZone, periodStartDate, timezone, clockify |
