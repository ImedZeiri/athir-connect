import { Component, Input } from '@angular/core';

export interface CalendarClass {
  id: number; name: string; level?: string; active: boolean;
  schedule: {
    mode?: string; unit?: string; interval?: number; startDate?: string; endDate?: string; exceptions?: string[];
    slots: { day: number; start: string; end: string }[];
  };
}
export interface CalendarMeeting { id: string; title: string; host: string; status: string; startsAt?: string | Date; classId?: number | null; durationMinutes?: number; }
interface Item { start: string; end: string; title: string; detail: string; color: string; live?: boolean; }
interface Block extends Item { from: number; to: number; lane: number; lanes: number; }

const HOUR_PX = 34;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const time = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Les séances qui se chevauchent se partagent la largeur du jour. */
function layout(items: Item[]): Block[] {
  const blocks: Block[] = items
    .map((e) => ({ ...e, from: minutes(e.start), to: Math.max(minutes(e.end), minutes(e.start) + 30), lane: 0, lanes: 1 }))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  let group: Block[] = [], ends: number[] = [], groupEnd = 0;
  const close = () => group.forEach((b) => (b.lanes = ends.length));
  for (const b of blocks) {
    if (b.from >= groupEnd) { close(); group = []; ends = []; }
    const free = ends.findIndex((end) => end <= b.from);
    b.lane = free < 0 ? ends.length : free;
    ends[b.lane] = b.to;
    group.push(b);
    groupEnd = Math.max(groupEnd, b.to);
  }
  close();
  return blocks;
}

/** Mêmes couleurs et mêmes règles de récurrence que la page Comptes. */
const COLORS = ['#2f5fd0', '#d97a1f', '#15803d', '#9333ea', '#be185d', '#0e7490', '#b45309', '#4f46e5'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const weekDay = (d: Date) => (d.getDay() + 6) % 7 + 1;
const monday = (d: Date) => addDays(d, 1 - weekDay(d));
const dayGap = (a: Date, b: Date) =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);

function slotsOn(s: CalendarClass['schedule'], date: Date) {
  const key = iso(date);
  if ((s.startDate && key < s.startDate.slice(0, 10)) || (s.endDate && key > s.endDate.slice(0, 10))) return [];
  if (s.exceptions?.some((x) => x.slice(0, 10) === key)) return [];
  if (s.mode === 'periodic' && s.startDate) {
    const start = parseDay(s.startDate), every = s.interval || 1;
    if (s.unit === 'day') return dayGap(start, date) % every === 0 ? s.slots : [];
    if ((dayGap(monday(start), monday(date)) / 7) % every !== 0) return [];
  }
  return s.slots.filter((x) => x.day === weekDay(date));
}

