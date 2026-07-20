# Clockify MCP

An MCP (Model Context Protocol) server for creating Clockify time entries. An MCP client (Claude Desktop, Claude Code, etc.) can create time entries directly by talking to the Clockify REST API, no web app needed.

It exposes two tools:

- `create_time_entry`: creates a single billable time entry for a given date and start/end time.
- `fill_standard_workdays`: fills the standard three daily entries (07:00-11:00, 11:00-12:00, 12:00-16:00) for a list of dates, or for every weekday in a date range.

Workspace and project are always given by name, not by id. If a name is missing or matches more than one workspace/project, the tool returns the list of recently used options instead of creating anything, so you can call it again with a more specific name.

## Environment variables

- `API_KEY` (required): your Clockify API key.
- `CLOCKIFY_TZ` (optional): the timezone used to interpret the `date`/`start`/`end` values, for example `Europe/Istanbul`. If not set, it defaults to the system's local timezone.

Copy `.env.example` to `.env` and fill it in, or pass these via your MCP client's `env` block (see below).

## Installation

Clone the repository and build it:

```bash
git clone https://github.com/izerozlu/clockify-mcp.git
cd clockify-mcp
npm install
npm run build
```

The build compiles the server to `dist/server.js`. Note its absolute path (run `pwd` inside the repo), you'll need it when registering the server below.

## Build and run

```bash
npm install
npm run build
npm start
```

`npm start` runs `node dist/server.js`, which speaks MCP over stdio.

## Registering with an MCP client

### Claude Code

From the repo root, register the built server in one command:

```bash
claude mcp add clockify \
  --scope user \
  --env API_KEY=your-clockify-key \
  --env CLOCKIFY_TZ=Europe/Istanbul \
  -- node "$(pwd)/dist/server.js"
```

`--scope user` makes the server available in every directory. Drop the flag to register it only for the current project (the default `local` scope).

### Other MCP clients

Add an entry like this to your MCP client's configuration (adjust the path and env values for your machine):

```json
{
  "mcpServers": {
    "clockify": {
      "command": "node",
      "args": ["/absolute/path/to/clockify-mcp/dist/server.js"],
      "env": { "API_KEY": "your-clockify-key", "CLOCKIFY_TZ": "Europe/Istanbul" }
    }
  }
}
```

## Tool reference

### `create_time_entry`

| Field         | Required | Description                                        |
| ------------- | -------- | -------------------------------------------------- |
| `date`        | yes      | Day of the entry, `YYYY-MM-DD`                     |
| `start`       | yes      | Start time, `HH:MM` (interpreted in `CLOCKIFY_TZ`) |
| `end`         | yes      | End time, `HH:MM`                                  |
| `description` | no       | Entry description (default empty)                  |
| `project`     | no       | Project name (resolved to id internally)           |
| `workspace`   | no       | Workspace name (resolved to id internally)         |

### `fill_standard_workdays`

| Field         | Required | Description                                      |
| ------------- | -------- | ------------------------------------------------ |
| `startDate`   | no*      | Start of range, `YYYY-MM-DD`                     |
| `endDate`     | no       | End of range, `YYYY-MM-DD` (default today)       |
| `dates`       | no*      | Explicit list of `YYYY-MM-DD` dates (used as-is) |
| `description` | no       | Description applied to each entry                |
| `project`     | no       | Project name                                     |
| `workspace`   | no       | Workspace name                                   |

*Provide either `startDate` (a range, expanded to weekdays only) or `dates`.
