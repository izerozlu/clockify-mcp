/**
 * Name-based and recency-based resolution of Clockify workspaces and
 * projects. Tool inputs always refer to workspaces/projects by name, never
 * by id, so this module turns a (possibly missing) name into either a
 * resolved id or a list of candidates the caller should choose from.
 *
 * A tool must never create a time entry when resolution comes back as
 * "needs-selection": it should surface the candidates as text and stop.
 */

import {
  getCurrentUser,
  listProjects,
  listRecentEntries,
  listTasks,
  listWorkspaces,
  type Project,
  type Workspace,
} from './clockify.js';

const RECENT_DAYS = 30;
const MAX_WORKSPACE_CANDIDATES = 5;
const MAX_PROJECT_CANDIDATES = 15;
const MAX_TASK_CANDIDATES = 15;

export type Resolution<T> =
  { status: 'resolved'; value: T } | { status: 'needs-selection'; message: string };

export interface ResolvedWorkspace {
  id: string;
  name: string;
}

export interface ResolvedProject {
  id: string;
  name: string;
}

export interface ResolvedTask {
  id: string;
  name: string;
}

function formatCandidateList(names: string[], recommended?: string): string {
  return names
    .map((name) => (name === recommended ? `${name} (recommended)` : name))
    .map((line) => `- ${line}`)
    .join('\n');
}

export async function resolveWorkspace(name?: string): Promise<Resolution<ResolvedWorkspace>> {
  const workspaces = await listWorkspaces();

  if (name) {
    const matches = workspaces.filter((w) => w.name.toLowerCase() === name.toLowerCase());
    if (matches.length === 1) {
      return { status: 'resolved', value: { id: matches[0].id, name: matches[0].name } };
    }

    const allNames = workspaces.map((w) => w.name);
    const reason =
      matches.length === 0
        ? `No workspace named "${name}" was found.`
        : `Multiple workspaces named "${name}" were found.`;
    return {
      status: 'needs-selection',
      message: `${reason} Available workspaces:\n${formatCandidateList(allNames)}\n\nPlease call again with the exact workspace name.`,
    };
  }

  if (workspaces.length === 1) {
    return { status: 'resolved', value: { id: workspaces[0].id, name: workspaces[0].name } };
  }

  const ranked = await rankWorkspacesByRecency(workspaces);
  const top = ranked.slice(0, MAX_WORKSPACE_CANDIDATES);
  const recommended = top.length > 0 ? top[0].name : undefined;

  return {
    status: 'needs-selection',
    message: `No workspace was specified and multiple workspaces exist. Most recently used first:\n${formatCandidateList(
      top.map((w) => w.name),
      recommended
    )}\n\nPlease call again with the "workspace" parameter set to one of these names.`,
  };
}

async function rankWorkspacesByRecency(workspaces: Workspace[]): Promise<Workspace[]> {
  const user = await getCurrentUser();

  const withLatest = await Promise.all(
    workspaces.map(async (workspace) => {
      let latestStart: string | null = null;
      try {
        const entries = await listRecentEntries(workspace.id, user.id, RECENT_DAYS);
        for (const entry of entries) {
          const start = entry.timeInterval?.start;
          if (start && (!latestStart || start > latestStart)) {
            latestStart = start;
          }
        }
      } catch {
        // If a workspace's entries can't be fetched (e.g. no access), treat
        // it as having no recent activity rather than failing the whole
        // ranking.
        latestStart = null;
      }
      return { workspace, latestStart };
    })
  );

  withLatest.sort((a, b) => {
    if (a.latestStart && b.latestStart) {
      return a.latestStart > b.latestStart ? -1 : 1;
    }
    if (a.latestStart) return -1;
    if (b.latestStart) return 1;
    return 0;
  });

  return withLatest.map((entry) => entry.workspace);
}

export async function resolveProject(
  workspaceId: string,
  name?: string
): Promise<Resolution<ResolvedProject>> {
  const projects = await listProjects(workspaceId);

  if (name) {
    const matches = projects.filter((p) => p.name.toLowerCase() === name.toLowerCase());
    if (matches.length === 1) {
      return { status: 'resolved', value: { id: matches[0].id, name: matches[0].name } };
    }

    const partial = projects.filter((p) => p.name.toLowerCase().includes(name.toLowerCase()));
    const candidates = (partial.length > 0 ? partial : projects).slice(0, MAX_PROJECT_CANDIDATES);
    const reason =
      matches.length === 0
        ? `No project named "${name}" was found.`
        : `Multiple projects named "${name}" were found.`;

    return {
      status: 'needs-selection',
      message: `${reason} ${partial.length > 0 ? 'Similar projects' : 'Available projects'}:\n${formatCandidateList(
        candidates.map((p) => p.name)
      )}\n\nPlease call again with the exact project name.`,
    };
  }

  const recentNames = await recentProjectNames(workspaceId, projects);
  if (recentNames.length > 0) {
    const recommended = recentNames[0];
    return {
      status: 'needs-selection',
      message: `No project was specified. Most recently used projects in this workspace:\n${formatCandidateList(
        recentNames,
        recommended
      )}\n\nPlease call again with the "project" parameter set to one of these names.`,
    };
  }

  const fallback = projects.slice(0, MAX_PROJECT_CANDIDATES).map((p) => p.name);
  return {
    status: 'needs-selection',
    message: `No project was specified and no recent entries were found in this workspace. Available projects:\n${formatCandidateList(
      fallback
    )}\n\nPlease call again with the "project" parameter set to one of these names.`,
  };
}

export async function resolveTask(
  workspaceId: string,
  projectId: string,
  name: string
): Promise<Resolution<ResolvedTask>> {
  const tasks = await listTasks(workspaceId, projectId);

  const matches = tasks.filter((t) => t.name.toLowerCase() === name.toLowerCase());
  if (matches.length === 1) {
    return { status: 'resolved', value: { id: matches[0].id, name: matches[0].name } };
  }

  const partial = tasks.filter((t) => t.name.toLowerCase().includes(name.toLowerCase()));
  const candidates = (partial.length > 0 ? partial : tasks).slice(0, MAX_TASK_CANDIDATES);
  const reason =
    matches.length === 0
      ? `No task named "${name}" was found.`
      : `Multiple tasks named "${name}" were found.`;

  return {
    status: 'needs-selection',
    message: `${reason} ${partial.length > 0 ? 'Similar tasks' : 'Available tasks'}:\n${formatCandidateList(
      candidates.map((t) => t.name)
    )}\n\nPlease call again with the exact task name.`,
  };
}

async function recentProjectNames(workspaceId: string, projects: Project[]): Promise<string[]> {
  const user = await getCurrentUser();
  const entries = await listRecentEntries(workspaceId, user.id, RECENT_DAYS);

  const projectById = new Map(projects.map((p) => [p.id, p.name]));

  const byRecency = [...entries].sort((a, b) => {
    const aStart = a.timeInterval?.start ?? '';
    const bStart = b.timeInterval?.start ?? '';
    return aStart > bStart ? -1 : aStart < bStart ? 1 : 0;
  });

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  for (const entry of byRecency) {
    const projectId = entry.projectId;
    if (!projectId || seen.has(projectId) || !projectById.has(projectId)) {
      continue;
    }
    seen.add(projectId);
    orderedIds.push(projectId);
  }

  return orderedIds.slice(0, MAX_PROJECT_CANDIDATES).map((id) => projectById.get(id) as string);
}
