// core/services/archive.theme.ts
// Couche de design appliquée APRÈS ARCHIVE_STYLES : [ARCHIVE_STYLES, ARCHIVE_THEME, `…styles locaux`]
// Elle réutilise les variables existantes (--a-accent, --a-surface, --a-border, --a-muted, --a-hover,
// --a-accent-soft, --a-danger, --a-radius) avec des valeurs de repli.

export const ARCHIVE_THEME = `
  :host, .archive-page {
    --a-glow: color-mix(in srgb, var(--a-accent, var(--color-accent, #2563eb)) 38%, transparent);
    --a-elev: 0 1px 2px rgba(15, 23, 42, .06), 0 10px 28px -14px rgba(15, 23, 42, .22);
    --a-accent-2: color-mix(in srgb, var(--a-accent, var(--color-accent, #2563eb)) 62%, #d946ef);
  }

  .archive-page { animation: a-rise .4s cubic-bezier(.2, .7, .2, 1) both; }
  @keyframes a-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

  /* ── En-tête ── */
  .archive-header {
    position: relative; overflow: hidden;
    padding: 1.25rem 1.4rem; margin-bottom: 1.25rem;
    border: 1px solid var(--a-border, var(--color-border, #d1d5db)); border-radius: calc(var(--a-radius, 10px) + 6px);
    background:
      radial-gradient(90% 160% at 0% 0%, var(--a-accent-soft, rgba(99, 102, 241, .12)) 0%, transparent 62%),
      radial-gradient(60% 120% at 100% 0%, color-mix(in srgb, var(--a-accent-2) 10%, transparent) 0%, transparent 70%),
      var(--a-surface, var(--color-surface, #fff));
    box-shadow: var(--a-elev);
  }
  .archive-header h1 {
    letter-spacing: -.025em;
    background: linear-gradient(110deg, currentColor 35%, var(--a-accent-2));
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .archive-sub { letter-spacing: .01em; }
  .archive-section h2 { font-size: .78rem; text-transform: uppercase; letter-spacing: .09em; color: var(--a-muted, var(--color-muted, #6b7280)); }

  .breadcrumb a { text-decoration: none; }
  .breadcrumb a:hover { color: var(--a-accent, var(--color-accent, #2563eb)); }

  /* ── Boutons ── */
  .btn-primary, .btn-secondary, .btn-ghost { transition: transform .12s, box-shadow .15s, filter .15s, background-color .15s, border-color .15s; }
  .btn-primary {
    color: #fff; border: 0;
    background: linear-gradient(135deg, var(--a-accent, var(--color-accent, #2563eb)), var(--a-accent-2));
    box-shadow: 0 6px 16px -6px var(--a-glow);
  }
  .btn-primary:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.07); box-shadow: 0 12px 24px -10px var(--a-glow); }
  .btn-primary:active:not(:disabled) { transform: none; }
  .btn-secondary { box-shadow: 0 1px 2px rgba(15, 23, 42, .05); }
  .btn-secondary:hover:not(:disabled) { border-color: var(--a-accent, var(--color-accent, #2563eb)); color: var(--a-accent, var(--color-accent, #2563eb)); transform: translateY(-1px); }
  :is(button, a, input, select, textarea):focus-visible { outline: 2px solid var(--a-accent, var(--color-accent, #2563eb)); outline-offset: 2px; }

  .error-banner { border-radius: var(--a-radius, 10px); box-shadow: var(--a-elev); }

  /* ── Badge de type (icône colorée) ── */
  .kind-ico {
    --k: #64748b;
    flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 2.25rem; height: 2.25rem; border-radius: 10px; color: var(--k);
    background: linear-gradient(145deg, color-mix(in srgb, var(--k) 20%, transparent), color-mix(in srgb, var(--k) 8%, transparent));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--k) 28%, transparent);
  }
  .kind-ico svg { width: 1.2rem; height: 1.2rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .kind-ico.big { width: 4rem; height: 4rem; border-radius: 18px; }
  .kind-ico.big svg { width: 2rem; height: 2rem; }

  /* ── Puces de filtre ── */
  .chips { display: flex; gap: .35rem; flex-wrap: wrap; }
  .chip {
    border: 1px solid var(--a-border, var(--color-border, #d1d5db)); background: var(--a-surface, var(--color-surface, #fff)); color: var(--a-muted, var(--color-muted, #6b7280));
    padding: .3rem .75rem; border-radius: 999px; font: inherit; font-size: .78rem; cursor: pointer;
    transition: color .12s, border-color .12s, background-color .12s, transform .12s;
  }
  .chip:hover { color: var(--a-accent, var(--color-accent, #2563eb)); border-color: var(--a-accent, var(--color-accent, #2563eb)); }
  .chip.on { color: #fff; border-color: transparent; background: linear-gradient(135deg, var(--a-accent, var(--color-accent, #2563eb)), var(--a-accent-2)); box-shadow: 0 4px 12px -5px var(--a-glow); }

  /* ── Tableau de fichiers ── */
  .table { box-shadow: var(--a-elev); overflow: visible; }
  .thead { background: linear-gradient(180deg, var(--a-hover, #f3f4f6), transparent); letter-spacing: .02em; }
  .row { transition: background-color .12s, box-shadow .12s, transform .12s; }
  .row[draggable="true"] { cursor: grab; }
  .row[draggable="true"]:active { cursor: grabbing; }
  .row:hover { background: color-mix(in srgb, var(--a-accent-soft, var(--color-accent-light, #eff6ff)) 55%, transparent); }
  .star.on { color: #f59e0b; opacity: 1; }
  .star.on svg { fill: currentColor; }
  .filter-empty { margin: 0; padding: 1.5rem; text-align: center; font-size: .85rem; color: var(--a-muted, var(--color-muted, #6b7280)); border-top: 1px solid var(--a-border, var(--color-border, #d1d5db)); }

  @media (prefers-reduced-motion: reduce) {
    .archive-page { animation: none; }
    .btn-primary, .btn-secondary, .chip, .row { transition: none; }
  }
`;
