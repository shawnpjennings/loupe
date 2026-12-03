import { useState, useCallback } from 'react';
import { runSetup } from '../../lib/api';
import type { SetupResult, SetupStepResult } from '../../lib/api';
import { FolderBrowser } from '../shared/FolderBrowser';

interface SetupWizardProps {
  onComplete: () => void;
  onCancel: () => void;
}

const STEP_LABELS: Record<string, string> = {
  check_beads_dir: 'Check .beads/ directory',
  check_dolt_init: 'Check Dolt database',
  init_dolt: 'Initialize Dolt',
  start_dolt_server: 'Start Dolt server',
  configure_bd_port: 'Configure port',
  init_bd: 'Initialize BEADS',
  complete: 'Setup complete',
};

function StepIcon({ step }: { step: SetupStepResult }) {
  if (step.skipped) {
    return (
      <span className="text-loupe-muted text-xs" title="Skipped (already done)">
        {'\u2014'}
      </span>
    );
  }
  if (step.success) {
    return <span className="text-status-progress text-xs">{'\u2713'}</span>;
  }
  return <span className="text-priority-critical text-xs">{'\u2717'}</span>;
}

export function SetupWizard({ onComplete, onCancel }: SetupWizardProps) {
  const [projectPath, setProjectPath] = useState('');
  const [prefix, setPrefix] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBrowser, setShowBrowser] = useState(false);

  const handleSetup = useCallback(async () => {
    if (!projectPath.trim()) return;
    setIsRunning(true);
    setError(null);
    setResult(null);

    try {
      const setupResult = await runSetup(projectPath.trim(), prefix.trim() || undefined);
      setResult(setupResult);
      if (setupResult.success) {
        // Auto-close after a brief delay so the user can see the result
        setTimeout(onComplete, 2000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setIsRunning(false);
    }
  }, [projectPath, prefix, onComplete]);

  return (
    <div className="p-4 border-b border-loupe-border bg-loupe-bg/80" data-testid="setup-wizard">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-display font-medium text-loupe-accent uppercase tracking-wider">
          Setup Workspace
        </h3>
        <button
          onClick={onCancel}
          className="text-[10px] font-mono text-loupe-muted hover:text-loupe-text transition-colors uppercase tracking-wider"
          data-testid="setup-cancel"
        >
          Cancel
        </button>
      </div>

      {/* Input form */}
      {!result && (
        <div className="space-y-2">
          <div>
            <label className="block text-[10px] font-body text-loupe-muted mb-1">
              Project path
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                value={projectPath}
                onChange={(e) => setProjectPath(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !isRunning && handleSetup()}
                placeholder="/home/user/projects/my-app"
                className="flex-1 px-2 py-1.5 text-xs font-mono bg-loupe-bg border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/40 outline-none focus:border-loupe-accent"
                disabled={isRunning}
                autoFocus
                data-testid="setup-path-input"
              />
              <button
                onClick={() => setShowBrowser((p) => !p)}
                disabled={isRunning}
                className="px-2 py-1.5 text-xs font-mono border border-loupe-border rounded text-loupe-muted hover:text-loupe-accent hover:border-loupe-accent transition-colors disabled:opacity-40"
                title="Browse folders"
                data-testid="setup-browse-btn"
              >
                {'\u{1F4C2}'}
              </button>
            </div>
            {showBrowser && !isRunning && (
              <div className="mt-2">
                <FolderBrowser
                  onSelect={(path) => {
                    setProjectPath(path);
                    setShowBrowser(false);
                  }}
                  onCancel={() => setShowBrowser(false)}
                  label="Select project folder"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-[10px] font-body text-loupe-muted mb-1">
              BEADS prefix{' '}
              <span className="text-loupe-muted/50">(optional — defaults to dir name)</span>
            </label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="my-app-"
              className="w-full px-2 py-1.5 text-xs font-mono bg-loupe-bg border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/40 outline-none focus:border-loupe-accent"
              disabled={isRunning}
              data-testid="setup-prefix-input"
            />
          </div>

          <button
            onClick={handleSetup}
            disabled={isRunning || !projectPath.trim()}
            className="w-full mt-1 px-3 py-1.5 text-xs font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 disabled:opacity-40 transition-opacity uppercase tracking-wider"
            data-testid="setup-run-btn"
          >
            {isRunning ? 'Setting up...' : 'Initialize BEADS Workspace'}
          </button>
        </div>
      )}

      {/* Progress / results */}
      {isRunning && !result && (
        <div className="mt-2">
          <div className="flex items-center gap-2 text-xs text-loupe-muted font-body">
            <span className="animate-pulse text-loupe-accent">{'\u25CF'}</span>
            Running setup wizard...
          </div>
        </div>
      )}

      {result && (
        <div className="mt-1 space-y-1">
          {result.steps.map((step, i) => (
            <div key={i} className="flex items-start gap-2 text-[11px] font-mono">
              <StepIcon step={step} />
              <div className="flex-1 min-w-0">
                <span className={step.success ? 'text-loupe-text' : 'text-priority-critical'}>
                  {STEP_LABELS[step.step] ?? step.step}
                </span>
                {step.message && !step.skipped && (
                  <p
                    className={`text-[10px] text-loupe-muted ${
                      step.success ? 'truncate' : 'whitespace-normal break-words select-text'
                    }`}
                    title={step.message}
                    data-testid={`setup-step-message-${step.step}`}
                  >
                    {step.message}
                  </p>
                )}
              </div>
            </div>
          ))}

          {/* Summary */}
          <div
            className={`mt-2 p-2 rounded text-xs font-body ${
              result.success
                ? 'bg-status-progress/20 border border-status-progress/30 text-status-progress'
                : 'bg-priority-critical/20 border border-priority-critical/30 text-priority-critical'
            }`}
            data-testid="setup-result"
          >
            {result.success ? (
              <>
                <span className="font-medium">
                  {result.port ? 'Workspace ready!' : result.message}
                </span>
                {result.port && (
                  <span className="text-loupe-muted ml-1">
                    Port {result.port} {'\u00B7'} Prefix: {result.prefix}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="font-medium">Setup failed: </span>
                {result.message}
              </>
            )}
          </div>

          {!result.success && (
            <button
              onClick={() => {
                setResult(null);
                setError(null);
              }}
              className="w-full mt-1 px-3 py-1.5 text-xs font-body border border-loupe-border text-loupe-text rounded hover:border-loupe-accent transition-colors uppercase tracking-wider"
              data-testid="setup-retry-btn"
            >
              Try Again
            </button>
          )}
        </div>
      )}

      {error && !result && (
        <p className="text-[10px] text-priority-critical font-body mt-2">{error}</p>
      )}
    </div>
  );
}
