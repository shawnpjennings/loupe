import { useState, useEffect, useCallback, useRef } from 'react';

// --- Types ---

export interface ToastData {
  id: string;
  variant: 'success' | 'error';
  beadId?: string;
  title: string;
  message?: string;
  onClick?: () => void;
  autoDismissMs?: number;
  /** Secondary button (e.g. Undo) — clicking it does not trigger onClick. */
  action?: { label: string; onClick: () => void; testId?: string };
  /** Overrides the default `toast-<variant>` test id. */
  testId?: string;
}

interface ToastItemProps {
  toast: ToastData;
  onDismiss: (id: string) => void;
}

// --- Toast item ---

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Animate in on mount
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Auto-dismiss
  useEffect(() => {
    const ms = toast.autoDismissMs ?? 4000;
    if (ms <= 0) return;
    timerRef.current = setTimeout(() => {
      setVisible(false);
      // Wait for exit animation before removing
      setTimeout(() => onDismiss(toast.id), 300);
    }, ms);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast.id, toast.autoDismissMs, onDismiss]);

  const handleClick = () => {
    if (toast.onClick) {
      toast.onClick();
      setVisible(false);
      setTimeout(() => onDismiss(toast.id), 300);
    }
  };

  const isSuccess = toast.variant === 'success';

  return (
    <div
      role="status"
      data-testid={toast.testId ?? `toast-${toast.variant}`}
      onClick={handleClick}
      className={`
        flex items-start gap-3 px-4 py-3 rounded-lg shadow-lg border
        transition-all duration-300 ease-out
        ${toast.onClick ? 'cursor-pointer' : ''}
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}
        ${
          isSuccess
            ? 'bg-loupe-surface border-loupe-accent/60'
            : 'bg-loupe-surface border-priority-critical/60'
        }
      `}
      style={{ minWidth: 280, maxWidth: 380 }}
    >
      {/* Icon */}
      <span
        className={`shrink-0 text-base mt-0.5 ${isSuccess ? 'text-loupe-accent' : 'text-priority-critical'}`}
      >
        {isSuccess ? '\u2713' : '\u26A0'}
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {toast.beadId && (
          <span className="font-mono text-xs text-loupe-accent" data-testid="toast-bead-id">
            {toast.beadId}
          </span>
        )}
        <p className="text-sm font-body text-loupe-text truncate" data-testid="toast-title">
          {toast.title}
        </p>
        {toast.message && (
          <p className="text-xs font-body text-loupe-muted mt-0.5">{toast.message}</p>
        )}
      </div>

      {toast.action && (
        <button
          type="button"
          onClick={(e) => {
            // Don't also fire the toast's own onClick (open bead).
            e.stopPropagation();
            toast.action?.onClick();
            setVisible(false);
            setTimeout(() => onDismiss(toast.id), 300);
          }}
          className="shrink-0 self-center text-xs font-body text-priority-critical hover:underline uppercase tracking-wider"
          data-testid={toast.action.testId}
        >
          {toast.action.label}
        </button>
      )}

      {/* Status badge */}
      <span
        className={`shrink-0 text-[10px] font-body font-medium uppercase tracking-wider px-1.5 py-0.5 rounded ${
          isSuccess
            ? 'text-loupe-accent bg-loupe-accent/10'
            : 'text-priority-critical bg-priority-critical/10'
        }`}
      >
        {isSuccess ? 'Created' : 'Error'}
      </span>
    </div>
  );
}

// --- Toast container ---

interface ToastContainerProps {
  toasts: ToastData[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-[1100] flex flex-col gap-2 pointer-events-none"
      data-testid="toast-container"
    >
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto">
          <ToastItem toast={t} onDismiss={onDismiss} />
        </div>
      ))}
    </div>
  );
}

// --- useToast hook ---

let toastCounter = 0;

export function useToast() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((toast: Omit<ToastData, 'id'>) => {
    const id = `toast-${++toastCounter}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    return id;
  }, []);

  const success = useCallback(
    (opts: {
      beadId: string;
      title: string;
      onClick?: () => void;
      action?: ToastData['action'];
      testId?: string;
    }) => {
      return addToast({
        variant: 'success',
        beadId: opts.beadId,
        title: opts.title.length > 50 ? opts.title.slice(0, 47) + '...' : opts.title,
        message: 'Click to open',
        onClick: opts.onClick,
        action: opts.action,
        testId: opts.testId,
        // An actionable toast (Undo) keeps the old 10s undo window.
        autoDismissMs: opts.action ? 10000 : 4000,
      });
    },
    [addToast],
  );

  const error = useCallback(
    (message: string) => {
      return addToast({
        variant: 'error',
        title: 'Bead creation failed',
        message,
        autoDismissMs: 6000,
      });
    },
    [addToast],
  );

  return { toasts, dismiss, success, error, addToast };
}
