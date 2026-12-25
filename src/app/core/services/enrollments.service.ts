import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

export type RegistrationStatus =
  'pre_registered' | 'contacted' | 'awaiting_payment' | 'enrolled' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentMethod = 'Virement' | 'Carte' | 'Espèces';
export interface Payment { id: number; amount: number; method: PaymentMethod; status: PaymentStatus; createdAt: string; }
export interface Step { label: string; amount: number; due?: string; done?: boolean; }
export interface Template { id: number; name: string; steps: Step[]; }

/** Les paiements reçus couvrent les frais dans l'ordre du parcours. */
export function stepViews(r: Registration, steps: Step[] = r.steps ?? []) {
  let left = r.payments.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
  const today = new Date().toLocaleDateString('sv');
  return steps.map(step => {
    const covered = Math.min(left, step.amount);
    left -= covered;
    const done = step.amount ? covered === step.amount : !!step.done;
    return { step, covered, done, late: !done && !!step.due && step.due < today && r.status !== 'cancelled' };
  });
}

export interface Registration {
  steps: Step[] | null;
  id: number; name: string; email: string; phone: string | null; service: string;
  languageLevel: string | null; message: string; status: RegistrationStatus;
  price: number | null; notes: { text: string; at: string }[] | null;
  payments: Payment[]; createdAt: string;
}
export interface SubmitRegistrationDto {
  name: string; email: string; phone?: string; service: string; languageLevel?: string; message: string;
}

const API = `https://athir-api.vercel.app/api/registrations`;

@Injectable({ providedIn: 'root' })
export class EnrollmentsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly _list = signal<Registration[]>([]);
  readonly registrations = this._list.asReadonly();
  readonly error = signal('');

  readonly templates = signal<Template[]>([]);

  private options() {
    return { headers: { Authorization: `Bearer ${this.auth.getToken()}` } };
  }
  private fail = (e: HttpErrorResponse) => this.error.set(e.error?.message ?? 'Action impossible. Réessayez.');

  load(): void {
    this.error.set('');
    this.loadTemplates();
    this.http.get<Registration[]>(API, this.options())
      .subscribe({ next: list => this._list.set(list.map(r => ({ ...r, payments: r.payments ?? [] }))), error: this.fail });
  }

  /** Pré-inscription publique, sans connexion. */
  submit(dto: SubmitRegistrationDto) {
    return this.http.post<{ id: number }>(API, dto);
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

  setStatus(id: number, status: RegistrationStatus) { this.send('patch', `${id}/status`, { status }); }
  addNote(id: number, text: string) { this.send('post', `${id}/notes`, { text }); }
  addPayment(id: number, amount: number, method: PaymentMethod) { this.send('post', `${id}/payments`, { amount, method }); }
  setPaymentStatus(id: number, paymentId: number, status: PaymentStatus) {
    this.send('patch', `${id}/payments/${paymentId}/status`, { status });
  }

  private send(method: 'post' | 'patch' | 'put', path: string, body: object): void {
    this.error.set('');
    this.http.request<Registration>(method, `${API}/${path}`, { ...this.options(), body }).subscribe({
      next: updated => this._list.update(l => l.map(r => (r.id === updated.id ? { ...updated, payments: updated.payments ?? [] } : r))),
      error: this.fail,
    });
  }
}