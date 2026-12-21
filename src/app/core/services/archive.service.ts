import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEventType } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { StorageInfo } from './archive.kinds';
import { environment } from '../../../environments/environment'; // adapter le chemin / la clé (apiUrl)

const API = `${environment.apiUrl}/archive`;

export interface ArchiveFolderDto {
  id: string;
  name: string;
  /** Dossier parent (null = racine). */
  parentId: string | null;
  fileCount: number;
  totalSize: number;
  createdAt: string;
}

export interface ArchiveFileDto {
  id: string;
  folderId: string | null;
  name: string;
  mime: string;
  size: number;
  uploadedAt: string;
  trashedAt: string | null;
}

export type FileSort = 'name' | 'size' | 'date';
export type SortDir = 'asc' | 'desc';

export interface FilesQuery {
  folderId?: string;
  unfiled?: boolean;
  trashed?: boolean;
  q?: string;
  sort?: FileSort;
  dir?: SortDir;
  page?: number;
  limit?: number;
}

export interface FilesPage {
  items: ArchiveFileDto[];
  total: number;
  page: number;
  limit: number;
}

export interface ShareDto {
  url: string;
  expiresAt: string;
}

export type BulkAction = 'move' | 'trash' | 'restore' | 'purge';

@Injectable({ providedIn: 'root' })
export class ArchiveService {
  private readonly http = inject(HttpClient);

  // ─── Dossiers ───────────────────────────────────────────────

  getFolders(): Promise<ArchiveFolderDto[]> {
    return firstValueFrom(this.http.get<ArchiveFolderDto[]>(`${API}/folders`));
  }

  getFolder(id: string): Promise<ArchiveFolderDto> {
    return firstValueFrom(this.http.get<ArchiveFolderDto>(`${API}/folders/${id}`));
  }

  createFolder(name: string, parentId?: string | null): Promise<ArchiveFolderDto> {
    return firstValueFrom(
      this.http.post<ArchiveFolderDto>(`${API}/folders`, { name, parentId: parentId ?? null }),
    );
  }

  /** Déplace un dossier (parentId null = racine). */
  moveFolder(id: string, parentId: string | null): Promise<ArchiveFolderDto> {
    return firstValueFrom(this.http.patch<ArchiveFolderDto>(`${API}/folders/${id}`, { parentId }));
  }

  renameFolder(id: string, name: string): Promise<ArchiveFolderDto> {
    return firstValueFrom(this.http.patch<ArchiveFolderDto>(`${API}/folders/${id}`, { name }));
  }

  deleteFolder(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${API}/folders/${id}`));
  }

  // ─── Fichiers ───────────────────────────────────────────────

  getFiles(query: FilesQuery = {}): Promise<FilesPage> {
    const params: Record<string, string> = {};
    if (query.folderId) params['folderId'] = query.folderId;
    if (query.unfiled) params['unfiled'] = 'true';
    if (query.trashed) params['trashed'] = 'true';
    if (query.q?.trim()) params['q'] = query.q.trim();
    if (query.sort) params['sort'] = query.sort;
    if (query.dir) params['dir'] = query.dir;
    if (query.page) params['page'] = String(query.page);
    if (query.limit) params['limit'] = String(query.limit);
    return firstValueFrom(this.http.get<FilesPage>(`${API}/files`, { params }));
  }

  /** Upload d'un fichier avec suivi de progression (0–100). */
  uploadFile(
    file: File,
    folderId?: string | null,
    onProgress?: (percent: number) => void,
  ): Promise<ArchiveFileDto> {
    const form = new FormData();
    form.append('file', file);
    const params: Record<string, string> = folderId ? { folderId } : {};
    return new Promise((resolve, reject) => {
      this.http
        .post<ArchiveFileDto>(`${API}/files`, form, { params, reportProgress: true, observe: 'events' })
        .subscribe({
          next: ev => {
            if (ev.type === HttpEventType.UploadProgress && ev.total) {
              onProgress?.(Math.round((100 * ev.loaded) / ev.total));
            } else if (ev.type === HttpEventType.Response && ev.body) {
              resolve(ev.body);
            }
          },
          error: reject,
        });
    });
  }

  getFileUrl(id: string, disposition: 'inline' | 'attachment' = 'attachment'): Promise<{ url: string }> {
    return firstValueFrom(
      this.http.get<{ url: string }>(`${API}/files/${id}/url`, { params: { disposition } }),
    );
  }

  updateFile(id: string, dto: { name?: string; folderId?: string | null }): Promise<ArchiveFileDto> {
    return firstValueFrom(this.http.patch<ArchiveFileDto>(`${API}/files/${id}`, dto));
  }

  /** Met le fichier à la corbeille. */
  deleteFile(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${API}/files/${id}`));
  }

  restoreFile(id: string): Promise<ArchiveFileDto> {
    return firstValueFrom(this.http.post<ArchiveFileDto>(`${API}/files/${id}/restore`, {}));
  }

  purgeFile(id: string): Promise<{ purged: number }> {
    return firstValueFrom(this.http.delete<{ purged: number }>(`${API}/files/${id}/purge`));
  }

  /** Crée un lien de partage public (durée en jours, 1 à 30, 7 par défaut). */
  createShare(id: string, days = 7): Promise<ShareDto> {
    return firstValueFrom(this.http.post<ShareDto>(`${API}/files/${id}/share`, { days }));
  }

  /** Révoque tous les liens de partage d'un fichier. */
  revokeShares(id: string): Promise<{ revoked: number }> {
    return firstValueFrom(this.http.delete<{ revoked: number }>(`${API}/files/${id}/share`));
  }

  bulk(action: BulkAction, ids: string[], folderId?: string | null): Promise<{ affected: number }> {
    return firstValueFrom(
      this.http.post<{ affected: number }>(`${API}/files/bulk`, { action, ids, folderId }),
    );
  }

  emptyTrash(): Promise<{ purged: number }> {
    return firstValueFrom(this.http.delete<{ purged: number }>(`${API}/trash`));
  }

  // ─── Stockage & édition de contenu ──────────────────────────

  /** Niveau de stockage : utilisé, quota, corbeille, répartition par type MIME. */
  getStorage(): Promise<StorageInfo> {
    return firstValueFrom(this.http.get<StorageInfo>(`${API}/storage`));
  }

  /** Remplace le contenu d'un fichier existant (éditeur texte / image). */
  saveContent(id: string, blob: Blob): Promise<ArchiveFileDto> {
    const form = new FormData();
    form.append('file', blob, 'content');
    return firstValueFrom(this.http.put<ArchiveFileDto>(`${API}/files/${id}/content`, form));
  }
}