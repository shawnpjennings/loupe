import { formLabelClass, formInputClass, formTextareaClass } from '../../lib/formStyles';
import type { AcState, AcFixedKey } from '../../lib/acBuilder';

interface AcceptanceCriteriaBuilderProps {
  value: AcState;
  onChange: (next: AcState) => void;
}

const FIXED: {
  key: AcFixedKey;
  label: string;
  placeholder: string;
  testid: string;
  title: string;
}[] = [
  {
    key: 'code',
    label: 'Code',
    placeholder: 'agent must test using code',
    testid: 'code',
    title: 'Verified via code/tests',
  },
  {
    key: 'browser',
    label: 'Browser',
    placeholder: 'agent must test using browser',
    testid: 'browser',
    title: 'Verified in a real browser',
  },
  {
    key: 'userReq',
    label: 'User Req',
    placeholder: 'what the user must approve before this is done',
    testid: 'userreq',
    title: 'User approval required — a human must sign off',
  },
];

/**
 * Structured acceptance-criteria builder (lo-9skm). Four toggles — CODE, BROWSER,
 * USER REQ, CUSTOM — each revealing an input when on. Composes the real
 * `acceptance_criteria` field via serializeAc; toggling off keeps the text so a
 * re-toggle restores it.
 */
export function AcceptanceCriteriaBuilder({ value, onChange }: AcceptanceCriteriaBuilderProps) {
  const toggle = (key: keyof AcState) =>
    onChange({ ...value, [key]: { ...value[key], enabled: !value[key].enabled } });

  const setText = (key: keyof AcState, text: string) =>
    onChange({ ...value, [key]: { ...value[key], text } });

  const chip = (key: keyof AcState, label: string, testid: string, title?: string) => {
    const active = value[key].enabled;
    return (
      <button
        type="button"
        key={key}
        onClick={() => toggle(key)}
        aria-pressed={active}
        title={title}
        className={`px-2.5 py-1 rounded text-xs font-body uppercase tracking-wider border transition-colors ${
          active
            ? 'border-loupe-accent bg-loupe-accent text-shell-inv'
            : 'border-shell-border bg-loupe-bg text-shell-fg hover:border-loupe-accent/50'
        }`}
        data-testid={`ac-toggle-${testid}`}
      >
        {label}
      </button>
    );
  };

  return (
    <div data-testid="ac-builder">
      <label className={formLabelClass}>Acceptance Criteria</label>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {FIXED.map((f) => chip(f.key, f.label, f.testid, f.title))}
        {chip('custom', 'Custom', 'custom', 'Free-form criteria, one per line')}
      </div>

      <div className="flex flex-col gap-2">
        {FIXED.filter((f) => value[f.key].enabled).map((f) => (
          <div key={f.key} className="flex flex-col gap-1" data-testid={`ac-row-${f.testid}`}>
            <span className="font-mono text-[9px] text-loupe-accent uppercase tracking-widest">
              {f.key === 'userReq' ? 'USER REQ' : f.label.toUpperCase() + ' PASS'}
            </span>
            <input
              type="text"
              value={value[f.key].text}
              onChange={(e) => setText(f.key, e.target.value)}
              placeholder={f.placeholder}
              className={formInputClass}
              data-testid={`ac-input-${f.testid}`}
            />
          </div>
        ))}

        {value.custom.enabled && (
          // Its own heading and room for a few lines (lo-9p8k: a bare 3-line box).
          <label className="flex flex-col gap-1" data-testid="ac-custom-field">
            <span className="text-[10px] font-body uppercase tracking-wider text-shell-muted">
              Custom criteria — one per line
            </span>
            <textarea
              value={value.custom.text}
              onChange={(e) => setText('custom', e.target.value)}
              placeholder="One criterion per line…"
              rows={5}
              className={formTextareaClass}
              data-testid="ac-input-custom"
            />
          </label>
        )}
      </div>
    </div>
  );
}
