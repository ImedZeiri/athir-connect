import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_BASE } from './api.config';

const API = `${API_BASE}/home`;

export interface HomeContent {
  media: {
    id: string;
    section: 'hero' | 'gallery1' | 'gallery2' | 'video';
    title: string;
    caption: string;
    url: string | null;
    youtubeId: string | null;
  }[];
  stats: AdminStat[];
  reviews: {
    items: { id: string; name: string; country: string; flag: string; service: string; rating: number; text: string; avatar: string }[];
    average: number;
    total: number;
  };
}

export interface PublicationStatus {
  publishedAt: string | null;
  /** true : le brouillon diffère de la version en ligne. */
  dirty: boolean;
}

export interface NewComment {
  name: string;
  country?: string;
  flag?: string;
  service: string;
  rating: number;
  text: string;
}

export interface AdminMedia {
  caption: string;
  id: string;
  section: string;
  title: string;
  url: string | null;
  youtubeId: string | null;
  mimeType: string | null;
  position: number;
  active: boolean;
}
export type AdminComment = HomeContent['reviews']['items'][number] & { approved: boolean };
export interface AdminStat {
  id: string;
  value: string;
  labelKey: string;
  position: number;
}

@Injectable({ providedIn: 'root' })
export class HomeContentService {
  private readonly http = inject(HttpClient);

  load() {
    return this.http.get<HomeContent>(API);
  }

  /* ── Administration (manager, founder) ── */
  preview() { return this.http.get<HomeContent>(`${API}/preview`); }
  status() { return this.http.get<PublicationStatus>(`${API}/status`); }
  publish() { return this.http.post<PublicationStatus>(`${API}/publish`, {}); }

  listMedia() { return this.http.get<AdminMedia[]>(`${API}/media`); }
  createMedia(data: FormData) { return this.http.post(`${API}/media`, data); }
  updateMedia(id: string, changes: { active?: boolean; position?: number; title?: string; caption?: string; section?: string }) {
    return this.http.patch(`${API}/media/${id}`, changes);
  }
  moveMedia(id: string, direction: -1 | 1) { return this.http.patch(`${API}/media/${id}/move`, { direction }); }
  deleteMedia(id: string) { return this.http.delete(`${API}/media/${id}`); }

  listComments() { return this.http.get<AdminComment[]>(`${API}/comments`); }
  addComment(comment: NewComment) { return this.http.post<AdminComment>(`${API}/comments`, comment); }
  moderate(id: string, approved: boolean) { return this.http.patch(`${API}/comments/${id}`, { approved }); }
  moveComment(id: string, direction: -1 | 1) {
    return this.http.patch(`${API}/comments/${id}/move`, { direction });
  }
  setAvatar(id: string, file: File) {
    const data = new FormData();
    data.append('file', file);
    return this.http.put(`${API}/comments/${id}/avatar`, data);
  }
  deleteComment(id: string) { return this.http.delete(`${API}/comments/${id}`); }

  saveStat(stat: Omit<AdminStat, 'id'>, id?: string) {
    return id ? this.http.put(`${API}/stats/${id}`, stat) : this.http.post(`${API}/stats`, stat);
  }
  moveStat(id: string, direction: -1 | 1) { return this.http.patch(`${API}/stats/${id}/move`, { direction }); }
  deleteStat(id: string) { return this.http.delete(`${API}/stats/${id}`); }
}
