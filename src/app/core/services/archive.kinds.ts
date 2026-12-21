// core/services/archive.kinds.ts
// Catalogue des types de fichiers, helpers d'édition (CSV, Markdown), favoris et niveaux de stockage.

export type FileKind =
  | 'image' | 'pdf' | 'video' | 'audio' | 'markdown' | 'json' | 'csv'
  | 'code' | 'text' | 'sheet' | 'doc' | 'slides' | 'archive' | 'other';

/**
 * 'text'   = éditeur de texte
 * 'image'  = éditeur d'image (canvas)
 * 'sheet'  = grille éditable pour xlsx / xls / ods
 * 'binary' = tout le reste : le fichier est remplacé par une nouvelle version
 */
export type EditorType = 'text' | 'image' | 'sheet' | 'binary';

export interface KindInfo {
  kind: FileKind;
  label: string;
  color: string;
  /** Tracé SVG (viewBox 24×24, stroke). */
  icon: string;
  previewable: boolean;
  editor: EditorType;
  ext: string;
}

export const ARCHIVE_DRAG_MIME = 'application/x-archive-ids';
export const MAX_EDIT_SIZE = 2 * 1024 * 1024; // 2 Mo

const PAGE = 'M6 3h8l4 4v14H6V3Z M14 3v4h4';

const META: Record<FileKind, { label: string; color: string; icon: string }> = {
  image:    { label: 'Image',        color: '#ec4899', icon: 'M4 5h16v14H4V5Z M4 16l5-5 4 4 2-2 5 5 M9 9h.01' },
  pdf:      { label: 'PDF',          color: '#ef4444', icon: `${PAGE} M9 13h6 M9 17h4` },
  video:    { label: 'Vidéo',        color: '#8b5cf6', icon: 'M3 6h13v12H3V6Z M16 10l5-3v10l-5-3' },
  audio:    { label: 'Audio',        color: '#f59e0b', icon: 'M9 18V6l10-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z' },
  markdown: { label: 'Markdown',     color: '#0ea5e9', icon: 'M3 6h18v12H3V6Z M6.5 15V9l2.5 3 2.5-3v6 M16 9v6 M14 13l2 2 2-2' },
  json:     { label: 'JSON',         color: '#eab308', icon: 'M8 4c-2 0-3 1-3 3v2c0 1-1 2-2 3 1 1 2 2 2 3v2c0 2 1 3 3 3 M16 4c2 0 3 1 3 3v2c0 1 1 2 2 3-1 1-2 2-2 3v2c0 2-1 3-3 3' },
  csv:      { label: 'CSV',          color: '#22c55e', icon: 'M4 5h16v14H4V5Z M4 10h16 M10 10v9' },
  code:     { label: 'Code',         color: '#14b8a6', icon: 'M9 8l-5 4 5 4 M15 8l5 4-5 4 M13.5 6l-3 12' },
  text:     { label: 'Texte',        color: '#64748b', icon: `${PAGE} M9 11h6 M9 14h6 M9 17h3` },
  sheet:    { label: 'Tableur',      color: '#16a34a', icon: 'M4 5h16v14H4V5Z M4 10h16 M4 15h16 M10 5v14 M15 5v14' },
  doc:      { label: 'Document',     color: '#2563eb', icon: `${PAGE} M9 12h6 M9 15h6 M9 18h3` },
  slides:   { label: 'Présentation', color: '#f97316', icon: 'M3 4h18v12H3V4Z M12 16v4 M8 20h8 M8 12l3-3 2 2 3-3' },
  archive:  { label: 'Archive',      color: '#a16207', icon: 'M5 3h14v18H5V3Z M12 3v3 M12 8v2 M12 12v2 M10 16h4v3h-4v-3Z' },
  other:    { label: 'Fichier',      color: '#6b7280', icon: PAGE },
};

const EXT: Record<string, FileKind> = {};
const add = (kind: FileKind, exts: string) => exts.split(' ').forEach(e => (EXT[e] = kind));
add('image', 'png jpg jpeg gif webp bmp avif svg ico');
add('pdf', 'pdf');
add('video', 'mp4 webm mov m4v ogv');
add('audio', 'mp3 wav ogg m4a aac flac');
add('markdown', 'md markdown');
add('json', 'json');
add('csv', 'csv tsv');
add('code', 'js ts jsx tsx html htm css scss xml yml yaml sql sh py java php c cpp cs go rs vue rb kt swift dart lua r bat ps1 toml gradle');
add('text', 'txt log ini env conf cfg srt tex');
add('sheet', 'xls xlsx xlsm ods');
add('doc', 'doc docx odt rtf');
add('slides', 'ppt pptx odp');
add('archive', 'zip rar 7z tar gz');

const TEXT_KINDS: FileKind[] = ['markdown', 'json', 'csv', 'code', 'text'];
const RASTER_EDITABLE = ['image/png', 'image/jpeg', 'image/webp'];
const RASTER_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const SHEET_EXT = ['xlsx', 'xlsm', 'xls', 'ods'];

function kindFromMime(m: string): FileKind {
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf') return 'pdf';
  if (m === 'application/json') return 'json';
  if (m === 'text/markdown') return 'markdown';
  if (m === 'text/csv') return 'csv';
  if (/^text\/(html|css|javascript|xml)/.test(m) || m === 'application/xml') return 'code';
  if (m.startsWith('text/')) return 'text';
  if (m.includes('sheet') || m.includes('excel')) return 'sheet';
  if (m.includes('presentation') || m.includes('powerpoint')) return 'slides';
  if (m.includes('word') || m.includes('opendocument.text') || m === 'application/rtf') return 'doc';
  if (m.includes('zip') || m.includes('compressed') || m.includes('tar')) return 'archive';
  return 'other';
}

