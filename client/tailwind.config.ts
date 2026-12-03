import type { Config } from 'tailwindcss';

/**
 * Design tokens are hex CSS vars, which Tailwind can't split into channels —
 * so `bg-<token>/NN` used to emit NO rule at all (lo-hvep). color-mix() lets
 * the alpha modifier work on any var without touching the tokens; with no
 * modifier <alpha-value> is 1, which mixes back to the exact token color.
 */
const token = (name: string): string =>
  `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`;

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Legacy loupe-* names map to chalkboard shell tokens (Phase 2)
        loupe: {
          bg: token('--shell-bg'),
          accent: token('--loupe-accent'),
          slate: token('--shell-border-soft'),
          text: token('--shell-fg'),
          muted: token('--shell-muted'),
          surface: token('--shell-bg'),
          border: token('--shell-border-soft'),
        },
        shell: {
          bg: token('--shell-bg'),
          void: token('--shell-void'),
          border: token('--shell-border'),
          'border-soft': token('--shell-border-soft'),
          fg: token('--shell-fg'),
          muted: token('--shell-muted'),
          faint: token('--shell-faint'),
          inv: token('--shell-inv'),
          wash: token('--shell-wash'),
        },
        priority: {
          critical: token('--priority-critical'),
          high: token('--priority-high'),
          medium: token('--priority-medium'),
          low: token('--priority-low'),
        },
        status: {
          progress: token('--status-in-progress'),
          blocked: token('--status-blocked'),
        },
      },
      fontFamily: {
        sans: ['Sora', 'system-ui', 'sans-serif'],
        display: ['Sora', 'system-ui', 'sans-serif'],
        body: ['Sora', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
