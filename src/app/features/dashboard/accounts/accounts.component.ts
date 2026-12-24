import {
  Component, computed, ElementRef, EventEmitter, HostListener, NgZone, PLATFORM_ID, Input, Output,
  inject, OnDestroy, OnInit, signal, ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DatePipe, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  AccountsService, AccountFilter, Account, AccountRole,
  ClassPayload, Schedule, ScheduleMode, SchoolClass, Slot,
} from '../../../core/services/accounts.service';
import { AuthService } from '../../../core/services/auth.service';
import { isTypingTarget, MEETING_THEME, MeetIconComponent } from '../shared/meetings-shared';

type SortMode = 'name' | 'role' | 'recent';

type Section = 'accounts' | 'classes';
type AccountTab = AccountFilter | 'staff';
/** Une personne peut être inscrite dans plusieurs classes. */
type Member = Account & { classIds?: number[] };
/** Retombe sur l'ancien champ classId tant que le serveur ne renvoie pas classIds. */
const idsOf = (a: Member): number[] => a.classIds ?? (a.classId ? [a.classId] : []);
type Range = { start: string; end: string };
interface Draft {
  name: string; level: string; capacity: number; active: boolean;
  mode: ScheduleMode;
  days: number[];                  // jours cochés (modes à horaire commun)
  ranges: Range[];                 // horaire commun
  perDay: Partial<Record<number, Range[]>>; // mode jour par jour
  unit: 'day' | 'week'; interval: number;
  startDate: string; endDate: string; exceptions: string[];
  memberIds: number[];
}

const DAYS = [
  { id: 1, short: 'Lun', label: 'Lundi' }, { id: 2, short: 'Mar', label: 'Mardi' },
  { id: 3, short: 'Mer', label: 'Mercredi' }, { id: 4, short: 'Jeu', label: 'Jeudi' },
  { id: 5, short: 'Ven', label: 'Vendredi' }, { id: 6, short: 'Sam', label: 'Samedi' },
  { id: 7, short: 'Dim', label: 'Dimanche' },
];
const MODES: { id: ScheduleMode; label: string; hint: string }[] = [
  { id: 'weekly', label: 'Semaine globale', hint: 'Le même horaire sur les jours choisis' },
  { id: 'daily', label: 'Jour par jour', hint: 'Un horaire propre à chaque jour' },
  { id: 'evening', label: 'Cours du soir', hint: 'Début à partir de 17:00' },
  { id: 'weekend', label: 'Week-end', hint: 'Samedi et dimanche' },
  { id: 'periodic', label: 'Périodique', hint: 'Tous les N jours ou semaines' },
];
const PRESETS: Record<ScheduleMode, { days: number[]; ranges: Range[] }> = {
  weekly: { days: [1, 2, 3, 4, 5], ranges: [{ start: '08:00', end: '12:00' }] },
  daily: { days: [1], ranges: [{ start: '08:00', end: '12:00' }] },
  evening: { days: [1, 3], ranges: [{ start: '18:00', end: '20:00' }] },
  weekend: { days: [6], ranges: [{ start: '09:00', end: '13:00' }] },
  periodic: { days: [1], ranges: [{ start: '09:00', end: '11:00' }] },
};
const STEPS = ['Informations', 'Horaire', 'Membres', 'Récapitulatif'];

/** +216, 00216 et 216 désignent le même numéro tunisien (même règle que le serveur). */
const normalizePhone = (phone?: string | null) =>
  (phone ?? '').replace(/[\s.-]/g, '').replace(/^00/, '+').replace(/^\+?216(?=\d{8}$)/, '');
/** Délai entre deux rechargements automatiques. */
const REFRESH_MS = 30_000;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function emptyDraft(): Draft {
  return {
    name: '', level: '', capacity: 25, active: true, mode: 'weekly', ...structuredClone(PRESETS.weekly),
    perDay: {}, unit: 'week', interval: 2, startDate: '', endDate: '', exceptions: [], memberIds: [],
  };
}

function toSchedule(d: Draft): Schedule {
  const periodic = d.mode === 'periodic';
  let slots: Slot[];
  if (d.mode === 'daily') slots = DAYS.flatMap(day => (d.perDay[day.id] ?? []).map(r => ({ day: day.id, ...r })));
  else if (periodic && d.unit === 'day') slots = d.ranges.map(r => ({ day: 0, ...r }));
  else slots = [...d.days].sort().flatMap(day => d.ranges.map(r => ({ day, ...r })));
  return {
    mode: d.mode, slots,
    ...(periodic ? { unit: d.unit, interval: Number(d.interval) } : {}),
    ...(d.startDate ? { startDate: d.startDate } : {}),
    ...(d.endDate ? { endDate: d.endDate } : {}),
    ...(d.exceptions.length ? { exceptions: d.exceptions } : {}),
  };
}

/** Mêmes règles que le serveur, pour signaler l'erreur avant l'envoi. */
function scheduleError(s: Schedule): string {
  if (!s.slots.length) return 'Ajoutez au moins un créneau.';
  if (s.slots.some(x => !x.start || !x.end || x.start >= x.end)) return "L'heure de fin doit suivre l'heure de début.";
  if (s.mode === 'evening' && s.slots.some(x => x.start < '17:00')) return 'Les cours du soir commencent à partir de 17:00.';
  if (s.slots.some((x, i) => s.slots.some((o, j) => j > i && o.day === x.day && x.start < o.end && o.start < x.end))) return 'Deux créneaux se chevauchent.';
  if (s.mode === 'periodic' && (!s.startDate || !s.interval || s.interval < 1 || s.interval > 52)) return 'Indiquez une date de début et un intervalle entre 1 et 52.';
  if (s.startDate && s.endDate && s.endDate < s.startDate) return 'La date de fin précède la date de début.';
  return '';
}

/** Moyenne d'heures par semaine (les cours périodiques sont lissés). */
function weeklyHours(s: Schedule): number {
  const total = s.slots.reduce((sum, x) => sum + Math.max(0, minutes(x.end) - minutes(x.start)), 0) / 60;
  const factor = s.mode !== 'periodic' ? 1 : (s.unit === 'day' ? 7 : 1) / (s.interval || 1);
  return Math.round(total * factor * 10) / 10;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const csv = '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const SHORT_MONTHS = ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
const pad = (n: number) => String(n).padStart(2, '0');
/** Date locale au format AAAA-MM-JJ (sans décalage UTC). */
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const frDay = (iso: string) => iso.split('-').reverse().join('/');
const addMinutes = (time: string, delta: number) => {
  const total = Math.min(minutes(time) + delta, 23 * 60 + 55);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};
let pickerId = 0;

const isStaff = (role: string) => role === 'manager' || role === 'super_admin';

/** Onglet « Tous » = élèves + enseignants ; managers et super admins sont dans « Staff interne ». */
const inTab = (a: Account, tab: AccountTab) =>
  tab === 'all' ? !isStaff(a.role) : tab === 'staff' ? isStaff(a.role) : a.role === tab;

const CLASS_COLORS = ['#2f5fd0', '#d97a1f', '#15803d', '#9333ea', '#be185d', '#0e7490', '#b45309', '#4f46e5'];

const parseDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const weekDay = (d: Date) => (d.getDay() + 6) % 7 + 1; // 1 = lundi
const monday = (d: Date) => addDays(d, 1 - weekDay(d));
/** Nombre de jours calendaires entre deux dates, insensible à l'heure d'été. */
const dayGap = (a: Date, b: Date) =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);

/** Créneaux d'un horaire à une date donnée (début, fin, exceptions et périodicité compris). */
function slotsOn(s: Schedule, date: Date): Slot[] {
  const iso = isoDay(date);
  if ((s.startDate && iso < s.startDate.slice(0, 10)) || (s.endDate && iso > s.endDate.slice(0, 10))) return [];
  if (s.exceptions?.some(x => x.slice(0, 10) === iso)) return [];
  if (s.mode === 'periodic' && s.startDate) {
    const start = parseDay(s.startDate), every = s.interval || 1;
    if (s.unit === 'day') return dayGap(start, date) % every === 0 ? s.slots : [];
    // semaines comptées à partir de la semaine de la date de début
    if ((dayGap(monday(start), monday(date)) / 7) % every !== 0) return [];
  }
  return s.slots.filter(x => x.day === weekDay(date));
}

/** Première séance à partir d'une date, ou '' si l'horaire est terminé. */
function nextSession(s: Schedule, from: Date): string {
  const begin = s.startDate && parseDay(s.startDate) > from ? parseDay(s.startDate) : from;
  for (let i = 0; i < 800; i++) {
    const date = addDays(begin, i);
    if (slotsOn(s, date).length) return isoDay(date);
  }
  return '';
}

/** Vrai si les deux horaires se chevauchent au moins une fois dans l'année à venir. */
function schedulesClash(a: Schedule, b: Schedule): boolean {
  const today = new Date();
  for (let i = 0; i < 370; i++) {
    const date = addDays(today, i), first = slotsOn(a, date);
    if (first.length && slotsOn(b, date).some(y => first.some(x => x.start < y.end && y.start < x.end))) return true;
  }
  return false;
}

const frequency = (s: Schedule) => s.mode !== 'periodic' ? ''
  : s.unit === 'day' ? (s.interval === 1 ? 'Tous les jours' : `Tous les ${s.interval} jours`)
  : (s.interval === 1 ? 'Chaque semaine' : `Toutes les ${s.interval} semaines`);


const PICKER_STYLES = `
  :host { display: inline-block; }
  *, *::before, *::after { box-sizing: border-box; }
  button { margin: 0; padding: 0; font: inherit; cursor: pointer; }
  .field-btn { display: inline-flex; min-width: 84px; height: 30px; align-items: center; justify-content: center; padding: 0 10px; border: 1px solid var(--border, #dbe1ea); border-radius: 8px; background: var(--surface, #fff); color: var(--ink, #111e36); font-size: .74rem; font-weight: 650; font-variant-numeric: tabular-nums; }
  .field-btn:hover { border-color: var(--navy, #111e36); }
  button:focus-visible { outline: 2px solid var(--navy, #111e36); outline-offset: 2px; }
  /* position et marge explicites : un reset CSS global ne doit pas décaler la fenêtre */
  .pop { position: fixed; inset: 0; width: min(264px, calc(100vw - 24px)); height: fit-content; max-height: calc(100dvh - 24px); margin: auto; padding: 10px; overflow-y: auto; border: 1px solid var(--border, #dbe1ea); border-radius: 12px; background: var(--surface, #fff); color: var(--ink, #111e36); box-shadow: 0 16px 40px rgb(11 20 38 / 24%); }
  .pop::backdrop { background: rgb(11 20 38 / 28%); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: .74rem; font-weight: 750; }
  .clock { padding: 2px 8px; border-radius: 6px; background: var(--navy, #111e36); color: #fff; font-size: .9rem; font-variant-numeric: tabular-nums; }
  .grid { display: grid; gap: 2px; }
  .period { display: grid; grid-template-columns: 34px 1fr; align-items: center; gap: 4px; margin-top: 2px; }
  .period .label { margin: 0; }
  .cols-7 { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .grid span { color: var(--muted, #64748b); font-size: .66rem; text-align: center; }
  .grid button, .nav, .foot button { display: grid; min-width: 0; height: 26px; place-items: center; border: 0; border-radius: 6px; background: none; color: inherit; font-size: .68rem; font-variant-numeric: tabular-nums; }
  .grid.filled button { background: var(--navy-soft, #eef2f8); }
  .grid button:hover:not(:disabled), .nav:hover, .foot button:hover { box-shadow: inset 0 0 0 1px var(--navy, #111e36); }
  .grid button.on { background: var(--navy, #111e36); color: #fff; font-weight: 750; }
  .grid button.today { box-shadow: inset 0 0 0 1px var(--navy, #111e36); }
  .grid button:disabled { opacity: .28; cursor: not-allowed; }
  .nav { width: 26px; font-size: .95rem; }
  .label { margin: 6px 0 3px; color: var(--muted, #64748b); font-size: .6rem; font-weight: 650; }
  .foot { display: flex; justify-content: space-between; margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--border, #dbe1ea); }
  .foot button { padding: 0 10px; font-weight: 700; }
`;

@Component({
  selector: 'app-time-picker',
  standalone: true,
  template: `
    <button type="button" class="field-btn" [attr.popovertarget]="id" [attr.aria-label]="label">{{ value || '--:--' }}</button>
    <div #pop popover class="pop" [id]="id" role="dialog" [attr.aria-label]="label">
      <div class="head"><span>{{ label }}</span><span class="clock">{{ value || '--:--' }}</span></div>
      @for (period of periods; track period.label) {
        <div class="period">
          <span class="label">{{ period.label }}</span>
          <div class="grid cols-6 filled">
            @for (h of period.hours; track h) {
              <button type="button" [class.on]="value.slice(0, 2) === h" [disabled]="!!min && h + ':55' < min" (click)="setHour(h)">{{ h }}</button>
            }
          </div>
        </div>
      }
      <p class="label">Minutes</p>
      <div class="grid cols-6 filled">
        @for (m of minuteList; track m) {
          <button type="button" [class.on]="value.slice(3) === m" [disabled]="!!min && (value.slice(0, 2) || '08') + ':' + m < min" (click)="setMinute(m); pop.hidePopover()">{{ m }}</button>
        }
      </div>
      <div class="foot"><span></span><button type="button" (click)="pop.hidePopover()">Terminé</button></div>
    </div>
  `,
  styles: [PICKER_STYLES],
})
export class TimePickerComponent {
  @Input() value = '';
  @Input() label = 'Heure';
  /** Heure la plus tôt autorisée (HH:mm) */
  @Input() min = '';
  @Output() valueChange = new EventEmitter<string>();
  readonly id = `picker-${++pickerId}`;
  readonly periods = ['Nuit', 'Matin', 'Midi', 'Soir'].map((label, p) => ({
    label, hours: Array.from({ length: 6 }, (_, i) => pad(p * 6 + i)),
  }));
  readonly minuteList = Array.from({ length: 12 }, (_, i) => pad(i * 5));
  setHour(h: string): void {
    const next = `${h}:${this.value.slice(3) || '00'}`;
    this.emit(this.min && next < this.min ? this.min : next);
  }
  setMinute(m: string): void { this.emit(`${this.value.slice(0, 2) || '08'}:${m}`); }
  private emit(v: string): void { this.value = v; this.valueChange.emit(v); }
}

