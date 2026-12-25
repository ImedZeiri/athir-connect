import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

/** À VÉRIFIER avec vos contrôleurs NestJS : préfixe et chemins sont supposés. */
const API = 'https://athir-api.vercel.app/api'; // en dev sans proxy : 'http://localhost:3000/api'
const URLS = {
  nextClass: '/meetings/next',
  classes: '/classes',
  myClasses: '/classes/mine',
  users: '/users',
  registrations: '/registrations',
  recordings: '/recordings',
  conversations: '/chat/conversations',
  storage: '/archive/storage',
  siteStatus: '/home/status',
  comments: '/home/comments',
};

export interface NextClass { next: { title: string; host: string; date: string; time: string; duration: string } | null; }
export interface SchoolClass {
  id: number; name: string; level: string; capacity: number; active: boolean;
  schedule: { slots: { day: number; start: string; end: string }[] };
}
export interface Account { id: number; name: string; role: string; isActive: boolean; classIds: number[]; }
export interface Registration {
  id: number; name: string; service: string; status: string; price: number | null; archived: boolean; createdAt: string;
  payments: { amount: number; status: string; createdAt?: string }[];
}
export interface Recording { id: string; title: string; host: string; date: string; }
export interface Conversation { id: string; title: string; kind: string; updatedAt: string; }
export interface Storage { used: number; quota: number; byMime: Record<string, number>; }
export interface SiteStatus { publishedAt: string | null; dirty: boolean; }
export interface Comment { id: string; approved: boolean; }

/**
 * Montants en dinars. Un nombre reçu de l'API est en millimes (800000 = 800 TND) ;
 * un texte vient d'une colonne décimale déjà en dinars ("800.000").
 */
const dinars = (v: number | string) => (typeof v === 'string' ? Number(v) : v / 1000);

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);

  /** null = échec (403, 404, réseau) : un bloc en erreur ne bloque pas les autres. */
  private get<T>(url: string): Observable<T | null> {
    return this.http.get<T>(API + url).pipe(catchError(() => of(null)));
  }

  nextClass() { return this.get<NextClass>(URLS.nextClass); }
  classes() { return this.get<SchoolClass[]>(URLS.classes); }
  users() { return this.get<Account[]>(URLS.users); }
  myClasses() { return this.get<SchoolClass[]>(URLS.myClasses); }
  registrations() {
    return this.get<Registration[]>(URLS.registrations).pipe(
      map((list) => list && list.map((r) => ({
        ...r,
        price: r.price === null ? null : dinars(r.price),
        payments: r.payments.map((p) => ({ ...p, amount: dinars(p.amount) })),
      }))),
    );
  }
  recordings() { return this.get<Recording[]>(URLS.recordings); }
  conversations() { return this.get<Conversation[]>(URLS.conversations); }
  storage() { return this.get<Storage>(URLS.storage); }
  siteStatus() { return this.get<SiteStatus>(URLS.siteStatus); }
  comments() { return this.get<Comment[]>(URLS.comments); }
  markContacted(id: number) {
    return this.http.patch(`${API}${URLS.registrations}/${id}/status`, { status: 'contacted' });
  }
}