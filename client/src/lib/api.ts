const API_BASE = import.meta.env.VITE_API_BASE || '';

interface ImageSaveResult {
  path: string;
  markdownLink: string;
}

interface IssueCreateResult {
  id: string;
  title: string;
  url?: string;
  success: boolean;
}

export interface RecentIssue {
  id: string;
  title: string;
  status: string;
  priority: string;
  type: string;
  labels: string[];
  /** Inferred parent epic ID when this bead has a dotted suffix; undefined otherwise. */
  parent_id?: string;
  /** Title of the parent epic, when known. Resolved client-side or by the server. */
  parent_title?: string;
  /** ISO timestamps — present on the recent/all list payloads; used for sorting. */
  created_at?: string;
  updated_at?: string;
}

export interface WorkspaceInfo {
  root: string;
  beadsDir: string;
  name: string;
  config: {
    screenshotDir: string;
    defaultTemplate: string;
    defaultPriority: number;
  };
}

export interface WorkspaceEntry {
  path: string;
  name: string;
  active: boolean;
  valid?: boolean;
  openCount?: number;
  lastActive?: string | null;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    const { error, message } = body as { error?: string; message?: string };
    // Prefer the detailed message field, fall back to the error summary
    throw new Error(message || error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function getWorkspace(): Promise<WorkspaceInfo> {
  return request<WorkspaceInfo>('/api/workspace');
}

export function saveImage(data: string, filename: string): Promise<ImageSaveResult> {
  return request<ImageSaveResult>('/api/images', {
    method: 'POST',
    body: JSON.stringify({ data, filename }),
  });
}

/** Delete a saved screenshot by filename (lo-8az5: a re-saved slot replaces its earlier file). */
export function deleteImage(filename: string): Promise<{ deleted: string }> {
  return request<{ deleted: string }>(`/api/images/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
  });
}

export function createIssue(issue: {
  title: string;
  description?: string;
  type?: string;
  priority?: number;
  labels?: string[];
  acceptance_criteria?: string;
  notes?: string;
  design?: string;
  parent?: string;
  related?: string[];
  hasScreenshot?: boolean;
}): Promise<IssueCreateResult> {
  return request<IssueCreateResult>('/api/issues', {
    method: 'POST',
    body: JSON.stringify(issue),
  });
}

export function deleteIssue(id: string): Promise<{ success: boolean }> {
  return request<{ success: boolean }>(`/api/issues/${id}`, {
    method: 'DELETE',
  });
}

/** The list endpoints return bd's native `issue_type`; the client model uses
 *  `type`. Bridge them so `type` is always a string for every consumer (column,
 *  TYPE sort, TYPE filter). Without this `i.type` is undefined everywhere, which
 *  blanks the TYPE column and made TYPE-sort throw on undefined.localeCompare
 *  (lo-g2y3). */
function normalizeIssueTypes(issues: (RecentIssue & { issue_type?: string })[]): RecentIssue[] {
  return issues.map((i) => ({ ...i, type: i.type || i.issue_type || '' }));
}

export async function listRecentIssues(limit: number = 10): Promise<{ issues: RecentIssue[] }> {
  const data = await request<{ issues: (RecentIssue & { issue_type?: string })[] }>(
    `/api/issues/recent?limit=${limit}`,
  );
  return { issues: normalizeIssueTypes(data.issues) };
}

export async function listAllIssues(): Promise<{ issues: RecentIssue[] }> {
  const data = await request<{ issues: (RecentIssue & { issue_type?: string })[] }>(
    '/api/issues/all',
  );
  return { issues: normalizeIssueTypes(data.issues) };
}

export function listWorkspaces(): Promise<{ workspaces: WorkspaceEntry[] }> {
  return request<{ workspaces: WorkspaceEntry[] }>('/api/workspace/list');
}

export type WorkspaceMetadataMap = Record<string, { openCount: number; lastActive: string | null }>;

export function fetchWorkspaceMetadata(): Promise<{ metadata: WorkspaceMetadataMap }> {
  return request<{ metadata: WorkspaceMetadataMap }>('/api/workspace/list/metadata');
}

/** One workspace's slice of the Mission Control view (lo-cnh). */
export interface MissionWorkspace {
  path: string;
  name: string;
  active: boolean;
  beads: RecentIssue[];
  /** Present when this workspace's fetch failed — render a per-column error state. */
  error?: string;
}

export function fetchMissionControl(): Promise<{ workspaces: MissionWorkspace[] }> {
  return request<{ workspaces: MissionWorkspace[] }>('/api/workspace/mission-control');
}

export function switchWorkspace(path: string): Promise<WorkspaceInfo> {
  return request<WorkspaceInfo>('/api/workspace/switch', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

export function scanWorkspace(path: string): Promise<WorkspaceInfo & { registered: boolean }> {
  return request<WorkspaceInfo & { registered: boolean }>('/api/workspace/scan', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

// --- Setup Wizard types ---

export interface SetupStepResult {
  step: string;
  success: boolean;
  message: string;
  skipped?: boolean;
}

export interface SetupResult {
  success: boolean;
  steps: SetupStepResult[];
  port: number | null;
  prefix: string;
  message: string;
}

export interface DoltStatus {
  initialized: boolean;
  running: boolean;
  port: number | null;
  pid: number | null;
  doltDir: string;
}

// --- Setup Wizard API ---

export function getDoltStatus(): Promise<DoltStatus> {
  return request<DoltStatus>('/api/workspace/dolt-status');
}

export function runSetup(projectPath: string, prefix?: string): Promise<SetupResult> {
  return request<SetupResult>('/api/workspace/setup', {
    method: 'POST',
    body: JSON.stringify({ path: projectPath, prefix }),
  });
}

// --- Filesystem Browse types ---

export interface DirectoryEntry {
  name: string;
  path: string;
  hasBeads: boolean;
}

export interface BrowseResult {
  path: string;
  parent: string | null;
  entries: DirectoryEntry[];
}

// --- Filesystem Browse API ---

export function browseFolders(path?: string): Promise<BrowseResult> {
  const params = path ? `?path=${encodeURIComponent(path)}` : '';
  return request<BrowseResult>(`/api/filesystem/browse${params}`);
}

export function autoDiscoverWorkspaces(): Promise<{ discovered: string[] }> {
  return request<{ discovered: string[] }>('/api/workspace/auto-discover');
}

export interface BulkScanResult {
  discovered: string[];
  skipped: string[];
  total: number;
}

export function bulkScanWorkspaces(rootPath: string): Promise<BulkScanResult> {
  return request<BulkScanResult>('/api/workspace/bulk-scan', {
    method: 'POST',
    body: JSON.stringify({ rootPath }),
  });
}

export function detectWorkspace(path: string): Promise<WorkspaceInfo | null> {
  const encoded = encodeURIComponent(path);
  return fetch(`${API_BASE}/api/workspace/detect?path=${encoded}`, {
    headers: { 'Content-Type': 'application/json' },
  }).then((res) => {
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json() as Promise<WorkspaceInfo>;
  });
}

export interface BeadSummary {
  id: string;
  title: string;
  status: string;
  priority: number;
  issue_type: string;
}

export interface BeadDependency {
  id: string;
  title: string;
  status: string;
  priority: number;
  issue_type: string;
  dependency_type: string;
}

export interface BeadDetail {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  issue_type: string;
  owner: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  labels: string[];
  acceptance_criteria?: string;
  notes?: string;
  design?: string;
  dependencies?: BeadDependency[];
  /** Parent epic when this bead has one. */
  parent?: BeadSummary;
  /** Direct children of this bead, sorted by dotted suffix. */
  children?: BeadSummary[];
}

export function getBead(id: string): Promise<BeadDetail> {
  return request<BeadDetail>(`/api/issues/${id}`);
}

export function updateBead(
  id: string,
  fields: Partial<{
    title: string;
    description: string;
    priority: number;
    status: string;
    labels: string[];
    type: string;
    acceptance_criteria: string;
    /** Replaces the bead's notes. */
    notes: string;
    /** Adds to the bead's notes — use for close notes (lo-uoxg). */
    append_notes: string;
    design: string;
    parent: string;
    related: string[];
    /** Related links to remove (lo-belz). */
    related_remove: string[];
  }>,
): Promise<{ id: string; success: boolean }> {
  return request<{ id: string; success: boolean }>(`/api/issues/${id}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export interface ExportResult {
  filename: string;
  exportPath: string;
  previewUrl: string;
}

export function exportBead(id: string): Promise<ExportResult> {
  return request<ExportResult>(`/api/issues/${id}/export`, { method: 'POST' });
}

export interface MoveBeadResult {
  success: boolean;
  source_id: string;
  new_id: string;
  target_rig: string;
  target_path: string;
}

export function moveBead(id: string, targetWorkspacePath: string): Promise<MoveBeadResult> {
  return request<MoveBeadResult>(`/api/issues/${id}/move`, {
    method: 'POST',
    body: JSON.stringify({ to_path: targetWorkspacePath }),
  });
}

export function updateWorkspace(
  path: string,
  displayName: string,
): Promise<{ success: boolean; name: string }> {
  return request<{ success: boolean; name: string }>('/api/workspace/update', {
    method: 'PUT',
    body: JSON.stringify({ path, displayName }),
  });
}

export function removeWorkspace(path: string): Promise<{ success: boolean }> {
  return request<{ success: boolean }>('/api/workspace/remove', {
    method: 'DELETE',
    body: JSON.stringify({ path }),
  });
}