@Component({
  selector: 'app-date-picker',
  standalone: true,
  template: `
    <button type="button" class="field-btn" [attr.popovertarget]="id" [attr.aria-label]="label">{{ text }}</button>
    <div #pop popover class="pop" [id]="id" role="dialog" [attr.aria-label]="label">
      <div class="head">
        <button type="button" class="nav" (click)="shift(-1)" aria-label="Mois précédent">‹</button>
        <span>{{ title }}</span>
        <button type="button" class="nav" (click)="shift(1)" aria-label="Mois suivant">›</button>
      </div>
      <div class="grid cols-7">
        @for (d of weekdays; track d) { <span>{{ d }}</span> }
        @for (c of cells; track c.iso) {
          <button type="button" [style.grid-column-start]="c.column" [disabled]="!!min && c.iso < min"
            [class.on]="c.iso === value || marked.includes(c.iso)" [class.today]="c.iso === today"
            (click)="pick(c.iso); keepOpen || pop.hidePopover()">{{ c.day }}</button>
        }
      </div>
      <div class="foot">
        @if (value && !keepOpen) { <button type="button" (click)="pick(''); pop.hidePopover()">Effacer</button> } @else { <span></span> }
        <button type="button" (click)="pop.hidePopover()">Fermer</button>
      </div>
    </div>
  `,
  styles: [PICKER_STYLES],
})
export class DatePickerComponent {
  @Input() value = '';
  @Input() label = 'Date';
  @Input() placeholder = 'Choisir';
  @Input() min = '';
  @Input() marked: string[] = [];
  @Input() keepOpen = false;
  @Output() valueChange = new EventEmitter<string>();
  readonly id = `picker-${++pickerId}`;
  readonly weekdays = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
  readonly today = isoDay(new Date());
  private cursor?: Date;