@Component({
  selector: 'app-dashboard-calendar',
  standalone: true,
  template: `
    @if (view; as v) {
      <header>
        <div><h2>{{ v.title }}</h2><p>{{ v.count }} séance(s), {{ v.hours }} h cette semaine</p></div>
        <nav aria-label="Changer de semaine">
          <button type="button" (click)="move(-1)" aria-label="Semaine précédente">‹</button>
          <button type="button" [disabled]="!offset" (click)="move(-offset)">Aujourd’hui</button>
          <button type="button" (click)="move(1)" aria-label="Semaine suivante">›</button>
        </nav>
      </header>
      <div class="scroll">
        <div class="board">
          <div class="corner"></div>
          @for (d of v.days; track d.key) {
            <div class="day" [class.today]="d.today">{{ d.label }} <b>{{ d.num }}</b></div>
          }
          <div class="axis" [style.height.px]="v.height">
            @for (h of v.ticks; track h.label) { <span [style.top.px]="h.top">{{ h.label }}</span> }
          </div>
          @for (d of v.days; track d.key) {
            <div class="col" [class.today]="d.today" [style.height.px]="v.height" [style.background-size]="'100% ' + hourPx + 'px'">
              @for (e of d.blocks; track $index) {
                <button type="button" class="event" [class.short]="e.to - e.from < 75" [style.--c]="e.color"
                  [style.top.px]="(e.from - v.start) / 60 * hourPx" [style.height.px]="(e.to - e.from) / 60 * hourPx - 2"
                  [style.left.%]="e.lane / e.lanes * 100" [style.width.%]="100 / e.lanes"
                  [title]="e.title + ', ' + e.start + ' – ' + e.end" (click)="selected = { day: d.full, item: e }">
                  <strong>@if (e.live) { <i></i> }{{ e.title }}</strong>
                  <span>{{ e.start }} – {{ e.end }}</span>
                </button>
              }
              @if (d.today && v.nowTop !== null) { <div class="now" [style.top.px]="v.nowTop"></div> }
            </div>
          }
        </div>
      </div>
      @if (selected; as s) {
        <footer [style.--c]="s.item.color">
          <div><strong>{{ s.item.title }}</strong><p>{{ s.day }}, {{ s.item.start }} – {{ s.item.end }}. {{ s.item.detail }}@if (s.item.live) { , en direct }</p></div>
          <button type="button" (click)="selected = null" aria-label="Fermer le détail">×</button>
        </footer>
      } @else if (!v.count) {
        <footer><p>Aucune activité cette semaine.</p></footer>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--ink); }
    h2, p { margin: 0; } h2 { font-size: .82rem; } p { color: var(--muted); font-size: .64rem; }
    header, footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 12px; }
    nav { display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: var(--navy-soft); }
    nav button, footer button { height: 24px; min-width: 26px; padding: 0 9px; border: 0; border-radius: 7px; background: var(--surface); color: var(--ink); font: inherit; font-size: .66rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: .5; cursor: default; }
    button:focus-visible { outline: 2px solid var(--navy); outline-offset: 1px; }
    .scroll { max-height: 400px; overflow: auto; border-top: 1px solid var(--border); }
    .board { display: grid; min-width: 620px; grid-template-columns: 42px repeat(7, minmax(0, 1fr)); }
    .corner, .day { position: sticky; top: 0; z-index: 3; border-bottom: 1px solid var(--border); background: var(--surface); }
    .day { padding: 5px 2px; color: var(--muted); font-size: .64rem; text-align: center; text-transform: capitalize; }
    .day b { display: inline-grid; width: 20px; height: 20px; margin-left: 2px; place-items: center; border-radius: 50%; color: var(--ink); }
    .day.today b { background: var(--navy); color: #fff; }
    .axis { position: relative; margin-block: 0; }
    .axis span { position: absolute; right: 6px; color: var(--muted); font-size: .56rem; font-variant-numeric: tabular-nums; }
    .col { position: relative; border-left: 1px solid var(--border-subtle); background-image: linear-gradient(var(--border-subtle) 1px, transparent 1px); }
    .col.today { background-color: color-mix(in srgb, var(--navy) 4%, var(--surface)); }
    .event { position: absolute; box-sizing: border-box; display: flex; min-width: 0; flex-direction: column; align-items: flex-start; overflow: hidden; margin: 1px 0 0; padding: 2px 5px; border: 1px solid var(--surface); border-left: 3px solid var(--c); border-radius: 6px; background: color-mix(in srgb, var(--c) 16%, var(--surface)); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .event:hover { z-index: 2; background: color-mix(in srgb, var(--c) 28%, var(--surface)); }
    .event strong, .event span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .event strong { font-size: .62rem; } .event span { color: var(--muted); font-size: .56rem; }
    .event.short span { display: none; }
    .event i { display: inline-block; width: 6px; height: 6px; margin-right: 3px; border-radius: 50%; background: #16a34a; }
    .now { position: absolute; right: 0; left: 0; z-index: 2; height: 2px; background: #ef4444; pointer-events: none; }
    footer { border-top: 1px solid var(--border); }
    footer strong { display: inline-block; padding-left: 7px; border-left: 3px solid var(--c); font-size: .74rem; }
    /* finitions : couleurs, ombres et survol uniquement */
    :host { box-shadow: 0 1px 2px rgb(11 20 38 / 5%); }
    header { background: linear-gradient(180deg, color-mix(in srgb, var(--navy) 4%, var(--surface)), var(--surface)); }
    nav button, footer button { box-shadow: 0 1px 2px rgb(11 20 38 / 10%); }
    nav button:not(:disabled):hover, footer button:hover { background: color-mix(in srgb, var(--navy) 9%, var(--surface)); }
    .day.today { box-shadow: inset 0 2px 0 var(--navy); color: var(--ink); font-weight: 700; }
    .event { box-shadow: 0 1px 2px rgb(11 20 38 / 8%); transition: background-color .15s, box-shadow .15s; }
    .event:hover { box-shadow: 0 4px 12px rgb(11 20 38 / 16%); }
    .now::before { content: ''; position: absolute; top: -2px; left: 0; width: 6px; height: 6px; border-radius: 50%; background: #ef4444; }
    footer { background: color-mix(in srgb, var(--navy) 3%, var(--surface)); }
  `],
})
export class DashboardCalendarComponent {
  @Input() classes: CalendarClass[] = [];
  @Input() meetings: CalendarMeeting[] = [];
  readonly hourPx = HOUR_PX;
  offset = 0;
  selected: { day: string; item: Item } | null = null;

