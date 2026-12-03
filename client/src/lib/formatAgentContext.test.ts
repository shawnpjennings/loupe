import { describe, it, expect } from 'vitest';
import { formatAgentContext, extractScreenshotPaths } from './formatAgentContext';

const mockBead = {
  id: 'lo-test1',
  title: 'Login button broken',
  description: '## Steps\n1. Open app\n\n![screenshot](docs/ticket_images/bug-001.png)',
  status: 'open',
  priority: 1,
  issue_type: 'bug',
  labels: ['has-screenshot', 'agent-ready'],
  acceptance_criteria: '- [ ] Button responds to click',
};

describe('extractScreenshotPaths', () => {
  it('extracts image paths from markdown', () => {
    expect(extractScreenshotPaths(mockBead.description)).toEqual([
      'docs/ticket_images/bug-001.png',
    ]);
  });

  it('returns empty array when no images', () => {
    expect(extractScreenshotPaths('No images')).toEqual([]);
  });
});

describe('formatAgentContext', () => {
  it('includes bead id and title', () => {
    const text = formatAgentContext({ bead: mockBead });
    expect(text).toContain('lo-test1');
    expect(text).toContain('Login button broken');
  });

  it('includes screenshot paths and workspace when provided', () => {
    const text = formatAgentContext({
      bead: mockBead,
      workspacePath: '/home/user/projects/loupe',
    });
    expect(text).toContain('docs/ticket_images/bug-001.png');
    expect(text).toContain('/home/user/projects/loupe/docs/ticket_images/bug-001.png');
  });

  it('includes acceptance criteria when present', () => {
    const text = formatAgentContext({ bead: mockBead });
    expect(text).toContain('Button responds to click');
  });

  it('includes agent workflow instructions', () => {
    const text = formatAgentContext({ bead: mockBead });
    expect(text).toContain('bd show lo-test1');
    expect(text).toContain('bd close lo-test1 --reason');
    // stock bd has no `close --notes`, and the user's project has its own test layout (lo-tk6y)
    expect(text).not.toContain('--notes');
    expect(text).not.toContain('e2e/specs/');
  });
});