  get text(): string { return this.value ? frDay(this.value) : this.placeholder; }
  private get month(): Date {
    if (this.cursor) return this.cursor;
    const [y, m] = (this.value || this.min || this.today).split('-').map(Number);
    return new Date(y, m - 1, 1);
  }
  get title(): string { return `${MONTHS[this.month.getMonth()]} ${this.month.getFullYear()}`; }
  get cells() {
    const y = this.month.getFullYear(), m = this.month.getMonth();
    return Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
      const date = new Date(y, m, i + 1);
      return { day: i + 1, iso: isoDay(date), column: i === 0 ? (date.getDay() + 6) % 7 + 1 : null };
    });
  }
  shift(delta: number): void { this.cursor = new Date(this.month.getFullYear(), this.month.getMonth() + delta, 1); }
  pick(iso: string): void { this.valueChange.emit(iso); }
}

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [MeetIconComponent, FormsModule, DatePipe, NgTemplateOutlet, TimePickerComponent, DatePickerComponent],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div class="heading-copy">
          <h1>{{ section() === 'accounts' ? 'Comptes' : 'Classes' }}</h1>
          <p>{{ section() === 'accounts' ? 'Gérez les étudiants et les enseignants de la plateforme.' : 'Composez les classes et planifiez leur semaine.' }}</p>
        </div>
        <div class="header-tools">
          <label class="search-box">
            <app-meet-icon name="search" />
            <input #search type="search" [value]="query()" (input)="setQuery($event)"
              [placeholder]="section() === 'accounts' ? 'Nom, email ou téléphone' : 'Rechercher par nom ou niveau'" aria-label="Rechercher" />
            @if (query()) {
              <button type="button" (click)="query.set('')" aria-label="Effacer"><app-meet-icon name="close" /></button>
            } @else { <kbd>/</kbd> }
          </label>
          @if (isManager()) {
            <button type="button" class="btn btn-primary" (click)="section() === 'accounts' ? openCreate() : openClassForm()">
              <app-meet-icon name="plus" /> {{ section() === 'accounts' ? 'Ajouter' : 'Nouvelle classe' }}
            </button>
          }
        </div>
      </header>

      @if (isManager()) {
        <div class="view-switch section-switch" role="group" aria-label="Section">
          <button type="button" [class.active]="section() === 'accounts'" (click)="setSection('accounts')">Comptes</button>
          <button type="button" [class.active]="section() === 'classes'" (click)="setSection('classes')">Classes ({{ svc.classes().length }})</button>
        </div>
      }

      @if (section() === 'accounts') {
      @if (isManager()) {
        <dl class="stats">
          <div><dt>Utilisateurs</dt><dd>{{ userStats().total }}</dd></div>
          <div><dt>Nouveaux sur 30 jours</dt><dd>{{ userStats().recent }}</dd></div>
          <div><dt>Élèves par enseignant</dt><dd>{{ userStats().ratio }}</dd></div>
        </dl>
        <div class="charts">
          <section class="chart-card" aria-label="Inscriptions par mois">
            <header>
              <h2>Inscriptions</h2>
              <div class="legend"><span class="students">Élèves</span><span class="teachers">Enseignants</span></div>
              <div class="view-switch" role="group" aria-label="Période">
                @for (n of [6, 12]; track n) { <button type="button" [class.active]="chartRange() === n" (click)="chartRange.set(n)">{{ n }} mois</button> }
              </div>
            </header>
            <div class="plot">
              <div class="axis" aria-hidden="true"><span>{{ userStats().axisMax }}</span><span>{{ userStats().axisMax / 2 }}</span><span>0</span></div>
              <div class="bars">
                @for (m of userStats().months; track m.key) {
                  <div class="col" [title]="m.title" [attr.aria-label]="m.title" role="img">
                    <div class="stack">
                      @if (m.total) { <b>{{ m.total }}</b> }
                      @if (m.teacher) { <i class="teachers" [style.height.%]="m.teacherPct"></i> }
                      @if (m.student) { <i class="students" [style.height.%]="m.studentPct"></i> }
                    </div>
                    <span>{{ m.label }}</span>
                  </div>
                }
              </div>
            </div>
          </section>
          <section class="chart-card" aria-label="Répartition et profils">
            <header><h2>Répartition et profils</h2></header>
            <div class="split">
              <div class="donut" [style.--p]="userStats().studentPct" role="img" [attr.aria-label]="userStats().student + ' élèves, ' + userStats().teacher + ' enseignants'">
                <strong>{{ userStats().total }}</strong>
              </div>
              <div class="legend column"><span class="students">{{ userStats().student }} élèves</span><span class="teachers">{{ userStats().teacher }} enseignants</span></div>
            </div>
            @for (g of userStats().gauges; track g.id) {
              <button type="button" class="gauge" (click)="showMissing(g.id)" [title]="'Voir : ' + g.missingLabel">
                <span>{{ g.label }}</span><span class="track"><i [style.width.%]="g.pct"></i></span><b>{{ g.pct }} %</b>
              </button>
            }
          </section>
        </div>
      }
      @if (selected().length) {
        <div class="bulk" role="region" aria-label="Actions groupées">
          <strong>{{ selected().length }} sélectionné(s)</strong>
          <button type="button" class="chip" (click)="selected.set(allVisibleIds())">Tout sélectionner</button>
          <select (change)="bulkAssign($event)" [disabled]="bulkBusy()" aria-label="Affecter à une classe">
            <option value="">Affecter à une classe</option>
            @for (c of sortedClasses(); track c.id) { @if (c.active) { <option [value]="c.id">{{ c.name }}</option> } }
          </select>
          <button type="button" class="chip" (click)="copyPhones()">Copier les numéros</button>
          <button type="button" class="chip" (click)="selected.set([])">Annuler la sélection</button>
        </div>
      }
      <div class="tools-row">
        <div class="tabs" role="group">
          @for (f of filters; track f.id) {
            @if (f.id !== 'staff' || isSuperAdmin()) {
            <button type="button" [class.active]="roleFilter() === f.id" [class.staff-tab]="f.id === 'staff'" [attr.aria-pressed]="roleFilter() === f.id" (click)="setTab(f.id)">
              {{ f.label }} <span>{{ roleCounts()[f.id] }}</span>
            </button>
            }
          }
        </div>
        <div class="view-tools">
          <button type="button" class="chip" [class.active]="inactiveOnly()" (click)="inactiveOnly.set(!inactiveOnly())">
            Inactifs ({{ inactiveCount() }})
          </button>
          @if (isManager() && roleFilter() !== 'staff') {
            <select (change)="setClassFilter($event)" aria-label="Filtrer par classe">
              <option value="all" [selected]="classFilter() === 'all'">Toutes les classes</option>
              <option value="none" [selected]="classFilter() === 'none'">Sans classe</option>
              @for (c of sortedClasses(); track c.id) { <option [value]="c.id" [selected]="classFilter() === c.id">{{ c.name }}</option> }
            </select>
          }
          <select (change)="setSort($event)" aria-label="Trier">
            <option value="name" [selected]="sort() === 'name'">Trier : nom</option>
            <option value="role" [selected]="sort() === 'role'">Trier : rôle</option>
            <option value="recent" [selected]="sort() === 'recent'">Trier : plus récents</option>
          </select>
          @if (isManager()) {
            <button type="button" class="chip" (click)="exportCsv()" [disabled]="!filtered().length">Exporter CSV</button>
          }
        </div>
      </div>

      @if (svc.loading() && !svc.accounts().length) { <p class="results" role="status">Chargement…</p> }
      @if (svc.error()) { <p class="error-banner" role="alert">{{ svc.error() }}</p> }

      <div class="content">
        <section class="list-section" aria-label="Liste des comptes">
          @if (isFiltered()) {
            <p class="results" role="status">
              {{ filtered().length }} résultat(s)
              <button type="button" (click)="resetFilters()">Tout afficher</button>
            </p>
          }
          <div class="accounts-list is-list">
            @if (filtered().length) {
              <div class="list-head" aria-hidden="true">
                <span>Nom</span><span>Contact</span><span>{{ roleFilter() === 'staff' ? 'Équipe' : 'Classe' }}</span><span>Inscrit le</span><span>Actions</span>
              </div>
            }
            @for (a of filtered(); track a.id) {
              <article [class]="'account-card role-' + a.role" [class.inactive]="!a.isActive"
                [class.is-open]="profileId() === a.id" [class.is-checked]="selected().includes(a.id)">
                <div class="who">
                  @if (isManager() && !isStaff(a.role)) {
                    <input type="checkbox" class="pick" [checked]="selected().includes(a.id)" (change)="toggleSelected(a.id)" [attr.aria-label]="'Sélectionner ' + a.name" />
                  } @else { <span class="pick-space"></span> }
                  <span class="avatar-wrap">
                    <span class="avatar" aria-hidden="true">{{ a.avatar }}</span>
                    <span class="status-dot" [class.active]="a.isActive"></span>
                  </span>
                  <div class="identity">
                    <h3 [title]="a.name">{{ a.name }}</h3>
                    <div class="badges">
                      <span [class]="'badge ' + a.role">{{ roleLabel(a.role) }}</span>
                      @if (!a.isActive) { <span class="badge inactive"><i></i>Inactif</span> }
                    </div>
                  </div>
                </div>
                <div class="contact">
                  <button type="button" class="mail" (click)="copyEmail(a.email)" [title]="'Copier ' + a.email">
                    <span>{{ a.email }}</span><app-meet-icon name="copy" />
                  </button>
                  @if (a.phone) { <a class="mail" [href]="'tel:' + a.phone">{{ a.phone }}</a> }
                  @else { <span class="muted">Sans téléphone</span> }
                </div>
                <div class="klass">
                  @if (isStaff(a.role)) { <span class="tag">Staff interne</span> }
                  @else if (isManager()) {
                    @for (name of classNames(a).slice(0, 2); track $index) { <span class="tag">{{ name }}</span> }
                    @empty { <span class="tag none">Sans classe</span> }
                    @if (classNames(a).length > 2) { <span class="tag" [title]="classNames(a).join(', ')">+{{ classNames(a).length - 2 }}</span> }
                  }
                </div>
                <div class="joined"><app-meet-icon name="calendar" />{{ a.createdAt | date:'d MMM yyyy' }}</div>
                <div class="actions">
                  <button type="button" class="btn btn-outline" (click)="toggleProfile(a.id)">Profil</button>
                  @if (canManage(a)) {
                    <button type="button" class="btn btn-soft" (click)="openEdit(a)" title="Modifier" aria-label="Modifier"><app-meet-icon name="pen" /></button>
                    @if (!isSelf(a)) {
                    <button type="button" class="btn" [class.btn-danger-soft]="a.isActive" [class.btn-soft]="!a.isActive" (click)="pendingToggle.set(a)">
                      {{ a.isActive ? 'Désactiver' : 'Réactiver' }}
                    </button>
                    }
                  }
                </div>
              </article>
            } @empty {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucun compte trouvé</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser</button>
              </div>
            }
          </div>
        </section>

        <aside class="rail" aria-label="Résumé">
          <section class="spotlight">
            <span class="spot-tag live">Comptes actifs</span>
            <h2 style="color:rgba(255, 255, 255, 0.7)" >{{ activeCount() }} sur {{ svc.accounts().length }}</h2>
            <p>{{ roleCounts().student }} étudiant(s) · {{ roleCounts().teacher }} enseignant(s)@if (isSuperAdmin()) { · {{ roleCounts().staff }} staff }</p>
            <span class="meter"><i [style.width.%]="activePct()"></i></span>
            <button type="button" class="btn" (click)="resetFilters()">Voir tous</button>
          </section>
          <section class="panel">
            <h2>Comptes inactifs</h2>
            @for (a of inactiveAccounts(); track a.id) {
              <button type="button" class="mini-link" (click)="toggleProfile(a.id)">
                <i></i><span><strong>{{ a.name }}</strong><small>{{ roleLabel(a.role) }}</small></span>
              </button>
            } @empty { <p>Tous les comptes sont actifs.</p> }
          </section>
          <section class="panel shortcuts">
            <h2>Raccourcis</h2>
            <div><span>Rechercher</span><kbd>/</kbd></div>
            @if (isManager()) { <div><span>Ajouter</span><kbd>N</kbd></div> }
            <div><span>Fermer</span><kbd>Échap</kbd></div>
          </section>
        </aside>
      </div>
      } @else {
        <dl class="stats">
          <div><dt>Classes actives</dt><dd>{{ stats().active }}<small> sur {{ svc.classes().length }}</small></dd></div>
          <div><dt>Remplissage</dt><dd>{{ stats().fill }} %<small> {{ stats().seated }} / {{ stats().seats }} places</small></dd></div>
          <div><dt>Heures par semaine</dt><dd>{{ stats().hours }} h</dd></div>
          <div><dt>Sans enseignant</dt><dd [class.warn]="stats().noTeacher">{{ stats().noTeacher }}</dd></div>
          <div><dt>Élèves sans classe</dt><dd><button type="button" (click)="showUnassigned('student')">{{ stats().freeStudents }}</button></dd></div>
          <div><dt>Enseignants sans classe</dt><dd><button type="button" (click)="showUnassigned('teacher')">{{ stats().freeTeachers }}</button></dd></div>
        </dl>
        <div class="class-toolbar">
          <div class="view-switch layout-switch class-switch" role="group" aria-label="Affichage des classes">
            <button type="button" [class.active]="!planning()" [attr.aria-pressed]="!planning()" (click)="planning.set(false)"><app-meet-icon name="list" /> Liste des classes</button>
            <button type="button" [class.active]="planning()" [attr.aria-pressed]="planning()" (click)="planning.set(true)"><app-meet-icon name="calendar" /> Planning de la semaine</button>
          </div>
          <div class="class-tools">
            <select (change)="setLevel($event)" aria-label="Niveau">
              <option value="">Tous les niveaux</option>
              @for (l of levels(); track l) { <option [value]="l" [selected]="levelFilter() === l">{{ l }}</option> }
            </select>
            <button type="button" class="chip" (click)="exportClasses()" [disabled]="!visibleClasses().length">Exporter CSV</button>
          </div>
        </div>
        @if (planning()) {
            <section class="planning" aria-label="Planning de la semaine">
              <div class="week-nav">
                <button type="button" class="chip" (click)="weekOffset.set(weekOffset() - 1)" aria-label="Semaine précédente">‹</button>
                <strong aria-live="polite">{{ agenda().title }}</strong>
                <button type="button" class="chip" (click)="weekOffset.set(weekOffset() + 1)" aria-label="Semaine suivante">›</button>
                @if (weekOffset() !== 0) { <button type="button" class="chip" (click)="weekOffset.set(0)">Cette semaine</button> }
                <span>{{ agenda().count }} séance(s)</span>
              </div>

              <div class="periodic">
                <h3>Classes périodiques ({{ periodicClasses().length }})</h3>
                <div class="periodic-list">
                  @for (p of periodicClasses(); track p.id) {
                    <article [style.--c]="p.color">
                      <button type="button" class="periodic-name" (click)="detailId.set(p.id)"><b>{{ p.name }}</b><small>{{ p.frequency }} · {{ p.time }}</small></button>
                      @if (p.next) {
                        <button type="button" class="chip" (click)="goToWeek(p.next)" title="Afficher cette semaine">Prochaine : {{ p.next | date:'d/MM/yyyy' }}</button>
                      } @else { <small class="ended">Terminée</small> }
                    </article>
                  } @empty { <p>Aucune classe périodique active avec ces filtres.</p> }
                </div>
              </div>

              <ol class="agenda">
                @for (day of agenda().days; track day.iso) {
                  <li [class.today]="day.today" [class.free]="!day.events.length">
                    <div class="agenda-date"><small>{{ day.label }}</small><b>{{ day.num }}</b></div>
                    <div class="agenda-events">
                      @for (e of day.events; track $index) {
                        <button type="button" class="agenda-card" [style.--c]="e.color" (click)="detailId.set(e.id)">
                          <span class="agenda-time"><b>{{ e.start }}</b><small>{{ e.end }}</small></span>
                          <span class="agenda-info">
                            <b>{{ e.name }}</b>
                            <small>{{ e.level }} · {{ e.students }} élève(s)</small>
                            <small [class.warn]="!e.teachers">{{ e.teachers || 'Sans enseignant' }}</small>
                            @if (e.frequency) { <em>↻ {{ e.frequency }}</em> }
                          </span>
                        </button>
                      } @empty { <p>Aucun cours</p> }
                    </div>
                  </li>
                }
              </ol>
            </section>
        } @else {
        <div class="class-list">
          @for (c of visibleClasses(); track c.id) {
            <article class="class-row" [class.inactive]="!c.active" [style.--c]="classColors().get(c.id)">
              <div class="class-name">
                <div class="title-line">
                  <h3 [title]="c.name">{{ c.name }}</h3>
                  @if (!c.active) { <span class="badge inactive">Archivée</span> }
                </div>
                <small>{{ c.level }} · {{ modeLabel(c.schedule) }}</small>
              </div>
              <div class="class-time">
                <div class="dots" role="img" [attr.aria-label]="slotLines(c.schedule).join(' ; ')" [title]="slotLines(c.schedule).join('\n')">
                  @for (d of days; track d.id) { <i [class.on]="hasDay(c.schedule, d.id)">{{ d.short[0] }}</i> }
                </div>
                <small>{{ timeSummary(c.schedule) }} · {{ hours(c.schedule) }} h/sem.</small>
              </div>
              <div class="class-fill">
                <small><b>{{ membersOf(c.id, 'student').length }}</b> / {{ c.capacity }} élèves</small>
                <span class="track"><i [style.width.%]="fillPct(c)"></i></span>
              </div>
              <div class="class-teachers">
                @if (names(c.id, 'teacher'); as teachers) { <small [title]="teachers">{{ teachers }}</small> }
                @else { <small class="warn">Sans enseignant</small> }
              </div>
              <div class="actions">
                <button type="button" class="btn btn-outline" (click)="detailId.set(c.id)">Détails</button>
                <button type="button" class="btn btn-soft" (click)="openClassForm(c)" title="Modifier" aria-label="Modifier"><app-meet-icon name="pen" /></button>
                <button type="button" class="btn btn-soft" (click)="openClassForm(c, true)" title="Dupliquer" aria-label="Dupliquer"><app-meet-icon name="copy" /></button>
                <button type="button" class="btn btn-danger-soft" (click)="pendingDelete.set(c)" >Supprimer</button>
              </div>
            </article>
          } @empty {
            <div class="empty-state">
              <h3>Aucune classe à afficher</h3>
              <p>Créez une classe ou modifiez la recherche.</p>
              <button type="button" class="btn btn-soft" (click)="openClassForm()">Nouvelle classe</button>
            </div>
          }
        </div>
        }
      }
    </main>

    @if (detail(); as c) {
      <div class="modal-backdrop" (click)="detailId.set(null)">
        <section class="modal narrow" role="dialog" aria-modal="true" aria-label="Détails de la classe" (click)="$event.stopPropagation()">
          <header class="modal-head">
            <h2>Détails de la classe</h2>
            <button type="button" class="icon" (click)="detailId.set(null)" aria-label="Fermer"><app-meet-icon name="close" /></button>
          </header>
          <div class="modal-body">
            <ng-container *ngTemplateOutlet="recapView; context: { $implicit: recap(c, membersOf(c.id)) }" />
            @if (isSuperAdmin()) {
              <dl class="profile-data">
                <div><dt>Créé par</dt><dd>{{ c.createdBy?.name ?? 'Non renseigné' }}</dd></div>
                <div><dt>Modifié par</dt><dd>@if (c.updatedBy) { {{ c.updatedBy.name }} · {{ c.updatedAt | date:'d MMM yyyy, HH:mm' }} } @else { Jamais modifié }</dd></div>
              </dl>
            }
          </div>
          <footer class="modal-foot">
            <button type="button" class="btn btn-outline" (click)="detailId.set(null)">Fermer</button>
            <button type="button" class="btn btn-primary" (click)="detailId.set(null); openClassForm(c)">Modifier</button>
          </footer>
        </section>
      </div>
    }

    @if (pendingDelete(); as c) {
      <div class="backdrop" (click)="pendingDelete.set(null)">
        <section class="dialog" role="alertdialog" aria-modal="true" aria-label="Supprimer la classe" (click)="$event.stopPropagation()">
          <h2>Supprimer la classe {{ c.name }} ?</h2>
          <p>Son horaire sera perdu. {{ membersOf(c.id).length }} membre(s) seront retirés de cette classe. Leurs autres classes sont conservées.</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingDelete.set(null)">Annuler</button>
            <button type="button" class="btn btn-danger" (click)="deleteConfirmed()">Supprimer la classe</button>
          </div>
        </section>
      </div>
    }

    @if (draft(); as d) {
      <div class="modal-backdrop">
        <section class="modal" role="dialog" aria-modal="true" aria-label="Formulaire de classe">
          <aside class="modal-side">
            <div class="side-title">
              <strong>{{ editingId() === null ? 'Nouvelle classe' : 'Modifier la classe' }}</strong>
              <small>{{ d.name || 'Sans nom' }}@if (d.level) { · {{ d.level }} }</small>
            </div>
            <ol class="steps-nav">
              @for (label of steps; track label; let i = $index) {
                <li [class.done]="i < step()" [class.current]="i === step()">
                  <button type="button" [disabled]="i > step()" [attr.aria-current]="i === step() ? 'step' : null" (click)="step.set(i)"><b>{{ i < step() ? '✓' : i + 1 }}</b><span>{{ label }}</span></button>
                </li>
              }
            </ol>
          </aside>

          <div class="modal-main">
            <header class="modal-head">
              <h2>{{ steps[step()] }}</h2>
              <button type="button" class="icon" (click)="draft.set(null)" aria-label="Fermer"><app-meet-icon name="close" /></button>
            </header>

            <div class="modal-body">
          @switch (step()) {
            @case (0) {
              <div class="info-grid">
              <div class="field wide-field"><label for="c-name">Nom de la classe</label>
                <input id="c-name" [value]="d.name" (input)="patch({ name: text($event) })" placeholder="7ème A" /></div>
              <div class="field"><label for="c-level">Niveau</label>
                <input id="c-level" list="levels" [value]="d.level" (input)="patch({ level: text($event) })" placeholder="7ème année" />
                <datalist id="levels">@for (l of levels(); track l) { <option [value]="l"></option> }</datalist></div>
              <div class="field"><label for="c-cap">Capacité (élèves)</label>
                <input id="c-cap" type="number" min="1" max="500" [value]="d.capacity" (input)="patch({ capacity: +text($event) })" /></div>
              <label class="check"><input type="checkbox" [checked]="d.active" (change)="patch({ active: !d.active })" /> Classe active</label>
              </div>
            }
            @case (1) {
              <div class="modes" role="radiogroup" aria-label="Mode d'horaire">
                @for (m of modes; track m.id) {
                  <button type="button" role="radio" [attr.aria-checked]="d.mode === m.id" [class.active]="d.mode === m.id" (click)="setMode(m.id)">
                    <strong>{{ m.label }}</strong><small>{{ m.hint }}</small>
                  </button>
                }
              </div>

              @if (d.mode === 'periodic') {
                <div class="range">
                  <span>Tous les</span>
                  <input type="number" min="1" max="52" [value]="d.interval" (input)="patch({ interval: +text($event) })" aria-label="Intervalle" />
                  <select (change)="setUnit($event)" aria-label="Unité">
                    <option value="day" [selected]="d.unit === 'day'">jour(s)</option>
                    <option value="week" [selected]="d.unit === 'week'">semaine(s)</option>
                  </select>
                </div>
              }

              @if (d.mode === 'daily') {
                @for (day of days; track day.id) {
                  <div class="day-row">
                    <strong>{{ day.label }}</strong>
                    <div>
                      @for (r of d.perDay[day.id] ?? []; track i; let i = $index) {
                        <div class="range">
                          <app-time-picker label="Début" [value]="r.start" (valueChange)="setRange(day.id, i, 'start', $event)" />
                          <app-time-picker label="Fin" [min]="after(r.start)" [value]="r.end" (valueChange)="setRange(day.id, i, 'end', $event)" />
                          @for (d2 of durations; track d2.value) { <button type="button" class="chip" [class.on]="lasts(r, d2.value)" (click)="setDuration(day.id, i, d2.value)">{{ d2.label }}</button> }
                          <button type="button" class="icon" (click)="removeRange(day.id, i)" aria-label="Retirer"><app-meet-icon name="close" /></button>
                        </div>
                      }
                      <button type="button" class="chip" (click)="addRange(day.id)">Ajouter un créneau</button>
                    </div>
                  </div>
                }
              } @else {
                @if (d.mode !== 'periodic' || d.unit === 'week') {
                  <div class="day-chips" role="group" aria-label="Jours">
                    @for (day of daysFor(d.mode); track day.id) {
                      <button type="button" class="chip" [class.on]="d.days.includes(day.id)" [attr.aria-pressed]="d.days.includes(day.id)" (click)="toggleDay(day.id)">{{ day.short }}</button>
                    }
                  </div>
                }
                @for (r of d.ranges; track i; let i = $index) {
                  <div class="range">
                    <app-time-picker label="Début" [min]="d.mode === 'evening' ? '17:00' : ''" [value]="r.start" (valueChange)="setRange(null, i, 'start', $event)" />
                    <app-time-picker label="Fin" [min]="after(r.start)" [value]="r.end" (valueChange)="setRange(null, i, 'end', $event)" />
                          @for (d2 of durations; track d2.value) { <button type="button" class="chip" [class.on]="lasts(r, d2.value)" (click)="setDuration(null, i, d2.value)">{{ d2.label }}</button> }
                    @if (d.ranges.length > 1) { <button type="button" class="icon" (click)="removeRange(null, i)" aria-label="Retirer"><app-meet-icon name="close" /></button> }
                  </div>
                }
                <button type="button" class="chip" (click)="addRange(null)">Ajouter un créneau</button>
              }

              <div class="range dates">
                <div><span>Début</span><app-date-picker label="Date de début" [value]="d.startDate" (valueChange)="patch({ startDate: $event })" /></div>
                <div><span>Fin</span><app-date-picker label="Date de fin" [min]="d.startDate" [value]="d.endDate" (valueChange)="patch({ endDate: $event })" /></div>
                <div><span>Jours sans cours</span><app-date-picker label="Jours sans cours" placeholder="Ajouter" [keepOpen]="true" [min]="d.startDate" [marked]="d.exceptions" (valueChange)="toggleException($event)" /></div>
              </div>
              <div class="day-chips">
                @for (x of d.exceptions; track x) { <button type="button" class="chip" (click)="removeException(x)">{{ day(x) }} <app-meet-icon name="close" /></button> }
              </div>
            }
            @case (2) {
              <div class="member-tabs" role="tablist" aria-label="Type de membre">
                <button type="button" role="tab" [attr.aria-selected]="memberTab() === 'student'" [class.active]="memberTab() === 'student'" (click)="setMemberTab('student')">
                  Élèves <span [class.over]="draftStudents() > d.capacity">{{ draftStudents() }} / {{ d.capacity }}</span>
                </button>
                <button type="button" role="tab" [attr.aria-selected]="memberTab() === 'teacher'" [class.active]="memberTab() === 'teacher'" (click)="setMemberTab('teacher')">
                  Enseignants <span>{{ d.memberIds.length - draftStudents() }}</span>
                </button>
              </div>

              <div class="transfer">
                <div class="pane">
                  <input class="member-search" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="true" aria-controls="member-options"
                    [attr.aria-activedescendant]="suggestions()[activeOption()] ? 'opt-' + suggestions()[activeOption()].id : null"
                    [attr.aria-label]="memberTab() === 'student' ? 'Chercher un élève' : 'Chercher un enseignant'"
                    [placeholder]="memberTab() === 'student' ? 'Chercher un élève…' : 'Chercher un enseignant…'"
                    [value]="memberQuery()" (input)="searchMember($event)" (keydown)="comboKey($event)" />
                  <ul class="pane-list" id="member-options" role="listbox">
                    @for (a of suggestions(); track a.id; let i = $index) {
                      <li role="presentation">
                        <button type="button" role="option" class="person-row" [id]="'opt-' + a.id" [attr.aria-selected]="i === activeOption()"
                          [class.active]="i === activeOption()" [disabled]="classFull()" (click)="addMember(a.id)">
                          <span class="avatar small">{{ a.avatar }}</span>
                          <span class="who-lines"><b>{{ a.name }}</b><small>{{ a.email }}</small></span>
                          @if (!a.isActive) { <span class="badge inactive">Inactif</span> }
                          @if (clashNames(a)) { <span class="badge inactive" [title]="'Conflit d’horaire avec ' + clashNames(a)">Conflit</span> }
                          @else if (otherClasses(a)) { <span class="badge moved" [title]="otherClasses(a)">{{ otherClasses(a) }}</span> }
                          <span class="plus" aria-hidden="true">+</span>
                        </button>
                      </li>
                    } @empty { <li class="none">Aucun résultat.</li> }
                  </ul>
                </div>
                <div class="pane">
                  <p class="pane-title">Dans la classe ({{ picked().length }})</p>
                  <ul class="pane-list">
                    @for (a of picked(); track a.id) {
                      <li class="person-row">
                        <span class="avatar small">{{ a.avatar }}</span>
                        <span class="who-lines"><b>{{ a.name }}</b>
                          @if (clashNames(a)) { <small class="clash">Conflit d’horaire avec {{ clashNames(a) }}</small> }
                          @else { <small>{{ otherClasses(a) ? 'Aussi dans ' + otherClasses(a) : a.email }}</small> }</span>
                        <button type="button" class="icon" (click)="toggleMember(a.id)" [attr.aria-label]="'Retirer ' + a.name"><app-meet-icon name="close" /></button>
                      </li>
                    } @empty { <li class="none">Cliquez sur une personne pour l'ajouter.</li> }
                  </ul>
                </div>
              </div>
              @if (classFull()) { <p class="field-error">La classe est complète. Retirez un élève ou augmentez la capacité.</p> }
            }
            @case (3) {
              <ng-container *ngTemplateOutlet="recapView; context: { $implicit: draftRecap() }" />
            }
          }

          @if (step() === 1 && preview(); as s) {
            @if (s.unit !== 'day') {
              <div class="week" aria-label="Aperçu de la semaine">
                @for (row of week(s.slots); track row.label) {
                  <div class="week-row"><span>{{ row.label }}</span><div>
                    @for (b of row.blocks; track $index) { <i [style.left.%]="b.left" [style.width.%]="b.width" [title]="b.title"></i> }
                  </div></div>
                }
                <div class="week-scale"><span>00:00</span><span>12:00</span><span>24:00</span></div>
              </div>
            }
          }

            </div>

            <footer class="modal-foot">
              <div class="messages">
                @if (stepError()) { <p class="field-error" role="status">{{ stepError() }}</p> }
                @if (formError()) { <p class="field-error" role="alert">{{ formError() }}</p> }
              </div>
              <button type="button" class="btn btn-outline" (click)="draft.set(null)">Annuler</button>
              @if (step() > 0) { <button type="button" class="btn btn-soft" (click)="step.set(step() - 1)">Retour</button> }
              @if (step() < 3) {
                <button type="button" class="btn btn-primary" [disabled]="!!stepError()" (click)="step.set(step() + 1)">Continuer</button>
              } @else {
                <button type="button" class="btn btn-primary" [disabled]="formBusy()" (click)="submitClass()">
                  {{ formBusy() ? 'Enregistrement…' : (editingId() === null ? 'Créer la classe' : 'Enregistrer') }}
                </button>
              }
            </footer>
          </div>
        </section>
      </div>
    }

    @if (profile(); as p) {
      <div class="modal-backdrop profile-layer" (click)="profileId.set(null)">
        <section class="modal narrow profile-modal" role="dialog" aria-modal="true" [attr.aria-label]="'Profil de ' + p.name" (click)="$event.stopPropagation()">
          <header class="profile-hero">
            <span class="avatar big">{{ p.avatar }}</span>
            <div class="profile-id">
              <h2>{{ p.name }}</h2>
              <div class="badges">
                <span [class]="'badge ' + p.role">{{ roleLabel(p.role) }}</span>
                <span [class]="'badge ' + (p.isActive ? 'live' : 'inactive')"><i></i>{{ p.isActive ? 'Actif' : 'Inactif' }}</span>
              </div>
            </div>
            <button type="button" class="icon" (click)="profileId.set(null)" aria-label="Fermer"><app-meet-icon name="close" /></button>
          </header>

          <div class="modal-body">
            <div class="contact-actions" role="group" aria-label="Contacter">
              @if (canPhone(p.phone)) {
                <a class="contact-btn" [href]="'tel:' + p.phone"><strong>Appeler</strong><small>{{ p.phone }}</small></a>
                <a class="contact-btn whatsapp" [href]="whatsapp(p.phone!)" target="_blank" rel="noopener"><strong>WhatsApp</strong><small>Ouvrir la discussion</small></a>
              } @else {
                <button type="button" class="contact-btn" disabled><strong>Appeler</strong><small>{{ phoneIssue(p.phone) }}</small></button>
                <button type="button" class="contact-btn whatsapp" disabled><strong>WhatsApp</strong><small>{{ phoneIssue(p.phone) }}</small></button>
              }
              @if (canEmail(p.email)) {
                <a class="contact-btn" [href]="'mailto:' + p.email"><strong>Email</strong><small>Écrire un message</small></a>
              } @else {
                <button type="button" class="contact-btn" disabled><strong>Email</strong><small>Adresse indisponible</small></button>
              }
            </div>

            <dl class="profile-data">
              <div>
                <dt>Email</dt>
                <dd>{{ p.email || 'Non renseigné' }}
                  @if (canEmail(p.email)) { <button type="button" class="icon" (click)="copyEmail(p.email)" aria-label="Copier l'email"><app-meet-icon name="copy" /></button> }
                </dd>
              </div>
              <div><dt>Téléphone</dt><dd>{{ p.phone || 'Non renseigné' }}</dd></div>
              <div><dt>Inscrit le</dt><dd>{{ p.createdAt | date:'d MMM yyyy' }}</dd></div>
              @if (isSuperAdmin()) {
                <div><dt>Créé par</dt><dd>{{ p.createdBy?.name ?? 'Non renseigné' }}</dd></div>
                <div><dt>Modifié par</dt><dd>@if (p.updatedBy) { {{ p.updatedBy.name }} · {{ p.updatedAt | date:'d MMM yyyy, HH:mm' }} } @else { Jamais modifié }</dd></div>
              }
              @if (isManager() && !isStaff(p.role)) {
                <div><dt>Classes</dt><dd class="chips">@for (name of classNames(p); track $index) { <span class="tag">{{ name }}</span> } @empty { Sans classe }</dd></div>
              }
            </dl>
          </div>

          <footer class="modal-foot">
            @if (canManage(p) && !isSelf(p)) {
              <button type="button" class="btn foot-start" [class.btn-danger-soft]="p.isActive" [class.btn-soft]="!p.isActive" (click)="pendingToggle.set(p)">
                {{ p.isActive ? 'Désactiver' : 'Réactiver' }}
              </button>
            }
            <button type="button" class="btn btn-outline" (click)="profileId.set(null)">Fermer</button>
            @if (canManage(p)) {
              <button type="button" class="btn btn-primary" (click)="openEdit(p); profileId.set(null)"><app-meet-icon name="pen" /> Modifier</button>
            }
          </footer>
        </section>
      </div>
    }

    @if (pendingToggle(); as target) {
      <div class="backdrop" (click)="pendingToggle.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2>{{ target.isActive ? 'Désactiver' : 'Réactiver' }} ce compte ?</h2>
          <p>{{ target.name }} — {{ target.email }}</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingToggle.set(null)">Annuler</button>
            <button type="button" class="btn" [class.btn-danger]="target.isActive" [class.btn-primary]="!target.isActive" (click)="toggleConfirmed()">Confirmer</button>
          </div>
        </section>
      </div>
    }

    @if (formOpen()) {
      <div class="backdrop" (click)="closeForm()">
        <section class="dialog form-dialog" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="kicker">{{ editTarget() ? 'Modifier le compte' : 'Nouveau compte' }}</span>
          <h2>{{ editTarget() ? editTarget()!.name : 'Créer un compte' }}</h2>
          <form (ngSubmit)="submitForm()">
            <div class="field">
              <label>Nom complet</label>
              <input type="text" [(ngModel)]="form.name" name="name" required placeholder="Prénom Nom" />
            </div>
            <div class="field">
              <label>Email</label>
              <input type="email" [(ngModel)]="form.email" name="email" required placeholder="email@exemple.com" />
            </div>
            <div class="field">
              <label>Téléphone</label>
              <input type="tel" inputmode="tel" autocomplete="tel" [(ngModel)]="form.phone" name="phone" [required]="!isStaff(form.role)" placeholder="20 123 456 ou +216 20 123 456" />
            </div>
            @if (!editTarget()) {
              <div class="field">
                <label>Mot de passe</label>
                <input type="password" [(ngModel)]="form.password" name="password" required minlength="6" placeholder="Min. 6 caractères" />
              </div>
            }
            <div class="field">
              <label>Rôle</label>
              <select [(ngModel)]="form.role" name="role" [disabled]="!!editTarget() && isSelf(editTarget()!)">
                <option value="student">Étudiant</option>
                <option value="teacher">Enseignant</option>
                @if (isSuperAdmin() || form.role === 'manager') { <option value="manager">Manager</option> }
                @if (isSuperAdmin()) { <option value="super_admin">Super admin</option> }
              </select>
            </div>
            @if (!isStaff(form.role)) {
              <div class="field">
                <label>Classes <small>(une ou plusieurs)</small></label>
                <div class="class-picks" role="group" aria-label="Classes">
                  @for (c of sortedClasses(); track c.id) {
                    @if (c.active || form.classIds.includes(c.id)) {
                      <button type="button" class="chip" [class.on]="form.classIds.includes(c.id)" [attr.aria-pressed]="form.classIds.includes(c.id)" (click)="toggleFormClass(c.id)">{{ c.name }}</button>
                    }
                  }
                </div>
              </div>
            }
            @if (editTarget()) {
              <div class="field">
                <label>Nouveau mot de passe <small>(laisser vide pour ne pas changer)</small></label>
                <input type="password" [(ngModel)]="form.newPassword" name="newPassword" minlength="6" placeholder="Nouveau mot de passe" />
              </div>
            }
            @if (formError()) { <p class="field-error">{{ formError() }}</p> }
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="closeForm()">Annuler</button>
              <button type="submit" class="btn btn-primary" [disabled]="formBusy()">
                {{ formBusy() ? 'Enregistrement…' : (editTarget() ? 'Enregistrer' : 'Créer') }}
              </button>
            </div>
          </form>
        </section>
      </div>
    }

    <ng-template #recapView let-r>
      <div class="recap">
        <header class="recap-head">
          <div>
            <h3 style="color:rgba(255, 255, 255, 0.7)">{{ r.name }}</h3>
            <p>{{ r.level }} · {{ modeLabel(r.schedule) }}</p>
          </div>
          <span class="badge" [class.live]="r.active" [class.inactive]="!r.active">{{ r.active ? 'Active' : 'Archivée' }}</span>
        </header>

        <dl class="recap-stats">
          <div>
            <dt>Élèves</dt><dd>{{ r.students.length }}<small> / {{ r.capacity }}</small></dd>
            <span class="track"><i [style.width.%]="r.fill"></i></span>
          </div>
          <div><dt>Enseignants</dt><dd [class.warn]="!r.teachers.length">{{ r.teachers.length }}</dd></div>
          <div><dt>Par semaine</dt><dd>{{ hours(r.schedule) }}<small> h</small></dd></div>
        </dl>

        <section>
          <h4>Horaire</h4>
          <ul class="recap-slots">
            @for (row of r.slots; track row.label) {
              <li><strong>{{ row.label }}</strong><span>@for (t of row.times; track $index) { <em>{{ t }}</em> }</span></li>
            }
          </ul>
          @if (r.schedule.startDate || r.schedule.endDate) {
            <p>@if (r.schedule.startDate) {Du {{ r.schedule.startDate | date:'d MMM yyyy' }} }@if (r.schedule.endDate) {jusqu'au {{ r.schedule.endDate | date:'d MMM yyyy' }}}</p>
          }
          @if (r.schedule.exceptions?.length) { <p>Sans cours : {{ exceptionText(r.schedule) }}</p> }
        </section>

        @for (g of r.groups; track g.label) {
          <section>
            <h4>{{ g.label }} ({{ g.list.length }})</h4>
            <div class="people">
              @for (a of g.list; track a.id) { <span class="person"><span class="avatar tiny">{{ a.avatar }}</span>{{ a.name }}</span> }
              @empty { <p>{{ g.empty }}</p> }
            </div>
          </section>
        }
        @if (r.clashing.length) { <p class="recap-note">Conflit d’horaire : {{ r.clashing.join(', ') }}.</p> }
      </div>
    </ng-template>

    @if (toast()) {
      <div class="toast" role="status">{{ toast() }}</div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: block; min-height: 100%; background: var(--canvas); }
      .page-wrap { display: flex; box-sizing: border-box; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; }
      .heading-copy p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
      .header-tools { display: flex; align-items: center; gap: 8px; }
      .search-box { display: flex; width: 270px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
      .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .search-box app-meet-icon { width: 14px; height: 14px; }
      .search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: .74rem; }
      .search-box button { display: grid; padding: 2px; border: 0; background: none; color: var(--muted); cursor: pointer; }
      kbd { padding: 1px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--canvas); color: var(--muted); font: inherit; font-size: .62rem; }
      .tools-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border); }
      .tabs { display: flex; max-width: 100%; gap: 2px; overflow-x: auto; }
      .tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font: inherit; font-size: .73rem; font-weight: 650; white-space: nowrap; cursor: pointer; }
      .tabs button:hover { color: var(--navy); }
      .tabs button.active { border-bottom-color: var(--navy); color: var(--navy); }
      .tabs span { min-width: 18px; padding: 0 5px; border-radius: 99px; background: var(--navy-tint); font-size: .6rem; line-height: 16px; }
      .tabs button.active span { background: var(--navy); color: #fff; }
      .view-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 6px; }
      .chip, select { display: inline-flex; height: 28px; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; cursor: pointer; }
      .chip:disabled { opacity: .5; cursor: not-allowed; }
      .chip.active { border-color: #fca5a5; background: #fee2e2; color: #b91c1c; }
      .view-switch { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
      .view-switch button { display: grid; width: 28px; height: 24px; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
      .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
      .view-switch app-meet-icon { width: 14px; height: 14px; }
      .error-banner { padding: 8px 12px; border-radius: 8px; background: #fee2e2; color: #b91c1c; font-size: .72rem; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .list-section { display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .tabs button.staff-tab { margin-left: 10px; border-left: 1px solid var(--border); padding-left: 14px; }
      .layout-switch button { display: inline-flex; width: auto; align-items: center; gap: 5px; padding: 0 9px; font: inherit; font-size: .66rem; font-weight: 700; }
      .list-section { container-type: inline-size; }
      .account-card { --role: #2f5fd0; min-width: 0; background: var(--surface); animation: card-in 240ms ease-out backwards; transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease; }
      .account-card.role-teacher { --role: #15803d; }
      .account-card.role-manager { --role: #b45309; }
      .account-card.role-super_admin { --role: #7e22ce; }
      .account-card.inactive .who, .account-card.inactive .contact, .account-card.inactive .klass, .account-card.inactive .joined { opacity: .6; }
      .who { display: flex; min-width: 0; align-items: center; gap: 10px; }
      .pick, .pick-space { flex: 0 0 16px; width: 16px; }
      .avatar-wrap { position: relative; flex: 0 0 auto; }
      .avatar { display: grid; width: 38px; height: 38px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .66rem; font-weight: 800; }
      .account-card .avatar { background: color-mix(in srgb, var(--role) 14%, var(--surface)); color: var(--role); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--role) 30%, transparent); }
      .avatar.big { width: 46px; height: 46px; font-size: .8rem; }
      .status-dot { position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border: 2px solid var(--surface); border-radius: 50%; background: #cbd5e1; }
      .status-dot.active { background: var(--online); }
      .identity { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
      .badges { display: flex; flex-wrap: wrap; gap: 4px; }
      .title-line { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .82rem; text-overflow: ellipsis; white-space: nowrap; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.student { background: #dbeafe; color: #1d4ed8; }
      .badge.teacher { background: #dcfce7; color: #15803d; }
      .badge.manager { background: #fef3c7; color: #92400e; }
      .badge.super_admin { background: #f3e8ff; color: #7e22ce; }
      .badge.live { background: #dcfce7; color: #15803d; }
      .badge.inactive { background: #fee2e2; color: #b91c1c; }
      .contact { display: flex; min-width: 0; flex-direction: column; align-items: flex-start; gap: 2px; font-size: .68rem; }
      .mail { display: inline-flex; max-width: 100%; min-width: 0; align-items: center; gap: 5px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; text-decoration: none; cursor: pointer; }
      .mail span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mail:hover { color: var(--navy); }
      .mail app-meet-icon, .joined app-meet-icon { width: 12px; height: 12px; flex: 0 0 12px; }
      .muted { color: var(--muted); opacity: .7; }
      .klass { display: flex; min-width: 0; flex-wrap: wrap; gap: 4px; }
      .tag { display: inline-block; max-width: 100%; overflow: hidden; padding: 3px 8px; border-radius: 6px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .64rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
      .tag.none { border: 1px dashed var(--border); background: none; color: var(--muted); }
      .joined { display: flex; align-items: center; gap: 5px; color: var(--muted); font-size: .66rem; white-space: nowrap; }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 28px; padding: 0 10px; font-size: .66rem; }
      .actions app-meet-icon { width: 13px; height: 13px; }

      .is-list { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .is-list .list-head, .is-list .account-card { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1.3fr) minmax(0, .8fr) 88px 188px; align-items: center; column-gap: 12px; padding: 9px 12px; }
      .list-head { border-bottom: 1px solid var(--border); background: var(--navy-soft); color: var(--muted); font-size: .62rem; font-weight: 750; letter-spacing: .03em; text-transform: uppercase; }
      .list-head span:first-child { padding-left: 26px; }
      .list-head span:last-child { text-align: right; }
      .is-list .account-card + .account-card { border-top: 1px solid var(--border-subtle); }
      .is-list .account-card:hover { background: color-mix(in srgb, var(--navy) 4%, var(--surface)); }
      .is-list .account-card.is-open, .is-list .account-card.is-checked { box-shadow: inset 3px 0 0 var(--navy); background: var(--navy-soft); }
      .is-list .empty-state { border: 0; }

      @container (max-width: 760px) {
        .is-list .list-head { display: none; }
        .is-list .account-card { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: 8px; }
        .is-list .joined { justify-content: flex-end; }
        .is-list .actions { grid-column: 1 / -1; }
      }
      @container (max-width: 440px) {
        .is-list .account-card { grid-template-columns: minmax(0, 1fr); }
        .is-list .joined { justify-content: flex-start; }
        .is-list .actions { justify-content: flex-start; }
      }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: 1.1rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .spot-tag.live { background: var(--online); color: #062814; }
      .meter { display: block; width: 100%; height: 5px; margin-top: 6px; overflow: hidden; border-radius: 99px; background: rgb(255 255 255 / 18%); }
      .meter i { display: block; height: 100%; border-radius: 99px; background: var(--online); }
      .panel { display: flex; flex-direction: column; gap: 4px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .mini-link { display: flex; min-width: 0; align-items: center; gap: 8px; padding: 5px 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .mini-link:hover { background: var(--navy-soft); }
      .mini-link i { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: #ef4444; }
      .mini-link span { display: flex; min-width: 0; flex-direction: column; }
      .mini-link strong { overflow: hidden; font-size: .68rem; text-overflow: ellipsis; white-space: nowrap; }
      .mini-link small { color: var(--muted); font-size: .6rem; }
      .shortcuts div { display: flex; justify-content: space-between; color: var(--muted); font-size: .66rem; }
      .empty-state { grid-column: 1 / -1; display: grid; justify-items: center; gap: 7px; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      .icon { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      /* sous la fenêtre de confirmation, qui peut s'ouvrir par-dessus le profil */
      .modal-backdrop.profile-layer { z-index: 1300; }
      .modal.narrow.profile-modal { width: min(100%, 420px); }
      .profile-hero { display: flex; align-items: center; gap: 12px; padding: 16px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
      .profile-hero .avatar { flex: 0 0 46px; background: rgb(255 255 255 / 16%); }
      .profile-id { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 5px; }
      .profile-hero h2 { margin: 0; color: #fff; font-size: 1rem; overflow-wrap: anywhere; }
      .profile-hero .icon { align-self: flex-start; color: #fff; }
      .profile-hero .icon:hover { background: rgb(255 255 255 / 15%); }
      .contact-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 12px; }
      .contact-btn { display: flex; min-width: 0; flex-direction: column; align-items: center; gap: 2px; padding: 9px 6px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--ink); font: inherit; text-align: center; text-decoration: none; cursor: pointer; }
      .contact-btn strong { font-size: .72rem; }
      .contact-btn small { max-width: 100%; overflow: hidden; color: var(--muted); font-size: .57rem; text-overflow: ellipsis; white-space: nowrap; }
      a.contact-btn:hover { border-color: var(--navy); background: var(--navy-soft); }
      a.contact-btn.whatsapp { border-color: #86efac; background: #f0fdf4; color: #15803d; }
      a.contact-btn.whatsapp:hover { background: #dcfce7; }
      .contact-btn:disabled { border-style: dashed; background: var(--canvas); color: var(--muted); cursor: not-allowed; opacity: .65; }
      .profile-data { margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 10px; }
      .profile-data > div { display: flex; min-height: 34px; align-items: center; justify-content: space-between; gap: 10px; padding: 3px 10px; font-size: .69rem; }
      .profile-data > div + div { border-top: 1px solid var(--border-subtle); }
      .profile-data dt { color: var(--muted); }
      .profile-data dd { display: flex; min-width: 0; align-items: center; gap: 4px; margin: 0; font-weight: 650; text-align: right; overflow-wrap: anywhere; }
      .profile-data dd.chips { flex-wrap: wrap; justify-content: flex-end; }
      .profile-modal .foot-start { margin-right: auto; }
      .form-dialog { width: min(100%, 420px); }
      .field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
      .field label { font-size: .7rem; font-weight: 650; color: var(--ink-secondary); }
      .field label small { font-weight: 400; color: var(--muted); }
      .field input, .field select { width: 100%; height: 34px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; font-size: .74rem; }
      .field input:focus, .field select:focus { border-color: var(--navy); outline: none; box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .class-picks { display: flex; max-height: 120px; flex-wrap: wrap; gap: 5px; overflow-y: auto; }
      .field-error { margin: 0 0 8px; color: var(--danger); font-size: .7rem; }
      @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }
      @media (max-width: 960px) { .content { grid-template-columns: minmax(0, 1fr); } .rail { position: static; order: -1; } .rail .panel { display: none; } }
      @media (max-width: 640px) { .header-tools { width: 100%; flex-wrap: wrap; } .search-box { width: auto; flex: 1 1 100%; } .header-tools .btn { flex: 1; } .view-tools { width: 100%; } .view-switch { margin-left: auto; } }

      .charts { display: grid; grid-template-columns: minmax(0, 2fr) minmax(230px, 1fr); gap: 10px; }
      .chart-card { display: flex; min-width: 0; flex-direction: column; gap: 10px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .chart-card header { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
      .chart-card h2 { margin: 0; font-size: .78rem; }
      .chart-card header .view-switch { margin-left: auto; }
      .chart-card header .view-switch button { width: auto; height: 22px; padding: 0 8px; font: inherit; font-size: .62rem; font-weight: 700; }
      .students { --series: #2f5fd0; } .teachers { --series: #d97a1f; }
      .legend { display: flex; flex-wrap: wrap; gap: 10px; color: var(--muted); font-size: .64rem; }
      .legend.column { flex-direction: column; gap: 4px; }
      .legend span::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 2px; background: var(--series); }
      .plot { display: flex; gap: 8px; }
      .axis { display: flex; height: 110px; flex-direction: column; justify-content: space-between; margin-top: 14px; color: var(--muted); font-size: .58rem; line-height: 0; text-align: right; }
      .bars { display: flex; min-width: 0; flex: 1; align-items: flex-end; gap: 4px; }
      .col { display: flex; min-width: 0; flex: 1; flex-direction: column; align-items: center; gap: 4px; color: var(--muted); font-size: .6rem; }
      .stack { display: flex; width: 100%; height: 124px; flex-direction: column; align-items: center; justify-content: flex-end; gap: 2px; padding-top: 14px; border-bottom: 1px solid var(--border); background: linear-gradient(var(--border-subtle) 1px, transparent 1px) 0 14px / 100% 55px no-repeat, linear-gradient(var(--border-subtle) 1px, transparent 1px) 0 69px / 100% 55px no-repeat; }
      .stack b { margin-bottom: -1px; color: var(--ink); font-size: .6rem; line-height: 12px; }
      .stack i { width: min(60%, 26px); flex: 0 0 auto; background: var(--series); }
      .stack i:first-of-type { border-radius: 4px 4px 0 0; }
      .col:hover .stack i { filter: brightness(1.12); }
      .stack i.students, .stack i.teachers { max-height: 110px; }
      .split { display: flex; align-items: center; gap: 14px; }
      .donut { display: grid; width: 74px; height: 74px; flex: 0 0 74px; place-items: center; border-radius: 50%; background: radial-gradient(closest-side, var(--surface) 68%, transparent 70%), conic-gradient(#2f5fd0 calc(var(--p) * 1%), #d97a1f 0); }
      .donut strong { font-size: .95rem; }
      .gauge { display: grid; grid-template-columns: 88px 1fr 34px; align-items: center; gap: 8px; padding: 2px 0; border: 0; background: none; color: var(--ink-secondary); font: inherit; font-size: .64rem; text-align: left; cursor: pointer; }
      .gauge .track { height: 5px; overflow: hidden; border-radius: 99px; background: var(--navy-soft); }
      .gauge i { display: block; height: 100%; border-radius: 99px; background: var(--navy); }
      .gauge b { text-align: right; }
      @media (max-width: 800px) { .charts { grid-template-columns: minmax(0, 1fr); } }
      .bulk { position: sticky; z-index: 5; top: 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; border: 1px solid var(--navy); border-radius: 10px; background: var(--surface); font-size: .72rem; }
      .pick { width: 16px; height: 16px; margin: 0; accent-color: var(--navy); }
      a.mail { text-decoration: none; }
      .planning { display: flex; flex-direction: column; gap: 8px; }
      .week-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: .76rem; }
      .week-nav strong { min-width: 190px; text-align: center; }
      .week-nav > span { margin-left: auto; color: var(--muted); font-size: .66rem; }
      .periodic { padding: 9px 11px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
      .periodic h3 { margin: 0 0 6px; font-size: .72rem; }
      .periodic p { margin: 0; color: var(--muted); font-size: .66rem; }
      .periodic-list { display: flex; flex-wrap: wrap; gap: 6px; }
      .periodic article { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 8px; border-left: 3px solid var(--c); border-radius: 7px; background: color-mix(in srgb, var(--c) 10%, var(--surface)); }
      .periodic-name { display: flex; flex-direction: column; padding: 0; border: 0; background: none; color: var(--ink); font: inherit; font-size: .68rem; text-align: left; cursor: pointer; }
      .periodic-name small, .ended { color: var(--muted); font-size: .58rem; }
      .periodic .chip { height: 22px; font-size: .6rem; }
      .agenda { margin: 0; padding: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); list-style: none; }
      .agenda li { display: grid; grid-template-columns: 70px minmax(0, 1fr); gap: 10px; padding: 8px 10px; }
      .agenda li + li { border-top: 1px solid var(--border-subtle); }
      .agenda li.today { background: color-mix(in srgb, var(--navy) 4%, var(--surface)); }
      .agenda-date { display: flex; flex-direction: column; align-items: center; justify-content: center; align-self: start; padding: 3px 0; border-radius: 9px; }
      .agenda-date small { color: var(--muted); font-size: .58rem; }
      .agenda-date b { font-size: 1.05rem; line-height: 1.2; }
      .today .agenda-date { background: var(--navy); color: #fff; }
      .today .agenda-date small { color: rgb(255 255 255 / 75%); }
      .agenda-events { display: grid; min-width: 0; grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr)); gap: 6px; align-content: center; }
      .agenda-events p { margin: 0; color: var(--muted); font-size: .64rem; }
      .agenda li.free { padding-block: 4px; }
      .free .agenda-date { flex-direction: row-reverse; gap: 5px; align-items: baseline; padding: 1px 0; }
      .free .agenda-date b { font-size: .75rem; }
      .agenda-card { display: flex; min-width: 0; align-items: stretch; gap: 9px; padding: 6px 9px; border: 1px solid color-mix(in srgb, var(--c) 28%, var(--border)); border-left: 4px solid var(--c); border-radius: 9px; background: color-mix(in srgb, var(--c) 7%, var(--surface)); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .agenda-card:hover { background: color-mix(in srgb, var(--c) 15%, var(--surface)); }
      .agenda-time { display: flex; flex-direction: column; justify-content: center; padding-right: 8px; border-right: 1px solid color-mix(in srgb, var(--c) 30%, transparent); font-variant-numeric: tabular-nums; }
      .agenda-time b { font-size: .72rem; }
      .agenda-time small { color: var(--muted); font-size: .6rem; }
      .agenda-info { display: flex; min-width: 0; flex-direction: column; }
      .agenda-info b, .agenda-info small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .agenda-info b { font-size: .72rem; }
      .agenda-info small { color: var(--muted); font-size: .59rem; }
      .agenda-info small.warn { color: #b91c1c; font-weight: 700; }
      .agenda-info em { align-self: flex-start; margin-top: 2px; padding: 0 6px; border-radius: 99px; background: color-mix(in srgb, var(--c) 18%, var(--surface)); font-size: .55rem; font-style: normal; font-weight: 700; }
      @media (max-width: 440px) { .agenda li { grid-template-columns: 52px minmax(0, 1fr); gap: 7px; padding-inline: 7px; } }
      .section-switch { align-self: flex-start; margin-left: 0; }
      .section-switch button { width: auto; height: 28px; padding: 0 14px; font: inherit; font-size: .72rem; font-weight: 700; }
      .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 1px; margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--border); }
      .stats > div { padding: 10px 12px; background: var(--surface); }
      .stats dt { color: var(--muted); font-size: .66rem; }
      .stats dd { margin: 3px 0 0; font-size: 1.1rem; font-weight: 800; }
      .stats small { color: var(--muted); font-size: .62rem; font-weight: 500; }
      .stats button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
      .stats .warn { color: #b91c1c; }
      .class-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .class-tools { display: flex; flex-wrap: wrap; gap: 6px; }
      .class-switch { margin-left: 0; }
      .class-switch button { height: 28px; padding: 0 12px; }
      .class-list { container-type: inline-size; display: flex; flex-direction: column; gap: 6px; }
      .class-row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(0, .8fr) minmax(0, 1fr) auto; align-items: center; column-gap: 16px; row-gap: 8px; padding: 9px 12px; border: 1px solid var(--border); border-left: 4px solid var(--c); border-radius: 10px; background: var(--surface); transition: box-shadow 140ms ease; }
      .class-row:hover { box-shadow: 0 6px 16px rgb(17 30 54 / 9%); }
      .class-row.inactive { opacity: .65; }
      .class-row > div { min-width: 0; }
      .class-row small { display: block; overflow: hidden; color: var(--muted); font-size: .63rem; text-overflow: ellipsis; white-space: nowrap; }
      .class-row small b { color: var(--ink); font-size: .72rem; }
      .class-row small.warn { color: #b91c1c; font-weight: 700; }
      .dots { display: flex; gap: 3px; margin-bottom: 3px; }
      .dots i { display: grid; width: 18px; height: 18px; place-items: center; border-radius: 5px; background: var(--navy-soft); color: var(--muted); font-size: .56rem; font-style: normal; font-weight: 750; }
      .dots i.on { background: var(--c); color: #fff; }
      .class-fill .track { display: block; height: 5px; margin-top: 4px; overflow: hidden; border-radius: 99px; background: var(--navy-soft); }
      .class-fill .track i { display: block; height: 100%; border-radius: 99px; background: var(--c); }
      @container (max-width: 760px) {
        .class-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .class-row .actions { grid-column: 1 / -1; justify-content: flex-start; }
      }
      .week { display: flex; flex-direction: column; gap: 3px; margin: 10px 0; }
      .week.mini { margin: 0; }
      .week-row { display: grid; grid-template-columns: 30px 1fr; align-items: center; gap: 6px; color: var(--muted); font-size: .6rem; }
      .week-row > div { position: relative; height: 12px; border-radius: 3px; background: linear-gradient(90deg, var(--border) 1px, transparent 1px) 0 0 / 25% 100%, var(--navy-soft); }
      .week.mini .week-row > div { height: 7px; }
      .week-row i { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: var(--navy); }
      .week-scale { display: flex; justify-content: space-between; margin-left: 36px; color: var(--muted); font-size: .58rem; }
      .dialog.wide { width: min(100%, 620px); max-height: 90vh; overflow-y: auto; }
      .stepper { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0 14px; padding: 0; list-style: none; }
      .stepper button { display: flex; width: 100%; align-items: center; gap: 6px; padding: 0 0 7px; border: 0; border-bottom: 3px solid var(--border); background: none; color: var(--muted); font: inherit; font-size: .68rem; cursor: pointer; }
      .stepper .current button, .stepper .done button { border-bottom-color: var(--navy); color: var(--navy); font-weight: 700; }
      .modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 6px; margin-bottom: 12px; }
      .modes button { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); color: var(--ink); font: inherit; font-size: .72rem; text-align: left; cursor: pointer; }
      .modes button.active { border-color: var(--navy); box-shadow: 0 0 0 2px var(--navy); }
      .modes small { color: var(--muted); font-size: .62rem; }
      .day-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0; }
      .chip.on { border-color: var(--navy); background: var(--navy); color: #fff; }
      .range { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; font-size: .7rem; }
      .range input, .member-search { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; }
      .range input[type=number] { width: 70px; }
      .dates { margin-top: 12px; }
      .dates > div { display: flex; flex-direction: column; gap: 3px; }
      .day-row { display: grid; grid-template-columns: 80px 1fr; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border-subtle); font-size: .72rem; }
      .member-search { width: 100%; }
      .member-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; margin-bottom: 10px; padding: 3px; border-radius: 10px; background: var(--navy-tint); }
      .member-tabs button { display: flex; align-items: center; justify-content: center; gap: 7px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); font: inherit; font-size: .72rem; font-weight: 700; cursor: pointer; }
      .member-tabs button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
      .member-tabs span { padding: 0 6px; border-radius: 99px; background: var(--navy-soft); font-size: .6rem; line-height: 16px; }
      .member-tabs span.over { background: #fee2e2; color: #b91c1c; }
      .modal-backdrop { position: fixed; z-index: 1400; inset: 0; display: grid; place-items: center; padding: 14px; background: rgb(11 20 38 / 45%); backdrop-filter: blur(2px); animation: fade-in 160ms ease-out; }
      .modal { display: grid; box-sizing: border-box; width: min(100%, 780px); height: min(580px, calc(100dvh - 28px)); grid-template-columns: 180px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); overflow: hidden; border-radius: 16px; background: var(--surface); color: var(--ink); box-shadow: 0 30px 70px rgb(11 20 38 / 35%); }
      .modal.narrow { display: flex; width: min(100%, 520px); height: auto; max-height: calc(100dvh - 28px); flex-direction: column; }
      .modal-side { display: flex; flex-direction: column; gap: 18px; padding: 16px 12px; background: linear-gradient(165deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
      .side-title { display: flex; flex-direction: column; gap: 2px; padding: 0 6px; }
      .side-title strong { font-size: .82rem; }
      .side-title small { overflow: hidden; color: rgb(255 255 255 / 65%); font-size: .62rem; text-overflow: ellipsis; white-space: nowrap; }
      .steps-nav { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }
      .steps-nav button { display: flex; width: 100%; align-items: center; gap: 8px; padding: 7px 8px; border: 0; border-radius: 8px; background: none; color: rgb(255 255 255 / 55%); font: inherit; font-size: .69rem; font-weight: 650; text-align: left; cursor: pointer; }
      .steps-nav button:disabled { cursor: default; }
      .steps-nav b { display: grid; flex: 0 0 20px; height: 20px; place-items: center; border: 1px solid rgb(255 255 255 / 30%); border-radius: 50%; font-size: .58rem; }
      .steps-nav .done button { color: #fff; }
      .steps-nav .done b { border-color: var(--online); background: var(--online); color: #062814; }
      .steps-nav .current button { background: rgb(255 255 255 / 13%); color: #fff; }
      .steps-nav .current b { border-color: #fff; background: #fff; color: var(--navy); }
      .modal-main { display: flex; min-width: 0; min-height: 0; flex-direction: column; }
      .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--border); }
      .modal-head h2 { margin: 0; font-size: .9rem; }
      .modal-body { min-height: 0; flex: 1; padding: 14px; overflow-y: auto; }
      .modal-foot { display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding: 9px 14px; border-top: 1px solid var(--border); background: var(--canvas); }
      .modal-foot .btn { min-height: 30px; padding: 0 12px; font-size: .68rem; }
      .modal-foot .messages { min-width: 0; margin-right: auto; }
      .modal-foot .field-error { margin: 0; font-size: .64rem; }
      .info-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12px; }
      .info-grid .wide-field, .info-grid .check { grid-column: 1 / -1; }
      .transfer { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
      .pane { display: flex; min-width: 0; height: 320px; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: 10px; }
      .pane .member-search { box-sizing: border-box; flex: 0 0 34px; height: 34px; border: 0; border-bottom: 1px solid var(--border); border-radius: 0; font-size: .7rem; outline: 0; }
      .pane .member-search:focus { box-shadow: inset 0 -2px 0 var(--navy); }
      .pane-title { display: flex; box-sizing: border-box; flex: 0 0 34px; align-items: center; margin: 0; padding: 0 10px; border-bottom: 1px solid var(--border); background: var(--navy-soft); font-size: .66rem; font-weight: 750; }
      .pane-list { flex: 1; min-height: 0; margin: 0; padding: 4px; overflow-y: auto; list-style: none; }
      .person-row { display: flex; box-sizing: border-box; width: 100%; align-items: center; gap: 7px; padding: 4px 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; text-align: left; }
      button.person-row { cursor: pointer; }
      button.person-row:hover:not(:disabled), button.person-row.active:not(:disabled) { background: var(--navy-soft); }
      button.person-row:disabled { opacity: .45; cursor: not-allowed; }
      .plus { display: grid; flex: 0 0 18px; height: 18px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .8rem; line-height: 1; }
      .pane-list li.none { padding: 24px 10px; color: var(--muted); font-size: .66rem; text-align: center; }
      .recap-slots { margin: 0; padding: 0; list-style: none; }
      @media (max-width: 640px) {
        .modal { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: calc(100dvh - 28px); }
        .modal-side { gap: 8px; padding: 10px; }
        .steps-nav { flex-direction: row; }
        .steps-nav li { flex: 1; }
        .steps-nav button { justify-content: center; padding: 5px; }
        .steps-nav span { display: none; }
        .transfer, .info-grid { grid-template-columns: minmax(0, 1fr); }
        .pane { height: 200px; }
        .modal-foot { flex-wrap: wrap; }
      }
      .who-lines { display: flex; min-width: 0; flex: 1; flex-direction: column; font-size: .7rem; }
      .who-lines b, .who-lines small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .who-lines small { color: var(--muted); font-size: .6rem; }
      .avatar.small { flex: 0 0 28px; width: 28px; height: 28px; font-size: .56rem; }
      .avatar.tiny { width: 18px; height: 18px; font-size: .45rem; }
      .who-lines small.clash { color: #b91c1c; font-weight: 700; }
      .badge.moved { background: #fef3c7; color: #92400e; }
      .recap { display: flex; flex-direction: column; gap: 10px; }
      .recap-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 12px 14px; border-radius: 10px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
      .recap-head h3 { font-size: 1rem; white-space: normal; }
      .recap-head p { margin: 2px 0 0; color: rgb(255 255 255 / 72%); font-size: .66rem; }
      .recap-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 0; }
      .recap-stats > div { padding: 8px 10px; border: 1px solid var(--border); border-radius: 9px; }
      .recap-stats dt { color: var(--muted); font-size: .6rem; }
      .recap-stats dd { margin: 1px 0 0; font-size: 1.05rem; font-weight: 800; }
      .recap-stats small { color: var(--muted); font-size: .64rem; font-weight: 500; }
      .recap-stats .warn { color: #b91c1c; }
      .recap-stats .track { display: block; height: 4px; margin-top: 4px; overflow: hidden; border-radius: 99px; background: var(--navy-soft); }
      .recap-stats .track i { display: block; height: 100%; background: var(--navy); }
      .recap h4 { margin: 0 0 5px; font-size: .68rem; }
      .recap section p { margin: 4px 0 0; color: var(--muted); font-size: .64rem; }
      .recap-slots { overflow: hidden; border: 1px solid var(--border); border-radius: 9px; }
      .recap-slots li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 5px 10px; font-size: .68rem; }
      .recap-slots li + li { border-top: 1px solid var(--border-subtle); }
      .recap-slots span { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
      .recap-slots em { padding: 1px 8px; border-radius: 6px; background: var(--navy-soft); font-size: .64rem; font-style: normal; font-variant-numeric: tabular-nums; }
      .people { display: flex; max-height: 110px; flex-wrap: wrap; gap: 4px; overflow-y: auto; }
      .person { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px 2px 3px; border: 1px solid var(--border); border-radius: 99px; font-size: .64rem; }
      .recap .recap-note { margin: 0; padding: 7px 10px; border-radius: 8px; background: #fef3c7; color: #92400e; font-size: .66rem; }
      .check { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 5px 2px; font-size: .72rem; cursor: pointer; }
      .check small { color: var(--muted); }
      .slot-list { margin: 8px 0; padding-left: 18px; font-size: .72rem; }
      @media (max-width: 440px) { .stepper span { display: none; } .day-row { grid-template-columns: 1fr; } }
    `,
  ],
})
export class AccountsComponent implements OnInit, OnDestroy {
  readonly svc = inject(AccountsService);
  private readonly auth = inject(AuthService);

  /** Accès à la gestion : manager ou super admin. */
  readonly isManager = computed(() => isStaff(this.auth.role() ?? ''));
  readonly isSuperAdmin = computed(() => this.auth.role() === 'super_admin');
  readonly isStaff = isStaff;
  isSelf(a: Account): boolean { return a.id === this.auth.currentUser()?.id; }
  /** Un manager ne touche pas aux comptes du staff, sauf le sien. */
  canManage(a: Account): boolean { return this.isSuperAdmin() || (this.isManager() && (!isStaff(a.role) || this.isSelf(a))); }
  readonly roleFilter = signal<AccountTab>('all');
  readonly inactiveOnly = signal(false);
  readonly query = signal('');
  readonly sort = signal<SortMode>('name');
  readonly profileId = signal<number | null>(null);
  readonly pendingToggle = signal<Account | null>(null);
  readonly toast = signal('');

  readonly formOpen = signal(false);
  readonly editTarget = signal<Account | null>(null);
  readonly formBusy = signal(false);
  readonly formError = signal('');
  form = { name: '', email: '', phone: '', password: '', role: 'student', newPassword: '', classIds: [] as number[] };

  readonly days = DAYS;
  readonly modes = MODES;
  readonly steps = STEPS;
  readonly section = signal<Section>('accounts');
  readonly classFilter = signal<'all' | 'none' | number>('all');
  readonly levelFilter = signal('');
  readonly detailId = signal<number | null>(null);
  readonly pendingDelete = signal<SchoolClass | null>(null);
  readonly draft = signal<Draft | null>(null);
  readonly editingId = signal<number | null>(null);
  readonly step = signal(0);
  readonly memberQuery = signal('');

  readonly sortedClasses = computed(() => [...this.svc.classes()].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true })));
  readonly activeClasses = computed(() => this.svc.classes().filter(c => c.active));
  readonly levels = computed(() => [...new Set(this.svc.classes().map(c => c.level))].sort());
  readonly detail = computed(() => this.svc.classes().find(c => c.id === this.detailId()) ?? null);
  readonly visibleClasses = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    const level = this.levelFilter();
    return this.sortedClasses().filter(c => (!level || c.level === level) && `${c.name} ${c.level}`.toLocaleLowerCase().includes(q));
  });
  readonly stats = computed(() => {
    const accounts = this.svc.accounts();
    const active = this.activeClasses();
    const ids = new Set(active.map(c => c.id));
    const seats = active.reduce((n, c) => n + c.capacity, 0);
    // une inscription par classe : un élève dans deux classes occupe deux places
    const seated = accounts.filter(a => a.role === 'student').reduce((n, a) => n + idsOf(a).filter(id => ids.has(id)).length, 0);
    const free = (role: AccountRole) => accounts.filter(a => a.role === role && a.isActive && !idsOf(a).length).length;
    return {
      active: active.length, seats, seated,
      fill: seats ? Math.round(seated / seats * 100) : 0,
      hours: Math.round(active.reduce((n, c) => n + weeklyHours(c.schedule), 0) * 10) / 10,
      noTeacher: active.filter(c => !accounts.some(a => a.role === 'teacher' && idsOf(a).includes(c.id))).length,
      freeStudents: free('student'), freeTeachers: free('teacher'),
    };
  });

  readonly preview = computed(() => { const d = this.draft(); return d ? toSchedule(d) : null; });
  readonly memberTab = signal<'student' | 'teacher'>('student');
  readonly activeOption = signal(0);
  readonly suggestions = computed(() => {
    const q = this.memberQuery().trim().toLocaleLowerCase();
    const role = this.memberTab();
    const taken = new Set(this.draft()?.memberIds ?? []);
    return this.svc.accounts()
      .filter(a => a.role === role && !taken.has(a.id) && `${a.name} ${a.email} ${a.phone ?? ''}`.toLocaleLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  });
  readonly picked = computed(() => {
    const ids = new Set(this.draft()?.memberIds ?? []);
    return this.svc.accounts().filter(a => a.role === this.memberTab() && ids.has(a.id)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  });
  readonly draftStudents = computed(() => {
    const ids = new Set(this.draft()?.memberIds ?? []);
    return this.svc.accounts().filter(a => a.role === 'student' && ids.has(a.id)).length;
  });
  readonly classFull = computed(() => this.memberTab() === 'student' && this.draftStudents() >= (this.draft()?.capacity ?? 0));
  /** Classes dont l'horaire chevauche celui en cours de saisie. */
  readonly clashes = computed(() => {
    const d = this.draft();
    if (!d || !d.active) return new Set<number>();
    const schedule = toSchedule(d);
    return new Set(this.activeClasses().filter(c => c.id !== this.editingId() && schedulesClash(schedule, c.schedule)).map(c => c.id));
  });
  readonly draftRecap = computed(() => {
    const d = this.draft();
    if (!d) return null;
    const ids = new Set(d.memberIds);
    const members = this.svc.accounts().filter(a => ids.has(a.id));
    return this.recap({ ...d, schedule: toSchedule(d) }, members);
  });
  readonly stepError = computed(() => {
    const d = this.draft();
    if (!d) return '';
    if (this.step() === 0) {
      if (!d.name.trim() || !d.level.trim()) return 'Indiquez le nom et le niveau.';
      if (!Number.isInteger(d.capacity) || d.capacity < 1 || d.capacity > 500) return 'La capacité doit être comprise entre 1 et 500.';
      const taken = this.svc.classes().some(c => c.id !== this.editingId() && c.name.toLocaleLowerCase() === d.name.trim().toLocaleLowerCase());
      return taken ? 'Une classe porte déjà ce nom.' : '';
    }
    if (this.step() === 1) return scheduleError(toSchedule(d));
    return this.draftStudents() > d.capacity ? "Le nombre d'élèves dépasse la capacité." : '';
  });

  readonly noPhoneOnly = signal(false);
  readonly chartRange = signal(6);
  readonly selected = signal<number[]>([]);
  readonly bulkBusy = signal(false);
  readonly planning = signal(false);
  readonly durations = [{ value: 60, label: '1 h' }, { value: 90, label: '1 h 30' }, { value: 120, label: '2 h' }];

  readonly userStats = computed(() => {
    const users = this.svc.accounts().filter(a => !isStaff(a.role));
    const student = users.filter(a => a.role === 'student').length;
    const teacher = users.length - student;
    const now = new Date();
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const range = this.chartRange();
    const raw = Array.from({ length: range }, (_, i) => {
      const month = new Date(now.getFullYear(), now.getMonth() - range + 1 + i, 1);
      const inMonth = users.filter(a => {
        const d = new Date(a.createdAt);
        return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
      });
      const s = inMonth.filter(a => a.role === 'student').length;
      return { month, student: s, teacher: inMonth.length - s, total: inMonth.length };
    });
    const axisMax = Math.max(2, Math.ceil(Math.max(...raw.map(m => m.total)) / 2) * 2);
    const pct = (n: number) => users.length ? Math.round(n / users.length * 100) : 0;
    return {
      total: users.length, student, teacher, studentPct: pct(student), axisMax,
      recent: users.filter(a => new Date(a.createdAt) >= since).length,
      ratio: teacher ? Math.round(student / teacher * 10) / 10 : 0,
      months: raw.map(m => ({
        ...m,
        key: isoDay(m.month),
        label: range === 6 ? SHORT_MONTHS[m.month.getMonth()] : MONTHS[m.month.getMonth()][0],
        title: `${MONTHS[m.month.getMonth()]} ${m.month.getFullYear()} : ${m.student} élève(s), ${m.teacher} enseignant(s)`,
        studentPct: m.student / axisMax * 100,
        teacherPct: m.teacher / axisMax * 100,
      })),
      gauges: [
        { id: 'inactive' as const, label: 'Actifs', missingLabel: 'comptes inactifs', pct: pct(users.filter(a => a.isActive).length) },
        { id: 'phone' as const, label: 'Avec téléphone', missingLabel: 'comptes sans téléphone', pct: pct(users.filter(a => a.phone).length) },
        { id: 'class' as const, label: 'Avec classe', missingLabel: 'comptes sans classe', pct: pct(users.filter(a => idsOf(a).length).length) },
      ],
    };
  });
  readonly classColors = computed(() => new Map(this.sortedClasses().map((c, i) => [c.id, CLASS_COLORS[i % CLASS_COLORS.length]])));
  readonly weekOffset = signal(0);
  readonly agenda = computed(() => {
    const today = new Date();
    const first = addDays(monday(today), this.weekOffset() * 7);
    const colors = this.classColors();
    const classes = this.visibleClasses().filter(c => c.active);
    const days = DAYS.map((day, i) => {
      const date = addDays(first, i);
      const events = classes
        .flatMap(c => slotsOn(c.schedule, date).map(slot => ({
          id: c.id, name: c.name, level: c.level, start: slot.start, end: slot.end, color: colors.get(c.id)!,
          frequency: frequency(c.schedule), teachers: this.names(c.id, 'teacher'), students: this.membersOf(c.id, 'student').length,
        })))
        .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'fr'));
      return { iso: isoDay(date), label: day.label, num: date.getDate(), today: isoDay(date) === isoDay(today), events };
    });
    const last = addDays(first, 6);
    const month = (d: Date) => MONTHS[d.getMonth()].toLocaleLowerCase();
    const sameMonth = first.getMonth() === last.getMonth();
    const sameYear = first.getFullYear() === last.getFullYear();
    return {
      days,
      count: days.reduce((n, d) => n + d.events.length, 0),
      title: `${first.getDate()}${sameMonth ? '' : ' ' + month(first)}${sameYear ? '' : ' ' + first.getFullYear()} au ${last.getDate()} ${month(last)} ${last.getFullYear()}`,
    };
  });
  readonly periodicClasses = computed(() => {
    const colors = this.classColors();
    const today = new Date();
    return this.visibleClasses()
      .filter(c => c.active && c.schedule.mode === 'periodic')
      .map(c => ({
        id: c.id, name: c.name, color: colors.get(c.id)!, frequency: frequency(c.schedule),
        time: [...new Set(c.schedule.slots.map(x => `${x.start} – ${x.end}`))].join(', '),
        next: nextSession(c.schedule, today),
      }));
  });

  private toastTimer?: ReturnType<typeof setTimeout>;

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  readonly filters: { id: AccountTab; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'student', label: 'Étudiants' },
    { id: 'teacher', label: 'Enseignants' },
    { id: 'staff', label: 'Staff interne' },
  ];

  readonly roleCounts = computed(() => {
    const accounts = this.svc.accounts();
    const count = (tab: AccountTab) => accounts.filter(a => inTab(a, tab)).length;
    return { all: count('all'), student: count('student'), teacher: count('teacher'), staff: count('staff') };
  });

  readonly inactiveAccounts = computed(() => this.svc.accounts().filter(a => !a.isActive));
  readonly inactiveCount = computed(() => this.inactiveAccounts().filter(a => inTab(a, this.roleFilter())).length);
  readonly activeCount = computed(() => this.svc.accounts().length - this.inactiveAccounts().length);
  readonly activePct = computed(() => {
    const total = this.svc.accounts().length;
    return total ? Math.round((this.activeCount() / total) * 100) : 0;
  });
  readonly profile = computed(() => this.svc.accounts().find(a => a.id === this.profileId()) ?? null);

  readonly filtered = computed(() => {
    const role = this.roleFilter();
    const q = this.query().trim().toLocaleLowerCase();
    const inactiveOnly = this.inactiveOnly();
    const sort = this.sort();
    const cls = this.classFilter();
    return this.svc.accounts()
      .filter(a =>
        (!this.noPhoneOnly() || (!a.phone && !isStaff(a.role))) &&
        (cls === 'all' || (cls === 'none' ? !idsOf(a).length && !isStaff(a.role) : idsOf(a).includes(cls))) &&
        inTab(a, role) &&
        (!inactiveOnly || !a.isActive) &&
        (!q || `${a.name} ${a.email} ${a.phone ?? ''}`.toLocaleLowerCase().includes(q))
      )
      .sort((a, b) => {
        if (sort === 'recent') return b.createdAt.localeCompare(a.createdAt);
        if (sort === 'role') return a.role.localeCompare(b.role) || a.name.localeCompare(b.name, 'fr');
        return a.name.localeCompare(b.name, 'fr');
      });
  });

  readonly isFiltered = computed(() => !!this.query().trim() || this.roleFilter() !== 'all' || this.inactiveOnly() || this.classFilter() !== 'all' || this.noPhoneOnly());

  private refreshTimer?: ReturnType<typeof setInterval>;
  private lastRefresh = 0;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly zone = inject(NgZone);

  ngOnInit(): void {
    // jamais pendant le rendu serveur ; hors zone pour ne pas bloquer l'hydratation
    if (!this.isBrowser) return;
    this.refresh();
    // reprend les changements faits depuis un autre poste
    this.zone.runOutsideAngular(() => {
      this.refreshTimer = setInterval(() => this.zone.run(() => this.refreshIfVisible()), REFRESH_MS);
    });
  }

  /** Recharge les comptes et les classes depuis le serveur. */
  private refresh(): void {
    this.lastRefresh = Date.now();
    this.svc.load().subscribe({ error: () => {} });
    if (this.isManager()) this.svc.loadClasses().subscribe({ error: () => {} });
  }

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  refreshIfVisible(): void {
    // focus et visibilité arrivent souvent ensemble : un seul appel
    if (document.visibilityState === 'visible' && !this.bulkBusy() && Date.now() - this.lastRefresh > 5000) this.refresh();
  }

  ngOnDestroy(): void {
    clearInterval(this.refreshTimer);
    clearTimeout(this.toastTimer);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (document.querySelector(':popover-open')) return;
      if (this.draft()) { this.draft.set(null); return; }
      if (this.pendingDelete()) { this.pendingDelete.set(null); return; }
      if (this.detailId() !== null) { this.detailId.set(null); return; }
      if (this.formOpen()) { this.closeForm(); return; }
      if (this.pendingToggle()) { this.pendingToggle.set(null); return; }
      this.profileId.set(null);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingToggle() || this.formOpen() || this.draft() || this.pendingDelete() || this.detailId() !== null || this.profileId() !== null) return;
    if (event.key === '/') { event.preventDefault(); this.searchInput?.nativeElement.focus(); }
    else if (event.key.toLowerCase() === 'n' && this.isManager()) {
      event.preventDefault();
      if (this.section() === 'accounts') this.openCreate(); else this.openClassForm();
    }
  }

  roleLabel(role: AccountRole): string {
    if (role === 'student') return 'Étudiant';
    if (role === 'teacher') return 'Enseignant';
    return role === 'super_admin' ? 'Super admin' : 'Manager';
  }

  setTab(tab: AccountTab): void {
    this.roleFilter.set(tab);
    if (tab === 'staff') { this.classFilter.set('all'); this.noPhoneOnly.set(false); this.selected.set([]); }
  }
  setQuery(event: Event): void { this.query.set((event.target as HTMLInputElement).value); }
  setSort(event: Event): void { this.sort.set((event.target as HTMLSelectElement).value as SortMode); }
  resetFilters(): void { this.query.set(''); this.roleFilter.set('all'); this.inactiveOnly.set(false); this.classFilter.set('all'); this.noPhoneOnly.set(false); }
  toggleProfile(id: number): void { this.profileId.update(c => c === id ? null : id); }

  openCreate(): void {
    this.editTarget.set(null);
    this.form = { name: '', email: '', phone: '', password: '', role: this.roleFilter() === 'staff' && this.isSuperAdmin() ? 'manager' : this.roleFilter() === 'teacher' ? 'teacher' : 'student', newPassword: '', classIds: [] };
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(a: Account): void {
    this.editTarget.set(a);
    this.form = { name: a.name, email: a.email, phone: a.phone ?? '', password: '', role: a.role, newPassword: '', classIds: [...idsOf(a)] };
    this.formError.set('');
    this.formOpen.set(true);
  }

  closeForm(): void { this.formOpen.set(false); this.editTarget.set(null); }

  submitForm(): void {
    const classIds = isStaff(this.form.role) ? [] : this.form.classIds;
    if (!isStaff(this.form.role) && !classIds.length && this.activeClasses().length) {
      this.formError.set('Choisissez au moins une classe.');
      return;
    }
    const phone = this.form.phone.replace(/[\s.-]/g, '');
    if ((!isStaff(this.form.role) || phone) && !/^(\d{8}|\+\d{8,15})$/.test(phone)) {
      this.formError.set('Saisissez 8 chiffres, ou un numéro avec indicatif (+216…).');
      return;
    }
    const others = this.svc.accounts().filter(a => a.id !== this.editTarget()?.id);
    const email = this.form.email.trim();
    const before = this.editTarget();
    if (email.toLowerCase() !== before?.email.toLowerCase() && others.some(a => a.email.toLowerCase() === email.toLowerCase())) {
      this.formError.set('Email déjà utilisé.');
      return;
    }
    if (phone && normalizePhone(phone) !== normalizePhone(before?.phone) && others.some(a => normalizePhone(a.phone) === normalizePhone(phone))) {
      this.formError.set('Numéro de téléphone déjà utilisé.');
      return;
    }
    // classId (la première) reste envoyé pour les règles actuelles du serveur
    const classes = { classId: classIds[0] ?? null, classIds };
    this.formBusy.set(true);
    this.formError.set('');
    const target = this.editTarget();
    if (target) {
      const update$ = this.svc.update(target.id, { name: this.form.name, email, role: this.form.role, ...classes, ...(phone ? { phone } : {}) });
      update$.subscribe({
        next: () => {
          if (this.form.newPassword) {
            this.svc.updatePassword(target.id, this.form.newPassword).subscribe({
              next: () => { this.formBusy.set(false); this.closeForm(); this.refresh(); this.notify('Compte mis à jour.'); },
              // le compte est déjà modifié, seul le mot de passe a échoué
              error: (e) => { this.formBusy.set(false); this.refresh(); this.formError.set(this.errorText(e)); },
            });
          } else {
            this.formBusy.set(false); this.closeForm(); this.refresh(); this.notify('Compte mis à jour.');
          }
        },
        error: (e) => { this.formBusy.set(false); this.formError.set(this.errorText(e)); },
      });
    } else {
      this.svc.create({ name: this.form.name, email, password: this.form.password, role: this.form.role, ...classes, ...(phone ? { phone } : {}) }).subscribe({
        next: () => { this.formBusy.set(false); this.closeForm(); this.refresh(); this.notify('Compte créé.'); },
        error: (e) => { this.formBusy.set(false); this.formError.set(this.errorText(e)); },
      });
    }
  }

  toggleConfirmed(): void {
    const a = this.pendingToggle();
    if (!a) return;
    this.svc.toggleActive(a.id).subscribe({
      next: (updated) => {
        this.pendingToggle.set(null);
        this.refresh();
        this.notify(`${a.name} — compte ${updated.isActive ? 'réactivé' : 'désactivé'}.`);
      },
      error: (e) => { this.pendingToggle.set(null); this.notify(e.error?.message ?? 'Erreur'); },
    });
  }

  async copyEmail(email: string): Promise<void> {
    try { await navigator.clipboard.writeText(email); this.notify('Email copié.'); }
    catch { this.notify('Copie impossible dans ce navigateur.'); }
  }

  exportCsv(): void {
    const rows = [
      ['Nom', 'Email', 'Téléphone', 'Classe', 'Rôle', 'Statut', 'Inscrit le'],
      ...this.filtered().map(a => [
        a.name, a.email, a.phone ?? '', this.classNames(a).join(', ') || 'Sans classe', this.roleLabel(a.role),
        a.isActive ? 'Actif' : 'Inactif',
        new Date(a.createdAt).toLocaleDateString('fr-FR'),
      ]),
    ];
    downloadCsv('comptes.csv', rows);
    this.notify(`${rows.length - 1} compte(s) exporté(s).`);
  }

  setSection(section: Section): void { this.section.set(section); this.query.set(''); this.profileId.set(null); }
  setClassFilter(event: Event): void {
    const v = this.text(event);
    this.classFilter.set(v === 'all' || v === 'none' ? v : Number(v));
  }
  setLevel(event: Event): void { this.levelFilter.set(this.text(event)); }
  showUnassigned(role: AccountFilter): void {
    this.resetFilters();
    this.roleFilter.set(role);
    this.classFilter.set('none');
    this.section.set('accounts');
  }

  text(event: Event): string { return (event.target as HTMLInputElement).value; }
  classNames(a: Member): string[] { return idsOf(a).map(id => this.className(id)); }
  otherClasses(a: Member): string { return idsOf(a).filter(id => id !== this.editingId()).map(id => this.className(id)).join(', '); }
  clashNames(a: Member): string { return idsOf(a).filter(id => this.clashes().has(id)).map(id => this.className(id)).join(', '); }
  toggleFormClass(id: number): void {
    const ids = this.form.classIds;
    this.form.classIds = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
    this.formError.set('');
  }
  className(id: number | null): string { return this.svc.classes().find(c => c.id === id)?.name ?? 'Sans classe'; }
  membersOf(classId: number, role?: AccountRole): Account[] {
    return this.svc.accounts().filter(a => idsOf(a).includes(classId) && (!role || a.role === role));
  }
  names(classId: number, role: AccountRole): string { return this.membersOf(classId, role).map(a => a.name).join(', '); }
  hours(s: Schedule): number { return weeklyHours(s); }
  hasDay(s: Schedule, day: number): boolean { return s.slots.some(x => x.day === day); }
  timeSummary(s: Schedule): string {
    const times = [...new Set(s.slots.map(x => `${x.start} – ${x.end}`))];
    return times.length === 1 ? times[0] : `${s.slots.length} créneaux`;
  }
  fillPct(c: SchoolClass): number { return Math.min(100, this.membersOf(c.id, 'student').length / c.capacity * 100); }
  modeLabel(s: Schedule): string {
    const label = MODES.find(m => m.id === s.mode)!.label;
    return s.mode === 'periodic' ? `${label} (tous les ${s.interval} ${s.unit === 'day' ? 'jour(s)' : 'semaine(s)'})` : label;
  }
  slotLines(s: Schedule): string[] {
    const byDay = new Map<number, string[]>();
    for (const x of s.slots) byDay.set(x.day, [...(byDay.get(x.day) ?? []), `${x.start} à ${x.end}`]);
    return [...byDay].map(([day, list]) => `${DAYS[day - 1]?.label ?? 'Chaque occurrence'} : ${list.join(', ')}`);
  }
  week(slots: Slot[]) {
    return DAYS.map(day => ({
      label: day.short,
      blocks: slots.filter(s => s.day === day.id).map(s => ({
        left: minutes(s.start) / 14.4,
        width: Math.max(0, minutes(s.end) - minutes(s.start)) / 14.4,
        title: `${s.start} à ${s.end}`,
      })),
    }));
  }

  openClassForm(source?: SchoolClass, duplicate = false): void {
    const draft = emptyDraft();
    if (source) {
      const s = source.schedule;
      const rangesOf = (day: number) => s.slots.filter(x => x.day === day).map(({ start, end }) => ({ start, end }));
      const days = [...new Set(s.slots.map(x => x.day))].filter(Boolean);
      Object.assign(draft, {
        name: duplicate ? `${source.name} (copie)` : source.name,
        level: source.level, capacity: source.capacity, active: source.active, mode: s.mode,
        days, ranges: rangesOf(s.slots[0]?.day ?? 1),
        perDay: s.mode === 'daily' ? Object.fromEntries(days.map(d => [d, rangesOf(d)])) : {},
        unit: s.unit ?? 'week', interval: s.interval ?? 2,
        startDate: s.startDate ?? '', endDate: s.endDate ?? '', exceptions: [...(s.exceptions ?? [])],
        memberIds: duplicate ? [] : this.membersOf(source.id).map(a => a.id),
      });
    }
    this.editingId.set(source && !duplicate ? source.id : null);
    this.step.set(0);
    this.memberQuery.set('');
    this.memberTab.set('student');
    this.formError.set('');
    this.formBusy.set(false);
    this.draft.set(draft);
  }

  patch(change: Partial<Draft>): void {
    this.formError.set('');
    this.draft.update(d => d && { ...d, ...change });
  }

  setMode(mode: ScheduleMode): void {
    const d = this.draft();
    if (!d || d.mode === mode) return;
    if (mode === 'daily') {
      // conserve l'horaire déjà saisi, jour par jour
      this.patch({ mode, perDay: Object.fromEntries(d.days.map(day => [day, d.ranges.map(r => ({ ...r }))])) });
    } else {
      this.patch({ mode, ...structuredClone(PRESETS[mode]) });
    }
  }

  setUnit(event: Event): void { this.patch({ unit: this.text(event) as 'day' | 'week' }); }
  daysFor(mode: ScheduleMode) { return mode === 'weekend' ? DAYS.slice(5) : DAYS; }
  toggleDay(day: number): void {
    const days = this.draft()!.days;
    this.patch({ days: days.includes(day) ? days.filter(x => x !== day) : [...days, day] });
  }

  private editRanges(day: number | null, change: (list: Range[]) => Range[]): void {
    const d = this.draft()!;
    if (day === null) this.patch({ ranges: change(d.ranges) });
    else this.patch({ perDay: { ...d.perDay, [day]: change(d.perDay[day] ?? []) } });
  }
  addRange(day: number | null): void {
    const evening = this.draft()!.mode === 'evening';
    this.editRanges(day, list => [...list, evening ? { start: '20:00', end: '21:00' } : list.length ? { start: '14:00', end: '16:00' } : { start: '08:00', end: '12:00' }]);
  }
  removeRange(day: number | null, index: number): void { this.editRanges(day, list => list.filter((_, i) => i !== index)); }
  setDuration(day: number | null, index: number, duration: number): void {
    this.editRanges(day, list => list.map((r, i) => i === index ? { ...r, end: addMinutes(r.start, duration) } : r));
  }
  after(start: string): string { return start ? addMinutes(start, 5) : ''; }
  lasts(r: Range, duration: number): boolean { return minutes(r.end) - minutes(r.start) === duration; }
  setRange(day: number | null, index: number, key: keyof Range, value: string): void {
    this.editRanges(day, list => list.map((r, i) => {
      if (i !== index) return r;
      const next = { ...r, [key]: value };
      // un début déplacé après la fin entraîne la fin, avec la même durée
      if (key === 'start' && value >= r.end) next.end = addMinutes(value, Math.max(60, minutes(r.end) - minutes(r.start)));
      return next;
    }));
  }

  recap(c: { name: string; level: string; capacity: number; active: boolean; schedule: Schedule }, members: Account[]) {
    const students = members.filter(a => a.role === 'student');
    const teachers = members.filter(a => a.role === 'teacher');
    const byDay = new Map<number, string[]>();
    for (const x of c.schedule.slots) byDay.set(x.day, [...(byDay.get(x.day) ?? []), `${x.start} – ${x.end}`]);
    return {
      name: c.name, level: c.level, capacity: c.capacity, active: c.active, schedule: c.schedule, students, teachers,
      fill: Math.min(100, students.length / c.capacity * 100),
      slots: [...byDay].map(([day, times]) => ({ label: DAYS[day - 1]?.label ?? 'Chaque occurrence', times })),
      groups: [
        { label: 'Enseignants', list: teachers, empty: 'Aucun enseignant affecté.' },
        { label: 'Élèves', list: students, empty: 'Aucun élève affecté.' },
      ],
      clashing: this.draft() ? members.filter(a => this.clashNames(a)).map(a => `${a.name} (${this.clashNames(a)})`) : [],
    };
  }

  goToWeek(iso: string): void { this.weekOffset.set(dayGap(monday(new Date()), monday(parseDay(iso))) / 7); }

  setMemberTab(tab: 'student' | 'teacher'): void { this.memberTab.set(tab); this.memberQuery.set(''); this.activeOption.set(0); }
  searchMember(event: Event): void { this.memberQuery.set(this.text(event)); this.activeOption.set(0); }
  addMember(id: number): void {
    this.toggleMember(id);
    this.memberQuery.set('');
    this.activeOption.set(0);
  }
  comboKey(event: KeyboardEvent): void {
    const list = this.suggestions();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!list.length) return;
      this.activeOption.update(i => (i + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
      document.getElementById(`opt-${list[this.activeOption()].id}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const choice = list[this.activeOption()];
      if (choice && !this.classFull()) this.addMember(choice.id);
    } else if (event.key === 'Escape' && this.memberQuery()) {
      // efface la recherche sans fermer le formulaire
      event.stopPropagation();
      this.memberQuery.set('');
      this.activeOption.set(0);
    }
  }

  toggleException(date: string): void {
    const list = this.draft()!.exceptions;
    this.patch({ exceptions: list.includes(date) ? list.filter(x => x !== date) : [...list, date].sort() });
  }
  removeException(date: string): void { this.patch({ exceptions: this.draft()!.exceptions.filter(x => x !== date) }); }
  toggleMember(id: number): void {
    const ids = this.draft()!.memberIds;
    this.patch({ memberIds: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id] });
  }

  submitClass(): void {
    const d = this.draft();
    if (!d || this.formBusy()) return;
    this.formBusy.set(true);
    const payload: ClassPayload = {
      name: d.name.trim(), level: d.level.trim(), capacity: d.capacity, active: d.active,
      schedule: toSchedule(d), memberIds: d.memberIds,
    };
    this.svc.saveClass(this.editingId(), payload).subscribe({
      next: (c) => { this.formBusy.set(false); this.draft.set(null); this.refresh(); this.notify(`Classe ${c.name} enregistrée.`); },
      error: (e) => { this.formBusy.set(false); this.formError.set(this.errorText(e)); },
    });
  }

  deleteConfirmed(): void {
    const c = this.pendingDelete();
    if (!c) return;
    this.pendingDelete.set(null);
    this.svc.removeClass(c.id).subscribe({
      next: () => { this.refresh(); this.notify(`Classe ${c.name} supprimée.`); },
      error: (e) => this.notify(e.error?.message ?? 'Erreur'),
    });
  }

  exportClasses(): void {
    downloadCsv('classes.csv', [
      ['Classe', 'Niveau', 'Élèves', 'Capacité', 'Enseignants', 'Heures/semaine', 'Horaire'],
      ...this.visibleClasses().map(c => [
        c.name, c.level, String(this.membersOf(c.id, 'student').length), String(c.capacity),
        this.names(c.id, 'teacher'), String(weeklyHours(c.schedule)), this.slotLines(c.schedule).join(' | '),
      ]),
    ]);
  }

  showMissing(id: 'inactive' | 'phone' | 'class'): void {
    this.resetFilters();
    if (id === 'inactive') this.inactiveOnly.set(true);
    else if (id === 'phone') this.noPhoneOnly.set(true);
    else this.classFilter.set('none');
  }
  day(iso: string): string { return frDay(iso); }
  exceptionText(s: Schedule): string { return (s.exceptions ?? []).map(frDay).join(', '); }
  canPhone(phone?: string | null): boolean { return /^(\d{8}|\+\d{8,15})$/.test((phone ?? '').replace(/[\s.-]/g, '')); }
  canEmail(email?: string | null): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? ''); }
  phoneIssue(phone?: string | null): string { return phone ? 'Numéro invalide' : 'Aucun numéro'; }
  whatsapp(phone: string): string { const n = phone.replace(/[\s.-]/g, ''); return `https://wa.me/${n.startsWith('+') ? n.slice(1) : '216' + n}`; }
  toggleSelected(id: number): void { this.selected.update(l => l.includes(id) ? l.filter(x => x !== id) : [...l, id]); }
  allVisibleIds(): number[] { return this.filtered().filter(a => !isStaff(a.role)).map(a => a.id); }

  async copyPhones(): Promise<void> {
    const list = this.svc.accounts().filter(a => this.selected().includes(a.id) && a.phone).map(a => a.phone);
    try { await navigator.clipboard.writeText(list.join(', ')); this.notify(`${list.length} numéro(s) copié(s).`); }
    catch { this.notify('Copie impossible dans ce navigateur.'); }
  }

  /** Un compte à la fois, pour que la capacité soit vérifiée à chaque ajout. */
  async bulkAssign(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const classId = Number(select.value);
    select.value = '';
    if (!classId || this.bulkBusy()) return;
    this.bulkBusy.set(true);
    const failed: number[] = [];
    let message = '';
    const ids = this.selected();
    for (const id of ids) {
      const account: Member | undefined = this.svc.accounts().find(a => a.id === id);
      const current = account ? idsOf(account) : [];
      if (current.includes(classId)) continue;
      const classes = { classId: current[0] ?? classId, classIds: [...current, classId] };
      try { await firstValueFrom(this.svc.update(id, classes)); }
      catch (e: any) { failed.push(id); message = e.error?.message ?? 'Erreur'; }
    }
    this.bulkBusy.set(false);
    this.refresh();
    this.selected.set(failed);
    this.notify(`${ids.length - failed.length} compte(s) affecté(s).${failed.length ? ` ${failed.length} refusé(s) : ${message}` : ''}`);
  }

  /** Le serveur renvoie un texte ou une liste de messages. */
  private errorText(e: any): string { return [e.error?.message ?? 'Erreur'].flat().join(' '); }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}