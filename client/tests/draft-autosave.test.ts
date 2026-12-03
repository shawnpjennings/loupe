import { describe, it, expect, beforeEach } from 'vitest';

const STORAGE_PREFIX = 'loupe-draft-';

interface DraftFormState {
  title: string;
  priority: number;
  issueType: string;
  description: string;
  ac: string;
  labels: string[];
  relatedBeads: string[];
  annotationJson: string | null;
  savedAt: string;
}

function saveDraft(workspaceRoot: string, draft: DraftFormState): void {
  localStorage.setItem(`${STORAGE_PREFIX}${workspaceRoot}`, JSON.stringify(draft));
}

function loadDraft(workspaceRoot: string): DraftFormState | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${workspaceRoot}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.title !== 'string' || typeof obj.savedAt !== 'string') return null;
    return parsed as DraftFormState;
  } catch {
    return null;
  }
}

describe('Draft Autosave — Serialization/Deserialization', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips a draft through localStorage', () => {
    const draft: DraftFormState = {
      title: 'Login button not clickable',
      priority: 1,
      issueType: 'bug',
      description: 'When I click login, nothing happens.',
      ac: '- [ ] Login button is clickable\n- [ ] No console errors',
      labels: ['ui', 'auth'],
      relatedBeads: ['lo-abc'],
      annotationJson: '{"attrs":{},"className":"Stage","children":[]}',
      savedAt: new Date().toISOString(),
    };

    saveDraft('/home/user/project', draft);
    const loaded = loadDraft('/home/user/project');

    expect(loaded).not.toBeNull();
    expect(loaded!.title).toBe(draft.title);
    expect(loaded!.priority).toBe(draft.priority);
    expect(loaded!.issueType).toBe(draft.issueType);
    expect(loaded!.description).toBe(draft.description);
    expect(loaded!.ac).toBe(draft.ac);
    expect(loaded!.labels).toEqual(draft.labels);
    expect(loaded!.relatedBeads).toEqual(draft.relatedBeads);
    expect(loaded!.annotationJson).toBe(draft.annotationJson);
    expect(loaded!.savedAt).toBe(draft.savedAt);
  });

  it('returns null for a different workspace root', () => {
    const draft: DraftFormState = {
      title: 'Test',
      priority: 2,
      issueType: 'task',
      description: '',
      ac: '',
      labels: [],
      relatedBeads: [],
      annotationJson: null,
      savedAt: new Date().toISOString(),
    };

    saveDraft('/home/user/project-a', draft);
    const loaded = loadDraft('/home/user/project-b');
    expect(loaded).toBeNull();
  });

  it('returns null when localStorage is empty', () => {
    const loaded = loadDraft('/home/user/project');
    expect(loaded).toBeNull();
  });

  it('returns null for corrupt data in localStorage', () => {
    localStorage.setItem(`${STORAGE_PREFIX}/home/user/project`, 'not-valid-json{{{');
    const loaded = loadDraft('/home/user/project');
    expect(loaded).toBeNull();
  });

  it('returns null for data missing required fields', () => {
    localStorage.setItem(
      `${STORAGE_PREFIX}/home/user/project`,
      JSON.stringify({ priority: 1 }), // missing title and savedAt
    );
    const loaded = loadDraft('/home/user/project');
    expect(loaded).toBeNull();
  });

  it('preserves annotation JSON with complex Konva structure', () => {
    const konvaJson = JSON.stringify({
      attrs: { width: 800, height: 600 },
      className: 'Stage',
      children: [
        {
          attrs: {},
          className: 'Layer',
          children: [
            {
              attrs: { x: 50, y: 50, width: 200, height: 100, stroke: '#ef4444', strokeWidth: 2 },
              className: 'Rect',
            },
            {
              attrs: { points: [100, 100, 300, 200], stroke: '#22c55e', strokeWidth: 2 },
              className: 'Arrow',
            },
          ],
        },
      ],
    });

    const draft: DraftFormState = {
      title: 'Annotation test',
      priority: 2,
      issueType: 'bug',
      description: '',
      ac: '',
      labels: [],
      relatedBeads: [],
      annotationJson: konvaJson,
      savedAt: new Date().toISOString(),
    };

    saveDraft('/home/user/project', draft);
    const loaded = loadDraft('/home/user/project');

    expect(loaded).not.toBeNull();
    const parsedAnnotation = JSON.parse(loaded!.annotationJson!);
    expect(parsedAnnotation.className).toBe('Stage');
    expect(parsedAnnotation.children).toHaveLength(1);
    expect(parsedAnnotation.children[0].children).toHaveLength(2);
    expect(parsedAnnotation.children[0].children[0].className).toBe('Rect');
    expect(parsedAnnotation.children[0].children[1].className).toBe('Arrow');
  });
});