/** Tous les fichiers sont visualisables et éditables (texte, image, tableur ou remplacement du fichier). */
export function detectKind(name: string, mime: string): KindInfo {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const m = (mime || '').toLowerCase();
  const kind = EXT[ext] ?? kindFromMime(m);
  const meta = META[kind];
  const isSvg = ext === 'svg' || m === 'image/svg+xml';
  const editor: EditorType =
    isSvg || TEXT_KINDS.includes(kind) ? 'text'
    : kind === 'image' && (RASTER_EDITABLE.includes(m) || RASTER_EXT.includes(ext)) ? 'image'
    : kind === 'sheet' && SHEET_EXT.includes(ext) ? 'sheet'
    : 'binary';
  return { kind, ...meta, previewable: true, editor, ext };
}

export const kindMeta = (k: FileKind) => META[k];

export function textMime(kind: FileKind, fallback: string): string {
  if (fallback && fallback !== 'application/octet-stream') return fallback;
  return kind === 'markdown' ? 'text/markdown' : kind === 'json' ? 'application/json' : kind === 'csv' ? 'text/csv' : 'text/plain';
}

// ─── Détection texte / aperçu hexadécimal ───────────────────────

/** Vrai si les octets ressemblent à du texte (pas d'octet nul, très peu de caractères de contrôle). */
export function sniffIsText(b: Uint8Array): boolean {
  if (!b.length) return true;
  let ctrl = 0;
  for (const x of b) {
    if (x === 0) return false;
    if (x < 32 && x !== 9 && x !== 10 && x !== 13 && x !== 27) ctrl++;
  }
  return ctrl / b.length < 0.02;
}

export function hexDump(b: Uint8Array): string {
  const lines: string[] = [];
  for (let i = 0; i < b.length; i += 16) {
    const chunk = b.subarray(i, i + 16);
    const hex = [...chunk].map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47);
    const asc = [...chunk].map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
    lines.push(`${i.toString(16).padStart(6, '0')}  ${hex}  ${asc}`);
  }
  return lines.join('\n');
}

// ─── Filtres par type ───────────────────────────────────────────

export type KindGroupId = 'all' | 'fav' | 'images' | 'videos' | 'word' | 'pdf' | 'excel' | 'powerpoint';

export const KIND_GROUPS: { id: KindGroupId; label: string; kinds: FileKind[] }[] = [
  { id: 'all', label: 'Tous', kinds: [] },
  { id: 'fav', label: '★ Favoris', kinds: [] },
  { id: 'images', label: 'Images', kinds: ['image'] },
  { id: 'videos', label: 'Vidéos', kinds: ['video'] },
  { id: 'word', label: 'Word', kinds: ['doc'] },
  { id: 'pdf', label: 'PDF', kinds: ['pdf'] },
  { id: 'excel', label: 'Excel', kinds: ['sheet'] },
  { id: 'powerpoint', label: 'PowerPoint', kinds: ['slides'] },
];

// ─── Favoris (local au navigateur) ──────────────────────────────

const FAV_KEY = 'archive:favs';

export function loadFavs(): Set<string> {
  try { return new Set<string>(JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]')); } catch { return new Set(); }
}
export function saveFavs(s: Set<string>): void {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...s])); } catch { /* quota / mode privé */ }
}

// ─── Stockage ───────────────────────────────────────────────────

export interface StorageInfo {
  used: number;
  quota: number;
  trashed: number;
  /** Octets utilisés par type MIME (agrégé côté serveur). */
  byMime: Record<string, number>;
}

export type StorageLevel = 'ok' | 'warn' | 'critical' | 'full';

export function storageLevel(s: StorageInfo): StorageLevel {
  const r = s.quota ? s.used / s.quota : 0;
  return r >= 1 ? 'full' : r >= 0.9 ? 'critical' : r >= 0.7 ? 'warn' : 'ok';
}

// ─── CSV ────────────────────────────────────────────────────────

export interface CsvData { rows: string[][]; delimiter: string; }

export function parseCsv(text: string): CsvData {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [';', '\t', ','].map(d => [d, first.split(d).length] as [string, number]).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const width = Math.max(1, ...rows.map(r => r.length));
  return { delimiter, rows: (rows.length ? rows : [['']]).map(r => Array.from({ length: width }, (_, i) => r[i] ?? '')) };
}

export function toCsv(rows: string[][], delimiter: string): string {
  const special = new RegExp('[' + (delimiter === '\t' ? '\\t' : delimiter) + '"\\n\\r]');
  const enc = (c: string) => (special.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows.map(r => r.map(enc).join(delimiter)).join('\n') + '\n';
}

// ─── Markdown (rendu minimal, HTML échappé avant tout) ──────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(raw: string): string {
  let s = esc(raw);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s;
}

export function renderMarkdown(src: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let code = false;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const line of src.split(/\r?\n/)) {
    if (/^```/.test(line)) { flushPara(); closeList(); out.push(code ? '</code></pre>' : '<pre><code>'); code = !code; continue; }
    if (code) { out.push(esc(line) + '\n'); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flushPara(); closeList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { flushPara(); closeList(); out.push('<hr>'); continue; }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) { flushPara(); closeList(); out.push(`<blockquote>${inline(q[1])}</blockquote>`); continue; }
    const li = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(line);
    if (li) {
      flushPara();
      const t: 'ul' | 'ol' = /\d/.test(li[1]) ? 'ol' : 'ul';
      if (list !== t) { closeList(); out.push(`<${t}>`); list = t; }
      out.push(`<li>${inline(li[2])}</li>`);
      continue;
    }
    if (!line.trim()) { flushPara(); closeList(); continue; }
    para.push(line.trim());
  }
  flushPara(); closeList();
  if (code) out.push('</code></pre>');
  return out.join('');
}