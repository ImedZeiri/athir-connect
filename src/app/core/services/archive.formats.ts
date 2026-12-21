/** Formats importables. Garder cette liste synchronisée avec la validation du serveur. */
const MIME_BY_EXTENSION: Readonly<Record<string, readonly string[]>> = {
  png: ['image/png'], jpg: ['image/jpeg'], jpeg: ['image/jpeg'],
  gif: ['image/gif'], webp: ['image/webp'], bmp: ['image/bmp', 'image/x-ms-bmp'],
  avif: ['image/avif'], svg: ['image/svg+xml'],
  mp4: ['video/mp4'], m4v: ['video/mp4', 'video/x-m4v'],
  webm: ['video/webm'], mov: ['video/quicktime'], ogv: ['video/ogg'],
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xls: ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
};

export const ARCHIVE_ACCEPT = Object.keys(MIME_BY_EXTENSION).map(ext => `.${ext}`).join(',');
export const ARCHIVE_FORMAT_HINT = 'Images, vidéos, Word, PDF, Excel et PowerPoint uniquement · 100 Mo maximum par fichier';

/** Le MIME du navigateur peut être vide ou générique ; un MIME explicite contradictoire est rejeté. */
export function importFormatError(file: { name: string; type: string }): string | null {
  const ext = file.name.trim().split('.').pop()?.toLowerCase() ?? '';
  const allowed = MIME_BY_EXTENSION[ext];
  if (!file.name.includes('.') || !allowed) {
    return 'Format non autorisé. Importez uniquement une image, une vidéo, un document Word, PDF, Excel ou PowerPoint.';
  }
  const mime = file.type.toLowerCase().split(';')[0].trim();
  if (mime && mime !== 'application/octet-stream' && !allowed.includes(mime)) {
    return 'Le type du fichier ne correspond pas à son extension. Choisissez un fichier original au format autorisé.';
  }
  return null;
}

/** Sélection globale limitée aux résultats affichés, sans sélectionner les fichiers masqués par un filtre. */
export function allVisibleSelected(ids: readonly string[], selected: ReadonlySet<string>): boolean {
  return ids.length > 0 && ids.every(id => selected.has(id));
}
export function toggleVisibleSelection(ids: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const remove = allVisibleSelected(ids, selected);
  for (const id of ids) remove ? next.delete(id) : next.add(id);
  return next;
}
