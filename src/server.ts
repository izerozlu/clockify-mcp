import 'dotenv/config';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fromZonedTime } from 'date-fns-tz';
import { z } from 'zod';

import { createTimeEntry } from './clockify.js';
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

function todayInTimeZone(tz: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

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

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('Fatal error starting Clockify MCP server:', error);
  process.exit(1);
});
