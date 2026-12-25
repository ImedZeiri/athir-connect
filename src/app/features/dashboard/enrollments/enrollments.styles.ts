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
  h1 { margin: 0; font-size: 1.3rem; line-height: 1.25; letter-spacing: -.025em; }
  h2 { margin: 0; font-size: .9rem; }
  h3, h4 { margin: 0; font-size: .78rem; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .grow { flex: 1; min-width: 140px; }
  .muted { color: var(--muted); font-size: .7rem; }
  input:not([type=checkbox]):not([type=color]):not([type=file]), select { min-height: 34px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: inherit; font: inherit; font-size: .74rem; }
  input[type=file] { max-width: 100%; padding: 4px; font: inherit; font-size: .78rem; }

  .chip, .btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; text-decoration: none; cursor: pointer; transition: color .15s, border-color .15s, background .15s; }
  .chip:hover:not(:disabled), .btn:hover:not(:disabled) { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .chip.on, .btn.btn-primary { border-color: var(--accent); background: var(--accent); color: #fff; }
  .chip.on:hover:not(:disabled), .btn.btn-primary:hover:not(:disabled) { background: var(--accent); color: #fff; filter: brightness(.92); }
  .chip.danger, .btn.btn-danger { color: var(--danger); }
  .chip.danger:hover:not(:disabled), .btn.btn-danger:hover:not(:disabled) { border-color: var(--danger); background: var(--danger); color: #fff; }
  .chip:disabled, .btn:disabled { opacity: .45; cursor: not-allowed; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .badge { display: inline-flex; padding: 1px 7px; border-radius: 999px; background: var(--navy-soft); font-size: .58rem; font-weight: 750; line-height: 1.6; white-space: nowrap; }
  .badge.ok { background: #dcfce7; color: #15803d; }
  .badge.part { background: #fef3c7; color: #92400e; }
  .badge.bad { background: #fee2e2; color: #b91c1c; }
  .track { display: block; width: 100%; height: 5px; overflow: hidden; border-radius: 999px; background: var(--navy-soft); }
  .track i { display: block; height: 100%; background: var(--accent); transition: width .3s; }
  .empty { margin: 0; padding: 16px; border: 1px dashed var(--border); border-radius: 11px; color: var(--muted); font-size: .7rem; text-align: center; }
  @media (pointer: coarse) { input:not([type=checkbox]):not([type=color]), select, .chip, .btn { min-height: 36px; } }
  @media (prefers-reduced-motion: reduce) { .chip, .btn, .track i { transition: none; } }
`;