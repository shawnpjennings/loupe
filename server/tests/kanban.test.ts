import { describe, it, expect } from 'vitest';
import { extractThumbnailUrl } from '../src/services/thumbnail.js';

describe('extractThumbnailUrl', () => {
  it('extracts path from standard markdown image', () => {
    expect(extractThumbnailUrl('![Screenshot](docs/ticket_images/bug-001.png)'))
      .toBe('docs/ticket_images/bug-001.png');
  });

  it('returns null for text without images', () => {
    expect(extractThumbnailUrl('No images here')).toBeNull();
  });

  it('returns only the first image when multiple present', () => {
    expect(extractThumbnailUrl('![A](first.png)\n![B](second.png)'))
      .toBe('first.png');
  });

  it('returns null for malformed links', () => {
    expect(extractThumbnailUrl('![Bad link](broken')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(extractThumbnailUrl('')).toBeNull();
  });
});
