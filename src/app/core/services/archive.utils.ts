import { signal } from '@angular/core';
import {
  ArchiveService, ArchiveFileDto, FilesQuery, FileSort, SortDir,
} from './archive.service';

export const PAGE_SIZE = 30;
export const MAX_UPLOAD_SIZE = 100 * 1024 * 1024; // 100 Mo (aligné avec le back)

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('fr', { dateStyle: 'medium' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Extrait un message lisible d'une erreur HTTP (NestJS renvoie `message` en string ou string[]). */
export function errMsg(e: any, fallback: string): string {
  const m = e?.error?.message;
  if (Array.isArray(m)) return m.join(' ');
  if (typeof m === 'string' && m) return m;
  if (e?.status === 413) return 'Fichier trop volumineux (100 Mo maximum).';
  return fallback;
}

/**
 * État d'une liste de fichiers paginée côté serveur (recherche, tri, « charger plus »).
 * Partagé par la page Archive, le détail d'un dossier et la corbeille.
 */
export class FileListState {
  readonly files = signal<ArchiveFileDto[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);

  q = '';
  sort: FileSort = 'date';
  dir: SortDir = 'desc';
  private page = 1;

  constructor(
    private readonly api: ArchiveService,
    private readonly base: () => FilesQuery,
  ) {}

  get hasMore(): boolean {
    return this.files().length < this.total();
  }

  async load(opts: { append?: boolean; silent?: boolean } = {}): Promise<void> {
    const page = opts.append ? this.page + 1 : 1;
    if (!opts.silent) this.loading.set(true);
    try {
      const res = await this.api.getFiles({
        ...this.base(),
        q: this.q,
        sort: this.sort,
        dir: this.dir,
        page,
        limit: PAGE_SIZE,
      });
      this.page = page;
      this.total.set(res.total);
      this.files.set(opts.append ? [...this.files(), ...res.items] : res.items);
    } finally {
      this.loading.set(false);
    }
  }
}

/** Design partagé : une seule source, sans couche de thème concurrente. */
export const ARCHIVE_STYLES = `
  :host {
    --a-accent: var(--color-accent, #245bd7);
    --a-accent-soft: var(--color-accent-light, #edf3ff);
    --a-surface: var(--color-surface, #ffffff);
    --a-bg: var(--color-background, #f7f9fc);
    --a-border: var(--color-border, #dce3ed);
    --a-muted: var(--color-muted, #59677c);
    --a-text: var(--color-text, #17263c);
    --a-hover: var(--color-surface-secondary, #f2f5fa);
    --a-danger: var(--color-danger, #b92b38);
    --a-radius: 12px;
    --a-elev: 0 2px 8px rgba(23,38,60,.04);
    color: var(--a-text);
    font-family: inherit;
    line-height: 1.5;
    color-scheme: light;
  }
  *, *::before, *::after { box-sizing: border-box; }
  button, input, select, textarea { font-family: inherit; }
  button, a, input, select, textarea { -webkit-tap-highlight-color: transparent; }
  .archive-page { padding: 36px 32px; max-width: 1240px; margin: 0 auto; min-height: 100%; }
  .archive-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; margin-bottom: 28px; }
  .archive-header h1 { margin: 0; font-size: clamp(1.65rem, 3vw, 2rem); font-weight: 750; letter-spacing: -.035em; line-height: 1.25; color: var(--a-text); overflow-wrap: anywhere; }
  .archive-sub { display: block; margin-top: 8px; font-size: .875rem; color: var(--a-muted); }
  .archive-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .archive-section { margin-bottom: 32px; }
  .archive-section h2 { font-size: 1rem; font-weight: 650; margin: 0 0 16px; letter-spacing: -.015em; }
  .section-hint { font-size: .8125rem; color: var(--a-muted); margin: -10px 0 18px; }
  .breadcrumb { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 24px; font-size: .8125rem; color: var(--a-muted); overflow-wrap: anywhere; }
  .breadcrumb a { display: inline-flex; align-items: center; min-height: 32px; color: var(--a-muted); text-decoration: none; }
  .breadcrumb a:hover { color: var(--a-accent); text-decoration: underline; }
  .breadcrumb [aria-current] { color: var(--a-text); font-weight: 600; }
  .empty-state, .loading-state { color: var(--a-muted); padding: 24px; font-size: .875rem; background: var(--a-surface); border: 1px solid var(--a-border); border-radius: var(--a-radius); }
  .error-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 20px; padding: 12px 16px; font-size: .875rem; color: var(--a-danger); background: #fff4f4; border: 1px solid #f2c5ca; border-radius: 10px; overflow-wrap: anywhere; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
  .btn-primary, .btn-secondary, .btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 9px 14px; border-radius: 8px; font-size: .8125rem; font-weight: 600; line-height: 1.35; cursor: pointer; text-decoration: none; transition: background-color .15s, border-color .15s, color .15s; }
  .btn-primary { background: var(--a-accent); color: #fff; border: 1px solid var(--a-accent); box-shadow: 0 1px 2px rgba(23,38,60,.08); }
  .btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--a-accent) 85%, #000); }
  .btn-secondary { background: var(--a-surface); color: var(--a-text); border: 1px solid var(--a-border); }
  .btn-secondary:hover:not(:disabled) { background: var(--a-hover); border-color: var(--a-muted); }
  .btn-ghost { border: 1px solid transparent; background: transparent; color: var(--a-muted); }
  .btn-ghost:hover:not(:disabled) { color: var(--a-accent); background: var(--a-accent-soft); }
  .btn-ghost.danger { color: var(--a-danger); }
  .btn-ghost.danger:hover:not(:disabled) { background: #fff1f2; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  .btn-sm { min-height: 36px; font-size: .75rem; padding: 7px 10px; }
  .btn-primary svg, .btn-secondary svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  :is(button,a,input,select,textarea):focus-visible { outline: 3px solid var(--a-accent); outline-offset: 3px; }
  input[type='text'], input[type='search'], select { min-height: 40px; padding: 9px 12px; border: 1px solid var(--a-border); border-radius: 8px; font-size: .875rem; line-height: 1.4; background: var(--a-surface); color: var(--a-text); max-width: 100%; }
  input::placeholder { color: var(--a-muted); opacity: 1; }
  input[type='checkbox'] { width: 16px; height: 16px; margin: 0; accent-color: var(--a-accent); cursor: pointer; }
  .kind-ico { --k: #59677c; display: inline-flex; align-items: center; justify-content: center; flex: none; width: 36px; height: 40px; border-radius: 8px; color: var(--k); background: color-mix(in srgb,var(--k) 9%,var(--a-surface)); }
  .kind-ico svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .kind-ico.big { width: 64px; height: 72px; border-radius: 14px; }
  .kind-ico.big svg { width: 32px; height: 32px; }
  .chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .chip { min-height: 36px; padding: 7px 12px; font: inherit; font-size: .75rem; font-weight: 550; line-height: 1.4; color: var(--a-muted); border: 1px solid transparent; border-radius: 7px; background: transparent; cursor: pointer; }
  .chip:hover { background: var(--a-hover); color: var(--a-text); }
  .chip.on { color: var(--a-accent); background: var(--a-accent-soft); border-color: color-mix(in srgb,var(--a-accent) 22%,var(--a-border)); }
  .star.on { color: #a56708; }
  .star.on svg { fill: currentColor; }
  .filter-empty { margin: 0; padding: 32px 16px; text-align: center; color: var(--a-muted); font-size: .875rem; border-top: 1px solid var(--a-border); }
  @media (max-width: 720px) {
    .archive-page { padding: 24px 16px; }
    .archive-header { gap: 20px; margin-bottom: 24px; }
    .archive-actions { width: 100%; }
    .archive-header .archive-actions > app-archive-upload-zone { flex-wrap: wrap; }
    .archive-section { margin-bottom: 24px; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
`;
