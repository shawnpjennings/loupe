import { marked } from 'marked';

export interface ExportImage {
  filename: string;
  base64: string;
  mimeType: 'image/png' | 'image/jpeg';
}

export interface ExportBead {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  issue_type: string;
  labels: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Extract all markdown image link paths from a description.
 */
export function extractAllImageUrls(description: string): string[] {
  if (!description) return [];
  const matches = [...description.matchAll(/!\[.*?\]\(["']?([^)"'\s]+)["']?\)/g)];
  return matches.map((m) => m[1]);
}

/**
 * Strip markdown image links from text (images shown separately in export).
 */
function stripImageLinks(text: string): string {
  return text.replace(/!\[.*?\]\(["']?[^)"'\s]+["']?\)\n*/g, '');
}

/**
 * Make marked's GFM checkboxes interactive (remove disabled attribute)
 * and add styling classes.
 */
function renderCheckboxes(html: string): string {
  return html.replace(/disabled=""/g, '');
}

/** Chalkboard minimal theme — self-contained, no external URLs */
const EXPORT_CSS = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Sora', system-ui, sans-serif;
    background: #000000; color: #ffffff; line-height: 1.6;
    max-width: 800px; margin: 0 auto; padding: 24px;
    -webkit-font-smoothing: antialiased;
    letter-spacing: -0.011em;
  }
  .header { margin-bottom: 24px; border-bottom: 1px solid #666666; padding-bottom: 16px; }
  .bead-id {
    font-family: ui-monospace, 'IBM Plex Mono', monospace; font-size: 11px; color: #b0b0b0;
    padding: 2px 8px; border: 1px solid #666666; border-radius: 6px; display: inline-block;
  }
  h1 { font-size: 22px; font-weight: 600; color: #ffffff; margin: 10px 0 12px; letter-spacing: -0.02em; }
  .meta { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
  .meta-pill {
    font-size: 10px; font-family: 'IBM Plex Mono', ui-monospace, monospace; font-weight: 500;
    padding: 3px 10px; border-radius: 9999px; border: 1px solid #666666;
    color: #b0b0b0; text-transform: uppercase; letter-spacing: 0.08em;
  }
  .meta-pill.priority { background: #ffffff; color: #000000; border-color: #ffffff; }
  .meta-pill.label { background: rgba(255,255,255,0.06); }
  .images { margin: 24px 0; }
  .images img {
    max-width: 100%; border-radius: 10px; border: 1px solid #666666;
    margin-bottom: 12px; display: block;
  }
  .description { margin: 24px 0; }
  .description h2, .description h3 {
    color: #ffffff; font-size: 14px; font-weight: 600;
    margin: 20px 0 8px; letter-spacing: 0.06em; text-transform: uppercase;
  }
  .description p { margin: 8px 0; color: #b0b0b0; }
  .description ul, .description ol { padding-left: 20px; margin: 8px 0; color: #b0b0b0; }
  .description li { margin: 4px 0; }
  .description code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace; background: rgba(255,255,255,0.06);
    padding: 1px 5px; border-radius: 4px; font-size: 13px; color: #ffffff;
  }
  .description pre {
    background: rgba(255,255,255,0.06); padding: 12px; border-radius: 8px;
    overflow-x: auto; margin: 12px 0; border: 1px solid #666666;
  }
  .description pre code { background: none; padding: 0; }
  .description blockquote {
    border-left: 2px solid #666666; padding-left: 12px; color: #707070; margin: 12px 0;
  }
  .ac-item { list-style: none; display: flex; align-items: baseline; gap: 6px; }
  .ac-item input[type="checkbox"] { accent-color: #ffffff; margin-top: 2px; }
  .ac-item label { cursor: pointer; }
  .footer {
    margin-top: 32px; padding-top: 12px; border-top: 1px solid #666666;
    font-size: 10px; color: #707070; text-align: center;
    letter-spacing: 0.14em; text-transform: uppercase;
  }
  @media print {
    body { background: white; color: #0a0a0a; }
    .bead-id, .meta-pill { border-color: #ccc; color: #333; }
    .meta-pill.priority { background: #0a0a0a; color: white; }
    h1, .description h2, .description h3 { color: #0a0a0a; }
    .description p, .description li { color: #333; }
    .footer { display: none; }
    .header { page-break-after: avoid; }
    .images { page-break-inside: avoid; }
  }
`;

/**
 * Generate a complete, self-contained HTML export for a bead.
 * No external URLs — all CSS inline, images as data URIs.
 */
export function generateExportHtml(bead: ExportBead, images: ExportImage[]): string {
  const descriptionWithoutImages = stripImageLinks(bead.description || '');
  const rawHtml = marked.parse(descriptionWithoutImages) as string;
  const bodyHtml = renderCheckboxes(rawHtml);
  const exportDate = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const priorityLabels: Record<number, string> = {
    0: 'P0',
    1: 'P1',
    2: 'P2',
    3: 'P3',
    4: 'P4',
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(bead.title)} — ${bead.id}</title>
<style>${EXPORT_CSS}</style>
</head>
<body>
<div class="header">
  <span class="bead-id">${escapeHtml(bead.id)}</span>
  <h1>${escapeHtml(bead.title)}</h1>
  <div class="meta">
    <span class="meta-pill priority">${priorityLabels[bead.priority] ?? `P${bead.priority}`}</span>
    <span class="meta-pill">${escapeHtml(bead.issue_type)}</span>
    <span class="meta-pill">${escapeHtml(bead.status.replace('_', ' '))}</span>
    ${(bead.labels ?? []).map((l) => `<span class="meta-pill label">${escapeHtml(l)}</span>`).join('')}
  </div>
</div>
${images.length > 0 ? `<div class="images">${images.map((img) => `<img src="data:${img.mimeType};base64,${img.base64}" alt="${escapeHtml(img.filename)}">`).join('\n')}</div>` : ''}
<div class="description">${bodyHtml}</div>
<div class="footer">Loupe · ${exportDate}</div>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
