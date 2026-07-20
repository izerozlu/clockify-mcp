import 'dotenv/config';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fromZonedTime } from 'date-fns-tz';
import { z } from 'zod';

import { createTimeEntry, getCurrentUser, listTimeEntriesInRange } from './clockify.js';
import { resolveProject, resolveWorkspace } from './resolve.js';

function getTimeZone(): string {
  return process.env.CLOCKIFY_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function toUtcIso(date: string, time: string, tz: string): string {
  return fromZonedTime(`${date}T${time}:00`, tz).toISOString();
}

type ToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

function textResponse(text: string, isError = false): ToolResponse {
  return { content: [{ type: 'text', text }], isError };
}

function missingApiKeyResponse(): ToolResponse {
  return textResponse(
    'API_KEY is not set. Add API_KEY=<your Clockify API key> to the environment (for example, in .env) and try again.',
    true
  );
}

/**
 * Expands a startDate..endDate range (inclusive) into weekday-only
 * YYYY-MM-DD strings. Dates are treated as plain calendar dates, not
 * converted through any timezone.
 */
function expandWeekdays(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  while (cursor.getTime() <= end.getTime()) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

function dateInTimeZone(instant: Date, tz: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(instant);
}

function todayInTimeZone(tz: string): string {
  return dateInTimeZone(new Date(), tz);
}

/**
 * Resolves the start date for a "month" or "week" period relative to today
 * in the given timezone. "month" is the first calendar day of the current
 * month; "week" is Monday of the current week. Returns a YYYY-MM-DD string.
 */
function periodStartDate(period: 'month' | 'week', tz: string): string {
  const today = todayInTimeZone(tz);
  if (period === 'month') {
    return `${today.slice(0, 7)}-01`;
  }
  const cursor = new Date(`${today}T00:00:00Z`);
  const dow = cursor.getUTCDay(); // 0 = Sunday .. 6 = Saturday
  const daysSinceMonday = (dow + 6) % 7;
  cursor.setUTCDate(cursor.getUTCDate() - daysSinceMonday);
  return cursor.toISOString().slice(0, 10);
}

const DEFAULT_EXPECTED_HOURS = 8;

const STANDARD_WORKDAY_SEGMENTS = [
  { start: '07:00', end: '11:00' },
  { start: '11:00', end: '12:00' },
  { start: '12:00', end: '16:00' },
];

const server = new McpServer({
  name: 'clockify-mcp',
  version: '1.0.0',
});

server.registerTool(
  'create_time_entry',
  {
    title: 'Create a Clockify time entry',
    description:
      'Creates a single billable time entry in Clockify for a given date and time range. ' +
      'Workspace and project are resolved by name; if a name is missing or ambiguous, the tool ' +
      'returns the available options instead of creating anything.',
    inputSchema: {
      date: z.string().describe('Date of the entry, YYYY-MM-DD'),
      start: z.string().describe('Start time, HH:MM (24h, local to CLOCKIFY_TZ)'),
      end: z.string().describe('End time, HH:MM (24h, local to CLOCKIFY_TZ)'),
      description: z.string().optional().default(''),
      project: z.string().optional().describe('Project name (exact match preferred)'),
      workspace: z.string().optional().describe('Workspace name (exact match preferred)'),
    },
  },
  async ({ date, start, end, description, project, workspace }) => {
    if (!process.env.API_KEY) {
      return missingApiKeyResponse();
    }

    try {
      const workspaceResolution = await resolveWorkspace(workspace);
      if (workspaceResolution.status === 'needs-selection') {
        return textResponse(workspaceResolution.message);
      }
      const resolvedWorkspace = workspaceResolution.value;

      const projectResolution = await resolveProject(resolvedWorkspace.id, project);
      if (projectResolution.status === 'needs-selection') {
        return textResponse(projectResolution.message);
      }
      const resolvedProject = projectResolution.value;

      const tz = getTimeZone();
      const startIso = toUtcIso(date, start, tz);
      const endIso = toUtcIso(date, end, tz);

      await createTimeEntry(resolvedWorkspace.id, {
        start: startIso,
        end: endIso,
        billable: true,
        description: description ?? '',
        projectId: resolvedProject.id,
      });

      return textResponse(
        `Created time entry on ${date} from ${start} to ${end} in workspace "${resolvedWorkspace.name}", project "${resolvedProject.name}".`
      );
    } catch (error) {
      return textResponse(error instanceof Error ? error.message : String(error), true);
    }
  }
);

server.registerTool(
  'fill_standard_workdays',
  {
    title: 'Fill standard workday time entries',
    description:
      'Creates the standard three daily time entries (07:00-11:00, 11:00-12:00, 12:00-16:00) ' +
      'for a set of dates, either an explicit list or a weekday-only date range. Workspace and ' +
      'project are resolved by name; if a name is missing or ambiguous, the tool returns the ' +
      'available options instead of creating anything.',
    inputSchema: {
      startDate: z.string().optional().describe('Range start, YYYY-MM-DD'),
      endDate: z
        .string()
        .optional()
        .describe('Range end, YYYY-MM-DD (defaults to today if startDate is given)'),
      dates: z.array(z.string()).optional().describe('Explicit list of YYYY-MM-DD dates'),
      description: z.string().optional().default(''),
      project: z.string().optional().describe('Project name (exact match preferred)'),
      workspace: z.string().optional().describe('Workspace name (exact match preferred)'),
    },
  },
  async ({ startDate, endDate, dates, description, project, workspace }) => {
    if (!process.env.API_KEY) {
      return missingApiKeyResponse();
    }

    const tz = getTimeZone();

    let targetDates: string[];
    if (dates && dates.length > 0) {
      targetDates = dates;
    } else if (startDate) {
      const effectiveEndDate = endDate || todayInTimeZone(tz);
      targetDates = expandWeekdays(startDate, effectiveEndDate);
    } else {
      return textResponse(
        'Please provide either "dates" (a list of YYYY-MM-DD dates) or "startDate" (optionally with "endDate").',
        true
      );
    }

    try {
      const workspaceResolution = await resolveWorkspace(workspace);
      if (workspaceResolution.status === 'needs-selection') {
        return textResponse(workspaceResolution.message);
      }
      const resolvedWorkspace = workspaceResolution.value;

      const projectResolution = await resolveProject(resolvedWorkspace.id, project);
      if (projectResolution.status === 'needs-selection') {
        return textResponse(projectResolution.message);
      }
      const resolvedProject = projectResolution.value;

      for (const date of targetDates) {
        for (const segment of STANDARD_WORKDAY_SEGMENTS) {
          const startIso = toUtcIso(date, segment.start, tz);
          const endIso = toUtcIso(date, segment.end, tz);

          await createTimeEntry(resolvedWorkspace.id, {
            start: startIso,
            end: endIso,
            billable: true,
            description: description ?? '',
            projectId: resolvedProject.id,
          });
        }
      }

      return textResponse(
        `Filled standard workdays in workspace "${resolvedWorkspace.name}", project "${resolvedProject.name}" ` +
          `for ${targetDates.length} date(s):\n${targetDates.map((d) => `- ${d}`).join('\n')}`
      );
    } catch (error) {
      return textResponse(error instanceof Error ? error.message : String(error), true);
    }
  }
);

server.registerTool(
  'check_logged_hours',
  {
    title: 'Check logged hours per day',
    description:
      'Reports how many hours are logged per weekday in a date range and flags days below the ' +
      'expected daily total (default 8h). The range starts from an explicit startDate or from ' +
      'the beginning of the current month or week; it ends today unless endDate is given. ' +
      'Weekends are skipped. Only completed entries are counted; still-running entries are ignored.',
    inputSchema: {
      startDate: z
        .string()
        .optional()
        .describe('Range start, YYYY-MM-DD. Takes precedence over "period".'),
      period: z
        .enum(['month', 'week'])
        .optional()
        .describe(
          'Start from the beginning of the current month or week (Monday). Ignored if startDate is given.'
        ),
      endDate: z.string().optional().describe('Range end, YYYY-MM-DD (defaults to today)'),
      expectedHours: z
        .number()
        .optional()
        .describe('Expected logged hours per weekday. Defaults to 8.'),
      workspace: z.string().optional().describe('Workspace name (exact match preferred)'),
    },
  },
  async ({ startDate, period, endDate, expectedHours, workspace }) => {
    if (!process.env.API_KEY) {
      return missingApiKeyResponse();
    }

    const tz = getTimeZone();

    let resolvedStartDate: string;
    if (startDate) {
      resolvedStartDate = startDate;
    } else if (period) {
      resolvedStartDate = periodStartDate(period, tz);
    } else {
      return textResponse(
        'Please provide either "startDate" (YYYY-MM-DD) or "period" ("month" or "week").',
        true
      );
    }

    const effectiveEndDate = endDate || todayInTimeZone(tz);
    const expected = expectedHours ?? DEFAULT_EXPECTED_HOURS;

    const weekdays = expandWeekdays(resolvedStartDate, effectiveEndDate);
    if (weekdays.length === 0) {
      return textResponse(
        `No weekdays found in the range ${resolvedStartDate} to ${effectiveEndDate}.`,
        true
      );
    }

    try {
      const workspaceResolution = await resolveWorkspace(workspace);
      if (workspaceResolution.status === 'needs-selection') {
        return textResponse(workspaceResolution.message);
      }
      const resolvedWorkspace = workspaceResolution.value;

      const user = await getCurrentUser();

      const startIso = toUtcIso(resolvedStartDate, '00:00', tz);
      const endIso = toUtcIso(effectiveEndDate, '23:59', tz);

      const entries = await listTimeEntriesInRange(resolvedWorkspace.id, user.id, startIso, endIso);

      const hoursByDate = new Map<string, number>(weekdays.map((d) => [d, 0]));

      for (const entry of entries) {
        if (!entry.timeInterval?.end) {
          continue;
        }
        const startMs = Date.parse(entry.timeInterval.start);
        const endMs = Date.parse(entry.timeInterval.end);
        const hours = (endMs - startMs) / 3_600_000;
        if (!isFinite(hours) || hours <= 0) {
          continue;
        }
        const localDate = dateInTimeZone(new Date(startMs), tz);
        if (hoursByDate.has(localDate)) {
          hoursByDate.set(localDate, (hoursByDate.get(localDate) as number) + hours);
        }
      }

      const lines: string[] = [];
      let completeCount = 0;
      const incompleteDates: string[] = [];

      for (const day of weekdays) {
        const hours = hoursByDate.get(day) as number;
        const rounded = Math.round(hours * 10) / 10;
        if (hours + 1e-9 >= expected) {
          lines.push(`- ${day}  ${rounded.toFixed(1)}h  ✓`);
          completeCount++;
        } else if (hours > 0) {
          const short = Math.round((expected - hours) * 10) / 10;
          lines.push(`- ${day}  ${rounded.toFixed(1)}h  ✗ (short by ${short.toFixed(1)}h)`);
          incompleteDates.push(day);
        } else {
          lines.push(`- ${day}  0.0h  ✗ (missing)`);
          incompleteDates.push(day);
        }
      }

      let summary = `Complete: ${completeCount}/${weekdays.length} weekday(s).`;
      if (incompleteDates.length > 0) {
        summary += ` Incomplete: ${incompleteDates.join(', ')}.`;
      }

      const header =
        `Logged hours in workspace "${resolvedWorkspace.name}" ` +
        `from ${resolvedStartDate} to ${effectiveEndDate} (expected ${expected}h/day):`;

      return textResponse(`${header}\n\n${lines.join('\n')}\n\n${summary}`);
    } catch (error) {
      return textResponse(error instanceof Error ? error.message : String(error), true);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('Fatal error starting Clockify MCP server:', error);
  process.exit(1);
});
