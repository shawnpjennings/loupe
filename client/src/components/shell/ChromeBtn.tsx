import type { ReactNode } from 'react';

/** Header / panel-bar text button (lo-8bbp: 'outline' gives Undo/Redo/Clear real button affordance). */
export function ChromeBtn({
  children,
  onClick,
  testId,
  title,
  disabled,
  variant = 'text',
}: {
  children: ReactNode;
  onClick: () => void;
  testId: string;
  title?: string;
  disabled?: boolean;
  /** 'text' = bare label (Reset, Save Images); 'outline' = bordered pill so the
   *  control reads as a button even when disabled (Undo/Redo/Clear, lo-8bbp). */
  variant?: 'text' | 'outline';
}) {
  const base =
    'text-xs font-body font-semibold uppercase tracking-wider transition-colors disabled:cursor-not-allowed';
  const byVariant =
    variant === 'outline'
      ? 'px-2.5 py-1 rounded-md border border-shell-border text-shell-fg hover:bg-shell-wash hover:border-shell-fg disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:border-shell-border'
      : 'px-2.5 py-1.5 text-shell-muted hover:text-shell-fg disabled:opacity-25 disabled:hover:text-shell-muted';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`${base} ${byVariant}`}
      data-testid={testId}
    >
      {children}
    </button>
  );
}
