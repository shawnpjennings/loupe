import { describe, it, expect } from 'vitest';
import { generateExportHtml, extractAllImageUrls } from '../src/services/export.js';
import type { ExportBead, ExportImage } from '../src/services/export.js';

const mockBead: ExportBead = {
  id: 'lo-test1',
  title: 'Test Bug Report',
  description:
    '## Steps\n1. Open app\n2. Click button\n\n## Acceptance Criteria\n- [ ] Bug no longer reproduces\n- [x] Tests pass\n- [ ] PR merged',
  status: 'open',
  priority: 1,
  issue_type: 'bug',
  labels: ['ui', 'critical'],
  created_at: '2026-01-15T10:30:00Z',
  updated_at: '2026-01-15T12:00:00Z',
};

const mockImage: ExportImage = {
  filename: 'bug-001.png',
  base64:
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  mimeType: 'image/png',
};

describe('generateExportHtml', () => {
  it('returns a string beginning with <!DOCTYPE html>', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toMatch(/^<!DOCTYPE html>/);
  });

  it('contains bead title in an <h1> tag', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toContain('<h1>Test Bug Report</h1>');
  });

  it('contains bead ID in the output', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toContain('lo-test1');
  });

  it('contains inline base64 image when images are provided', () => {
    const html = generateExportHtml(mockBead, [mockImage]);
    expect(html).toContain('<img src="data:image/png;base64,');
  });

  it('converts - [ ] to unchecked checkbox', () => {
    const html = generateExportHtml(mockBead, []);
    // marked renders GFM checkboxes with disabled attribute
    expect(html).toMatch(/<input.*type="checkbox"/);
  });

  it('converts - [x] to checked checkbox', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toMatch(/<input checked.*type="checkbox"/);
  });

  it('does not contain any https:// URLs', () => {
    const html = generateExportHtml(mockBead, [mockImage]);
    expect(html).not.toMatch(/https:\/\//);
  });

  it('does not contain legacy amber accent color', () => {
    const html = generateExportHtml(mockBead, [mockImage]);
    expect(html).not.toContain('#c8a44a');
  });

  it('uses chalkboard dark theme background', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toContain('background: #000000');
  });

  it('uses Loupe design-system fonts (Sora + IBM Plex Mono)', () => {
    const html = generateExportHtml(mockBead, []);
    expect(html).toContain("font-family: 'Sora', system-ui, sans-serif");
    expect(html).toContain("'IBM Plex Mono'");
    expect(html).not.toContain('Segoe UI');
    expect(html).not.toContain('IBM Plex Sans');
  });
});

describe('extractAllImageUrls', () => {
  it('extracts all image paths from description', () => {
    const desc = '![A](docs/img1.png)\nSome text\n![B](docs/img2.png)';
    const urls = extractAllImageUrls(desc);
    expect(urls).toEqual(['docs/img1.png', 'docs/img2.png']);
  });

  it('returns empty array for text without images', () => {
    expect(extractAllImageUrls('No images here')).toEqual([]);
  });

  it('returns empty array for empty string', () => {
    expect(extractAllImageUrls('')).toEqual([]);
  });
});
