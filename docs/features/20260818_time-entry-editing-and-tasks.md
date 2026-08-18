# Time entry editing and task support — Status & Follow-ups

Adds the missing write and read halves of the entry lifecycle. Before this change the server
could only create entries (`create_time_entry`, `fill_standard_workdays`) and report daily
totals (`check_logged_hours`), so a wrong entry could not be corrected from an MCP client.
Three tools are added (`list_time_entries`, `update_time_entry`, `delete_time_entry`) and
Clockify tasks become addressable by name wherever a project is.

Existing behavior is unchanged: `create_time_entry` keeps the same required fields and still
defaults to billable, `fill_standard_workdays` and `check_logged_hours` are untouched, and the
new `task` parameter is optional, so calls written before this change behave exactly as before.
Tasks follow the established convention that entities are addressed by name and an ambiguous
name returns a candidate list instead of a guess.

---

## Implemented

- `src/clockify.ts`
  - `listTasks(workspaceId, projectId)` fetches a project's tasks (page size 200, single page).
  - `updateTimeEntry(workspaceId, entryId, entry)` issues `PUT /time-entries/{id}`. Clockify
    treats this as a full replacement, so the caller must send every field it wants kept.
  - `deleteTimeEntry(workspaceId, entryId)` issues `DELETE /time-entries/{id}`.
  - `TimeEntry` now also carries `taskId`, `description`, and `billable`, which the update flow
    needs to preserve fields the caller did not pass.
  - `taskId` is omitted from create/update request bodies when absent, rather than sent as null.

- `src/resolve.ts`
  - `resolveTask(workspaceId, projectId, name)` mirrors `resolveProject`: exact
    case-insensitive match wins; otherwise it returns up to 15 similar (or all) task names and
    asks the caller to try again with an exact name.

- `src/server.ts`
  - `create_time_entry` accepts an optional `task` name, resolved within the resolved project,
    and names the task in its confirmation message.
  - `update_time_entry` identifies the target entry by its current `date` plus `start` time.
    If that pair does not match exactly one entry, the tool prints the day's entries and makes
    no change. It can move an entry's times (`newStart`, `newEnd`), move it to another date
    (`newDate`), and change `description`, `project`, or `task`. Unspecified fields are read
    back from the existing entry. Changing `project` without giving a `task` clears the task,
    because a task belongs to one project. Entries with no project, or still running with no
    end time, are rejected with an explicit instruction instead of a partial write.
  - `delete_time_entry` deletes the single entry starting at `start`, or every entry on `date`
    when `start` is omitted, and echoes back the entries it removed.
  - `list_time_entries` is read-only. It lists a range (`startDate`, or `period` of `month`/
    `week`, ending `endDate` or today) grouped by local date, showing time range, duration,
    project name, task name, and description, with per-day subtotals and a grand total.
    Running entries are listed as `(running)` and excluded from totals.
  - Shared helpers: `timeInTimeZone` formats an instant as local `HH:MM` (`h23`), which is what
    both editing tools match `start` against; `entriesOnDate` fetches a local day and drops
    neighboring-day entries that a UTC range query pulls in near timezone boundaries;
    `formatDuration` renders `2h` / `1.5h`; `formatEntryLine` renders the disambiguation lists.

---

## Real-environment verification status

End-to-end verification needs a live Clockify workspace with a valid `API_KEY`, at least one
project that has named tasks, and existing entries to edit or delete. The new endpoints
(`GET .../projects/{id}/tasks`, `PUT`, `DELETE` on `/time-entries/{id}`) have not been
exercised against the live API as part of this change.

### Verified

1. **Type check and build.** `npm run build` (`tsc`) passes with no errors.
2. **Formatting.** `npx prettier --check src/` reports all files match the repo style.

There are no automated tests in this repo, so no test suite was run. The feature is ready for
manual verification against a real workspace; treat the write paths (`update_time_entry`,
`delete_time_entry`) as unverified until then.

---

## Out of scope / tracked follow-ups

- **README tool reference** — the README still says the server exposes two tools and documents
  only `create_time_entry` and `fill_standard_workdays`. It was already stale for
  `check_logged_hours` before this change, and this change adds four more gaps (`task`,
  `list_time_entries`, `update_time_entry`, `delete_time_entry`). Updating it is a separate
  documentation pass.
- **Task creation** — tasks can only be selected, not created. A task that does not exist in
  Clockify must be created in the web app first.
- **Task pagination** — `listTasks` reads one page of 200 tasks. Projects with more tasks than
  that will not resolve names past the first page.
- **Identifying entries by id** — both editing tools address entries by date plus start time,
  the values a user can see. Entry ids are never accepted as input.

---

## Risks and constraints (still active)

- **`delete_time_entry` with no `start` deletes the whole day.** This is intentional (it exists
  to clear a day before refilling it), but it is destructive and irreversible, and the tool
  description is the only guard against a caller omitting `start` by accident.
- **Duplicate start times block editing.** Two entries that start at the same local minute
  cannot be updated, because `start` no longer identifies one entry. The tool reports the
  ambiguity rather than picking one.
- **`update_time_entry` writes a full entry.** Because Clockify's `PUT` replaces the resource,
  any field the server does not read back and resend is lost. Tags and custom fields are sent
  empty, so an entry edited through this tool loses tags it had.
- **Cross-midnight entries are not expressible.** Start and end are both interpreted on the
  same date, so an entry ending after midnight cannot be created or updated.
- **`list_time_entries` fetches tasks per project.** One extra API call per distinct project
  that has tasked entries in the range, which grows with range width.
