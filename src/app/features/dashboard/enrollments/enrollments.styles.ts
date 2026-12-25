/** Styles communs aux inscriptions, paiements et parcours (même langage visuel que Comptes). */
export const ENR_STYLES = `
  *, *::before, *::after { box-sizing: border-box; }
  h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; }
  h2 { margin: 0; font-size: 1rem; }
  h3, h4 { margin: 0; font-size: .82rem; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .grow { flex: 1; min-width: 140px; }
  .muted { color: var(--muted); font-size: .72rem; }
  input:not([type=checkbox]):not([type=color]), select, .chip { min-height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); color: var(--ink); font: inherit; font-size: .72rem; }
  input[type=file] { padding: 4px !important; max-width: 100%; }
  .chip { display: inline-flex; align-items: center; gap: 5px; font-weight: 650; text-decoration: none; cursor: pointer; }
  .chip:disabled { opacity: .45; cursor: not-allowed; }
  .chip.on { border-color: var(--navy); background: var(--navy); color: #fff; }
  .chip.danger { color: #b91c1c; }
  :focus-visible { outline: 2px solid var(--navy); outline-offset: 2px; }
  .badge { display: inline-flex; padding: 2px 9px; border-radius: 99px; background: var(--navy-soft); font-size: .66rem; font-weight: 750; white-space: nowrap; }
  .badge.ok { background: #dcfce7; color: #15803d; }
  .badge.part { background: #fef3c7; color: #92400e; }
  .badge.bad { background: #fee2e2; color: #b91c1c; }
  .track { display: block; width: 100%; height: 5px; overflow: hidden; border-radius: 99px; background: var(--navy-soft); }
  .track i { display: block; height: 100%; background: var(--online); }

  /* style compact : surfaces plates, filets fins, un seul accent */
  :host { --navy: #0f766e; --navy-soft: #f1f5f4; --navy-tint: #e6eeec; --accent: #0f766e; --ink: #17211f; --muted: #66756f; --border: #d9e1de; --border-subtle: #e8eeec; --canvas: #f7f9f8; --surface: #fff; }
  h1 { font-size: 1.05rem; }
  h2 { font-size: .86rem; }
  .row { gap: 4px; }
  .muted { font-size: .68rem; }
  .badge { padding: 0 6px; border-radius: 3px; font-size: .62rem; line-height: 1.6; }
  .track { height: 3px; border-radius: 0; }
  .btn { min-height: 28px; padding: 0 10px; border-radius: 4px; font-size: .72rem; }
  @media (pointer: coarse) { input:not([type=checkbox]):not([type=color]), select, .chip, .btn { min-height: 36px; } }
`;