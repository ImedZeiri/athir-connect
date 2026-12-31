import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';
import { API_BASE } from './api.config';

export type RegistrationStatus =
  'pre_registered' | 'contacted' | 'awaiting_payment' | 'enrolled' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentMethod = 'Virement' | 'Carte' | 'Espèces' | 'Chèque';
export interface Payment { stepId: string | null; proofKey: string | null; id: number; amount: number; method: PaymentMethod; status: PaymentStatus; createdAt: string; }
export interface Step { id?: string; label: string; amount: number; due?: string; done?: boolean; }
export interface Template { id: number; name: string; steps: Step[]; }

/** Les paiements reçus couvrent les frais dans l'ordre du parcours. */
export function stepViews(r: Registration, steps: Step[] = r.steps ?? []) {
  const paid = r.payments.filter(p => p.status === 'paid');
  const own = (s: Step) => paid.filter(p => s.id && p.stepId === s.id).reduce((t, p) => t + p.amount, 0);
  let left = paid.filter(p => !p.stepId).reduce((t, p) => t + p.amount, 0);
  const today = new Date().toLocaleDateString('sv');
  return steps.map(step => {
    const direct = own(step);
    const extra = Math.max(0, Math.min(left, step.amount - direct));
    left -= extra;
    const covered = direct + extra;
    const done = step.amount ? covered >= step.amount : !!step.done;
    return { step, covered, done, late: !done && !!step.due && step.due < today && r.status !== 'cancelled' };
  });
}

export interface SettleLine { paymentId?: number; stepIndex?: number; amount?: number; method: PaymentMethod; file?: File; proofKey?: string; }
export interface RefundLine { paymentId: number; amount: number; }
export const needsProof = (method: string) => method === 'Chèque' || method === 'Virement';

export interface BoardList { code: string | null; id: number; title: string; color: string; }

export interface Registration {
  listId: number | null;
  steps: Step[] | null;
  archived: boolean;
  id: number; name: string; email: string; phone: string | null; service: string;
  languageLevel: string | null; message: string; status: RegistrationStatus;
  price: number | null; notes: { text: string; at: string }[] | null;
  payments: Payment[]; createdAt: string;
}
export interface SubmitRegistrationDto {
  name: string; email: string; phone?: string; service: string; languageLevel?: string; message: string;
}

const API = `${API_BASE}/registrations`;

