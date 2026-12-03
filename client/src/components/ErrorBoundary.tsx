import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Top-level error boundary. Without one, any uncaught render throw unmounts the
 * entire React tree and the user gets a black screen with no recovery (lo-lzyv).
 * This catches it and renders a recoverable fallback in Loupe's Neutral Carbon
 * aesthetic, with reload + try-again actions.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface to the console so it shows up in logs / Playwright console capture.
    console.error('[Loupe] Uncaught render error:', error, info.componentStack);
  }

  private handleRetry = () => this.setState({ error: null });
  private handleReload = () => window.location.reload();

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        className="min-h-screen flex items-center justify-center bg-loupe-bg p-6"
        data-testid="error-boundary"
      >
        <div className="max-w-lg w-full bg-loupe-panel border border-loupe-border rounded-lg p-6 shadow-xl">
          <h1 className="text-lg font-body font-bold text-loupe-accent uppercase tracking-wider">
            Something broke
          </h1>
          <p className="mt-2 text-sm font-body text-loupe-text">
            Loupe hit an unexpected error and stopped rendering this screen. Your data is safe —
            reload to recover.
          </p>
          <pre
            className="mt-4 max-h-40 overflow-auto rounded bg-loupe-bg border border-loupe-border p-3 text-xs font-mono text-loupe-muted whitespace-pre-wrap"
            data-testid="error-boundary-message"
          >
            {error.message || String(error)}
          </pre>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-1.5 text-xs font-body uppercase tracking-wider bg-loupe-accent text-loupe-bg rounded hover:opacity-90"
              data-testid="error-boundary-reload"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-1.5 text-xs font-body uppercase tracking-wider text-loupe-text border border-loupe-border rounded hover:border-loupe-accent hover:text-loupe-accent"
              data-testid="error-boundary-retry"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}

/**
 * Dev-only test seam: throws during render when the URL carries `?__boom=1`, so
 * an e2e test can prove the ErrorBoundary catches a real render throw. Gated on
 * import.meta.env.DEV so it can never trip in a production build.
 */
export function DevBoom() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('__boom')) {
    throw new Error('Forced render error (DevBoom test seam)');
  }
  return null;
}

export default ErrorBoundary;
