export interface LoupeConfig {
  screenshotDir: string;
  defaultTemplate: string;
  defaultPriority: number;
}

export interface WorkspaceInfo {
  root: string;
  beadsDir: string;
  config: LoupeConfig;
}

export interface ImageSaveResult {
  path: string;
  markdownLink: string;
}

export interface IssueCreateRequest {
  title: string;
  /** Optional explicit issue ID; passed to `bd create --id`. Omit to auto-generate. */
  id?: string;
  description: string;
  type: string;
  priority: number;
  labels: string[];
  hasScreenshot?: boolean;
  acceptance_criteria?: string;
  notes?: string;
  design?: string;
  parent?: string;
  /** Bead IDs to link as 'related' dependencies after creation. */
  related?: string[];
}

export interface IssueCreateResult {
  id: string;
  title: string;
  url: string;
  success: boolean;
}

export const DEFAULT_CONFIG: LoupeConfig = {
  screenshotDir: 'docs/ticket_images',
  defaultTemplate: 'bug',
  defaultPriority: 2,
};
