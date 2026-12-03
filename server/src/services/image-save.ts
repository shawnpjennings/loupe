import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, basename, extname, dirname } from 'node:path';
import type { ImageSaveResult } from '../types.js';

/**
 * Sanitize a filename: replace spaces and special chars with hyphens,
 * collapse multiple hyphens, lowercase.
 */
export function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * If the target file already exists, auto-increment the filename.
 * e.g. "bug.png" → "bug-1.png" → "bug-2.png"
 */
export function resolveUniqueFilename(dir: string, filename: string): string {
  const ext = extname(filename);
  const base = basename(filename, ext);
  let candidate = filename;
  let counter = 1;

  while (existsSync(join(dir, candidate))) {
    candidate = `${base}-${counter}${ext}`;
    counter++;
  }

  return candidate;
}

/**
 * Save a base64-encoded image to the workspace screenshot directory.
 */
export function saveImage(
  workspaceRoot: string,
  screenshotDir: string,
  data: string,
  filename: string,
): ImageSaveResult {
  const sanitized = sanitizeFilename(filename);
  if (!sanitized) {
    throw new Error('Invalid filename after sanitization');
  }

  const fullDir = join(workspaceRoot, screenshotDir);

  // Ensure the directory exists
  if (!existsSync(fullDir)) {
    mkdirSync(fullDir, { recursive: true });
  }

  const uniqueName = resolveUniqueFilename(fullDir, sanitized);
  const absolutePath = join(fullDir, uniqueName);
  const relativePath = join(screenshotDir, uniqueName);

  // Strip data URI prefix if present
  const base64Data = data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(base64Data, 'base64');

  // Ensure parent dir exists (in case screenshotDir has nested paths)
  const parentDir = dirname(absolutePath);
  if (!existsSync(parentDir)) {
    mkdirSync(parentDir, { recursive: true });
  }

  writeFileSync(absolutePath, buffer);

  return {
    path: relativePath,
    markdownLink: `![${uniqueName}](${relativePath})`,
  };
}