@Injectable({ providedIn: 'root' })
export class EnrollmentsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly _list = signal<Registration[]>([]);
  readonly registrations = this._list.asReadonly();
  readonly error = signal('');

  readonly templates = signal<Template[]>([]);

  readonly lists = signal<BoardList[]>([]);

  /** Demandes en cours : un double clic n’envoie pas deux fois la même. */
  private readonly inFlight = new Map<string, Promise<boolean>>();

  private options() {
    return { headers: { Authorization: `Bearer ${this.auth.getToken()}` } };
  }
  private fail = (e: HttpErrorResponse) => {
    const message = e.status === 0 ? 'Connexion au serveur impossible. Vérifiez votre réseau.'
      : e.status === 401 ? 'Session expirée. Reconnectez-vous.'
      : e.status >= 500 ? 'Erreur du serveur. Réessayez.'
      : e.error?.message;
    this.error.set((Array.isArray(message) ? message.join(' · ') : message) || 'Action impossible. Réessayez.');
  };

  load(): void {
    this.error.set('');
    this.loadTemplates();
    this.loadLists();
    this.http.get<Registration[]>(API, this.options())
      .subscribe({ next: list => this._list.set(list.map(r => ({ ...r, payments: r.payments ?? [] }))), error: this.fail });
  }

  /** Pré-inscription publique, sans connexion. */
  submit(dto: SubmitRegistrationDto) {
    return this.http.post<{ id: number }>(API, dto);
  }

  loadLists(): void {
    this.http.get<BoardList[]>(`${API}/lists`, this.options())
      .subscribe({ next: l => this.lists.set(l), error: this.fail });
  }
  private changeLists(method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) {
    this.error.set('');
    this.http.request(method, `${API}/lists${path}`, { ...this.options(), body })
      .subscribe({ next: () => { this.loadLists(); if (method === 'delete') this.load(); }, error: this.fail });
  }
  addList(title: string, color: string) { this.changeLists('post', '', { title, color }); }
  updateList({ id, title, color }: Omit<BoardList, 'code'>) { this.changeLists('patch', `/${id}`, { title, color }); }
  removeList(id: number) { this.changeLists('delete', `/${id}`); }
  orderLists(ids: number[]) { this.changeLists('put', '/order', { ids }); }
  moveCard(id: number, listId: number | null) { return this.send('patch', `${id}/list`, { listId }); }
  settle(id: number, lines: SettleLine[]) { return this.send('post', `${id}/settle`, { lines }); }
  createTicket(dto: { name: string; email: string; phone?: string; service: string; listId: number }) {
    return this.http.post<Registration>(`${API}/tickets`, dto, this.options());
  }

  loadTemplates(): void {
    this.http.get<Template[]>(`${API}/templates`, this.options())
      .subscribe({ next: t => this.templates.set(t), error: this.fail });
  }
  saveTemplate(name: string, steps: Step[]) {
    this.error.set('');
    this.http.post(`${API}/templates`, { name, steps }, this.options())
      .subscribe({ next: () => this.loadTemplates(), error: this.fail });
  }
  removeTemplate(id: number) {
    this.http.delete(`${API}/templates/${id}`, this.options())
      .subscribe({ next: () => this.loadTemplates(), error: this.fail });
  }
  setWorkflow(id: number, steps: Step[]) { this.send('put', `${id}/workflow`, { steps }); }

  setStatus(id: number, status: RegistrationStatus, refund?: boolean, refunds?: RefundLine[]) {
    return this.send('patch', `${id}/status`, { status, refund, refunds });
  }
  setArchived(id: number, archived: boolean) { return this.http.patch<Registration>(`${API}/${id}/archive`, { archived }, this.options()); }
  addNote(id: number, text: string) { return this.send('post', `${id}/notes`, { text }); }
  /** Envoie une pièce jointe ; null si l’envoi échoue (le message est affiché). */
  private uploadProof(id: number, file: File): Promise<string | null> {
    this.error.set('');
    if (file.size > 4 * 1024 * 1024) { this.error.set('Image trop lourde : 4 Mo maximum.'); return Promise.resolve(null); }
    const body = new FormData();
    body.append('file', file);
    return new Promise(resolve => {
      this.http.post<{ proofKey: string }>(`${API}/${id}/proofs`, body, this.options()).subscribe({
        next: res => resolve(res.proofKey),
        error: (e: HttpErrorResponse) => { this.fail(e); resolve(null); },
      });
    });
  }
  /** Envoie les pièces jointes d’un encaissement avant de toucher au dossier. */
  async attachProofs(id: number, lines: SettleLine[]): Promise<SettleLine[] | null> {
    const ready: SettleLine[] = [];
    for (const { file, ...line } of lines) {
      if (!file) { ready.push(line); continue; }
      const proofKey = await this.uploadProof(id, file);
      if (!proofKey) return null;
      ready.push({ ...line, proofKey });
    }
    return ready;
  }

  private paying = false;
  /** La pièce jointe part d’abord : le paiement n’est jamais créé sans elle. */
  async addPayment(id: number, amount: number, method: PaymentMethod, stepIndex: number, file?: File): Promise<boolean> {
    if (this.paying) return false;
    this.paying = true;
    try {
      this.error.set('');
      const proofKey = file ? await this.uploadProof(id, file) : undefined;
      if (proofKey === null) return false;
      return await this.send('post', `${id}/payments`, { amount, method, stepIndex, proofKey });
    } finally {
      this.paying = false;
    }
  }
  addProof(id: number, paymentId: number, file: File) {
    this.error.set('');
    if (file.size > 4 * 1024 * 1024) { this.error.set('Image trop lourde : 4 Mo maximum.'); return; }
    const body = new FormData();
    body.append('file', file);
    this.http.post<Registration>(`${API}/${id}/payments/${paymentId}/proof`, body, this.options())
      .subscribe({ next: r => this.replace(r), error: this.fail });
  }
  openProof(id: number, paymentId: number) {
    const tab = window.open('', '_blank');
    this.http.get<{ url: string }>(`${API}/${id}/payments/${paymentId}/proof`, this.options()).subscribe({
      next: ({ url }) => { if (tab) tab.location.href = url; },
      error: e => { tab?.close(); this.fail(e); },
    });
  }
  private replace(u: Registration) {
    this._list.update(l => l.map(r => (r.id === u.id ? { ...u, payments: u.payments ?? [] } : r)));
  }
  setPaymentStatus(id: number, paymentId: number, status: PaymentStatus) {
    this.send('patch', `${id}/payments/${paymentId}/status`, { status });
  }

  /** Envoie tout de suite ; la promesse dit si le serveur a accepté, pour enchaîner les actions. */
  private send(method: 'post' | 'patch' | 'put', path: string, body: object): Promise<boolean> {
    const key = `${method} ${path} ${JSON.stringify(body)}`;
    const same = this.inFlight.get(key);
    if (same) return same;
    this.error.set('');
    const request = new Promise<boolean>(resolve => {
      this.http.request<Registration>(method, `${API}/${path}`, { ...this.options(), body }).subscribe({
        next: updated => { this.replace(updated); resolve(true); },
        error: (e: HttpErrorResponse) => { this.fail(e); resolve(false); },
      });
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, request);
    return request;
  }
}
