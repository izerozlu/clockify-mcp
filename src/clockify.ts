/**
 * Minimal Clockify API client used by the MCP server.
 *
 * Mirrors the request/response shapes and error message style already used
 * in server.js (status, statusText, and response body in the error message),
 * but implemented in TypeScript with the global fetch (Node 22+, no
 * node-fetch dependency needed here).
 */

const API_BASE = 'https://api.clockify.me/api/v1';

function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Api-Key': process.env.API_KEY || '',
  };
}

export interface Workspace {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  archived: boolean;
  clientId: string | null;
}

export interface CurrentUser {
  id: string;
}

export interface Task {
  id: string;
  name: string;
}

export interface TimeEntry {
  id: string;
  projectId: string | null;
  taskId?: string | null;
  description?: string;
  billable?: boolean;
  timeInterval: {
    start: string;
    end: string | null;
  };
}

export interface UpdateTimeEntryInput {
  start: string;
  end: string;
  billable: boolean;
  description: string;
  projectId: string;
  taskId?: string;
}

export interface CreateTimeEntryInput {
  start: string;
  end: string;
  billable: boolean;
  description: string;
  projectId: string;
  taskId?: string;
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const response = await fetch(`${API_BASE}/workspaces`, {
    method: 'GET',
    headers: headers(),
  });

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error fetching workspaces: ${response.status} ${response.statusText} - ${body}`
    );
  }

  const data = (await response.json()) as Array<{ id: string; name: string }>;
  return data.map((w) => ({ id: w.id, name: w.name }));
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const response = await fetch(`${API_BASE}/user`, {
    method: 'GET',
    headers: headers(),
  });

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error fetching current user: ${response.status} ${response.statusText} - ${body}`
    );
  }

  const data = (await response.json()) as { id: string };
  return { id: data.id };
}

export async function listProjects(workspaceId: string): Promise<Project[]> {
  const response = await fetch(
    `${API_BASE}/workspaces/${workspaceId}/projects?archived=false&page-size=200`,
    {
      method: 'GET',
      headers: headers(),
    }
  );

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(`Error fetching projects: ${response.status} ${response.statusText} - ${body}`);
  }

  const data = (await response.json()) as Array<{
    id: string;
    name: string;
    archived: boolean;
    clientId: string | null;
  }>;
  return data.map((p) => ({
    id: p.id,
    name: p.name,
    archived: p.archived,
    clientId: p.clientId ?? null,
  }));
}

export async function listTasks(workspaceId: string, projectId: string): Promise<Task[]> {
  const response = await fetch(
    `${API_BASE}/workspaces/${workspaceId}/projects/${projectId}/tasks?page-size=200`,
    {
      method: 'GET',
      headers: headers(),
    }
  );

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(`Error fetching tasks: ${response.status} ${response.statusText} - ${body}`);
  }

  const data = (await response.json()) as Array<{ id: string; name: string }>;
  return data.map((t) => ({ id: t.id, name: t.name }));
}

export async function listTimeEntriesInRange(
  workspaceId: string,
  userId: string,
  startIso: string,
  endIso: string
): Promise<TimeEntry[]> {
  const params = new URLSearchParams({
    start: startIso,
    end: endIso,
    'page-size': '1000',
  });

  const response = await fetch(
    `${API_BASE}/workspaces/${workspaceId}/user/${userId}/time-entries?${params.toString()}`,
    {
      method: 'GET',
      headers: headers(),
    }
  );

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error fetching time entries: ${response.status} ${response.statusText} - ${body}`
    );
  }

  return (await response.json()) as TimeEntry[];
}

export async function listRecentEntries(
  workspaceId: string,
  userId: string,
  days = 30
): Promise<TimeEntry[]> {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);

  return listTimeEntriesInRange(workspaceId, userId, start.toISOString(), end.toISOString());
}

export async function createTimeEntry(
  workspaceId: string,
  entry: CreateTimeEntryInput
): Promise<unknown> {
  const response = await fetch(`${API_BASE}/workspaces/${workspaceId}/time-entries`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      start: entry.start,
      end: entry.end,
      billable: entry.billable,
      description: entry.description,
      projectId: entry.projectId,
      ...(entry.taskId ? { taskId: entry.taskId } : {}),
      tagIds: [],
      customFields: [],
    }),
  });

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error creating time entry: ${response.status} ${response.statusText} - ${body}`
    );
  }

  return response.json();
}

export async function updateTimeEntry(
  workspaceId: string,
  entryId: string,
  entry: UpdateTimeEntryInput
): Promise<unknown> {
  const response = await fetch(`${API_BASE}/workspaces/${workspaceId}/time-entries/${entryId}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({
      start: entry.start,
      end: entry.end,
      billable: entry.billable,
      description: entry.description,
      projectId: entry.projectId,
      ...(entry.taskId ? { taskId: entry.taskId } : {}),
      tagIds: [],
      customFields: [],
    }),
  });

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error updating time entry: ${response.status} ${response.statusText} - ${body}`
    );
  }

  return response.json();
}

export async function deleteTimeEntry(workspaceId: string, entryId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/workspaces/${workspaceId}/time-entries/${entryId}`, {
    method: 'DELETE',
    headers: headers(),
  });

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new Error(
      `Error deleting time entry: ${response.status} ${response.statusText} - ${body}`
    );
  }
}