  move(weeks: number): void {
    this.offset += weeks;
    this.selected = null;
  }

  get view() {
    const days = this.days.map((d) => ({ ...d, blocks: layout(d.items) }));
    const all = days.flatMap((d) => d.blocks);
    // plage horaire ajustée aux séances de la semaine
    const start = Math.floor(Math.min(8 * 60, ...all.map((b) => b.from)) / 60) * 60;
    const end = Math.ceil(Math.max(18 * 60, ...all.map((b) => b.to)) / 60) * 60;
    const now = new Date(), current = now.getHours() * 60 + now.getMinutes();
    const f = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    return {
      days, start, count: all.length,
      hours: Math.round(all.reduce((n, b) => n + b.to - b.from, 0) / 6) / 10,
      title: `${f(this.first)} au ${f(addDays(this.first, 6))}`,
      height: ((end - start) / 60) * HOUR_PX,
      ticks: Array.from({ length: (end - start) / 60 }, (_, i) => ({ label: time(start + i * 60), top: i * HOUR_PX })),
      nowTop: current >= start && current <= end ? ((current - start) / 60) * HOUR_PX : null,
    };
  }


  private get first(): Date { return addDays(monday(new Date()), this.offset * 7); }

  get days() {
    const sorted = [...this.classes].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(this.first, i), key = iso(date);
      const items: Item[] = [];
      const covered = new Set<string>();
      for (const m of this.meetings) {
        if (!m.startsAt || iso(new Date(m.startsAt)) !== key) continue;
        const s = new Date(m.startsAt);
        const start = `${pad(s.getHours())}:${pad(s.getMinutes())}`;
        if (m.classId) covered.add(`${m.classId} ${start}`);
        items.push({ start, end: time(Math.min(minutes(start) + (m.durationMinutes || 60), 24 * 60)), title: m.title, detail: m.host, color: '#111e36', live: m.status === 'live' });
      }
      sorted.forEach((c, n) => {
        if (!c.active) return;
        for (const x of slotsOn(c.schedule, date)) {
          // la réunion créée pour la séance remplace le créneau
          if (covered.has(`${c.id} ${x.start}`)) continue;
          items.push({ start: x.start, end: x.end, title: c.name, detail: c.level ?? 'Cours', color: COLORS[n % COLORS.length] });
        }
      });
      return {
        key, today: key === iso(new Date()), num: date.getDate(),
        full: date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
        label: date.toLocaleDateString('fr-FR', { weekday: 'short' }),
        items: items.sort((a, b) => a.start.localeCompare(b.start)),
      };
    });
  }
}