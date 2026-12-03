/** Shared form field styles — higher contrast labels, borders, and input text. */

export const formLabelClass =
  'text-[10px] font-body font-medium text-shell-fg uppercase tracking-wider mb-1 block';

export const formInputClass =
  'w-full px-2 py-1.5 text-sm font-body bg-loupe-bg border border-shell-border rounded text-shell-fg placeholder:text-shell-faint outline-none focus:border-loupe-accent';

export const formTextareaClass =
  'w-full px-2 py-1 text-xs font-body bg-loupe-bg border border-shell-border rounded text-shell-fg placeholder:text-shell-faint outline-none focus:border-loupe-accent resize-y';

export const formInputMonoClass =
  'w-full px-2 py-1 text-xs font-mono bg-loupe-bg border border-shell-border rounded text-shell-fg placeholder:text-shell-faint outline-none focus:border-loupe-accent';

/** Inactive priority chip — dark text + visible border */
export const priorityChipUnselectedClass = 'bg-loupe-bg text-shell-fg border-shell-border';
