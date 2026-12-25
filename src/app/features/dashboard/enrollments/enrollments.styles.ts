import { ARCHIVE_STYLES } from '../../../core/services/archive.utils';
import { MEETING_THEME } from '../shared/meetings-shared';

/** Styles communs aux inscriptions, paiements et parcours : thème et dimensions d'Archive. */
export const ENR_STYLES = ARCHIVE_STYLES + MEETING_THEME + `
  :host {
    --a-accent: var(--navy); --a-accent-soft: var(--navy-soft); --a-surface: var(--surface);
    --a-hover: var(--navy-soft); --a-border: var(--border); --a-muted: var(--muted); --a-danger: var(--danger);
    --accent: var(--navy); --accent-soft: var(--navy-soft); --hover: var(--navy-soft);
    --radius: 12px; --ok: #15803d; --warn: #b45309;
  }
  *, *::before, *::after { box-sizing: border-box; }
  h1 { margin: 0; font-size: 1.15rem; line-height: 1.25; letter-spacing: -.025em; }
  h2 { margin: 0; font-size: .86rem; line-height: 1.3; letter-spacing: -.01em; }
  h3, h4 { margin: 0; font-size: .74rem; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
  .grow { flex: 1; min-width: 140px; }
  .muted { color: var(--muted); font-size: .66rem; }
  input:not([type=checkbox]):not([type=color]):not([type=file]), select { min-height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: 7px; background: var(--canvas); color: inherit; font: inherit; font-size: .7rem; transition: border-color .16s, box-shadow .16s, background .16s; }
  input:not([type=checkbox]):not([type=color]):not([type=file]):focus, select:focus { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); outline: 0; }
  input[type=file] { max-width: 100%; padding: 3px; border: 1px dashed var(--border); border-radius: 7px; font: inherit; font-size: .66rem; }
  input[type=file]::file-selector-button { margin-right: 6px; padding: 2px 8px; border: 1px solid var(--border); border-radius: 5px; background: var(--surface); color: inherit; font: inherit; cursor: pointer; }

  .chip, .btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 27px; padding: 0 9px; border: 1px solid var(--border); border-radius: 7px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .66rem; font-weight: 650; text-decoration: none; cursor: pointer; transition: color .16s, border-color .16s, background .16s, box-shadow .16s, transform .12s; }
  .chip:hover:not(:disabled), .btn:hover:not(:disabled) { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .chip:active:not(:disabled), .btn:active:not(:disabled) { transform: scale(.97); }
  .chip.on, .btn.btn-primary { border-color: var(--accent); background: var(--accent); color: #fff; }
  .chip.on:hover:not(:disabled), .btn.btn-primary:hover:not(:disabled) { background: var(--accent); color: #fff; box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 28%, transparent); }
  .chip.danger, .btn.btn-danger { color: var(--danger); }
  .chip.danger:hover:not(:disabled), .btn.btn-danger:hover:not(:disabled) { border-color: var(--danger); background: var(--danger); color: #fff; }
  .chip:disabled, .btn:disabled { opacity: .45; cursor: not-allowed; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .badge { display: inline-flex; align-items: center; padding: 0 6px; border-radius: 999px; background: var(--navy-soft); font-size: .57rem; font-weight: 750; line-height: 1.7; white-space: nowrap; }
  .badge.ok { background: #dcfce7; color: #15803d; }
  .badge.part { background: #fef3c7; color: #92400e; }
  .badge.bad { background: #fee2e2; color: #b91c1c; }
  .track { display: block; width: 100%; height: 4px; overflow: hidden; border-radius: 999px; background: var(--navy-soft); }
  .track i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width .45s cubic-bezier(.2,.8,.2,1); }
  .empty { margin: 0; padding: 10px; border: 1px dashed var(--border); border-radius: 9px; color: var(--muted); font-size: .66rem; text-align: center; }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  @media (pointer: coarse) { input:not([type=checkbox]):not([type=color]), select, .chip, .btn { min-height: 34px; } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`;