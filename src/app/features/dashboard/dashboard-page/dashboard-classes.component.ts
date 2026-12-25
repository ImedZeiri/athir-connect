import { Component, Input } from '@angular/core';
import { CalendarClass } from './dashboard-calendar.component';

const DAYS = ['Jour', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const COLORS = ['#2f5fd0', '#d97a1f', '#15803d', '#9333ea', '#be185d', '#0e7490', '#b45309', '#4f46e5'];
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

@Component({
  selector: 'app-dashboard-classes',
  standalone: true,
  template: `
    <h2>{{ title }} @if (classes?.length) { <span>{{ classes!.length }}</span> }</h2>
    <div class="list">
      @for (c of cards; track c.id) {
        <article [style.--c]="c.color" [class.off]="!c.active">
          <header>
            <h3 [title]="c.name">{{ c.name }}</h3>
            @if (c.level) { <span class="level">{{ c.level }}</span> }
          </header>
          <ul>
            @for (d of c.days; track d.day) {
              <li><b>{{ d.label }}</b><span>@for (t of d.times; track $index) { <em>{{ t }}</em> }</span></li>
            }
          </ul>
          <footer>{{ c.summary }}@if (!c.active) { <strong>Archivée</strong> }</footer>
        </article>
      } @empty {
        <p>{{ classes === undefined ? 'Chargement…' : classes === null ? 'Impossible de charger vos classes.' : 'Aucune classe ne vous est affectée.' }}</p>
      }
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; color: var(--ink); }
    h2 { display: flex; align-items: center; gap: 7px; margin: 0 0 8px; font-size: .84rem; }
    h2 span { padding: 0 7px; border-radius: 99px; background: var(--navy-soft); font-size: .66rem; line-height: 17px; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); gap: 10px; }
    article { display: flex; min-width: 0; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-top: 3px solid var(--c); border-radius: 10px; background: var(--surface); }
    article.off { opacity: .6; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    h3 { margin: 0; overflow: hidden; font-size: .78rem; text-overflow: ellipsis; white-space: nowrap; }
    .level { padding: 2px 7px; border-radius: 6px; background: color-mix(in srgb, var(--c) 12%, var(--surface)); font-size: .62rem; font-weight: 700; white-space: nowrap; }
    ul { flex: 1; margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; font-size: .68rem; }
    li + li { border-top: 1px solid var(--border-subtle); }
    li span { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    em { padding: 1px 6px; border-radius: 5px; background: var(--navy-soft); font-style: normal; font-variant-numeric: tabular-nums; }
    footer { display: flex; justify-content: space-between; color: var(--muted); font-size: .63rem; }
    p { margin: 0; padding: 16px; color: var(--muted); font-size: .7rem; }
    /* finitions : couleurs, ombres et survol uniquement */
    article { background: linear-gradient(160deg, color-mix(in srgb, var(--c) 6%, var(--surface)), var(--surface) 55%); box-shadow: 0 1px 2px rgb(11 20 38 / 5%); transition: box-shadow .15s; }
    article:hover { box-shadow: 0 6px 16px rgb(11 20 38 / 8%); }
    em { background: color-mix(in srgb, var(--c) 10%, var(--surface)); }
  `],
})
export class DashboardClassesComponent {
  @Input() title = 'Mes classes';
  @Input() classes: CalendarClass[] | null | undefined;

  get cards() {
    const sorted = [...(this.classes ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    return sorted.map((c, i) => {
      const s = c.schedule;
      const days = [...new Set(s.slots.map((x) => x.day))].sort().map((day) => ({
        day, label: DAYS[day],
        times: s.slots.filter((x) => x.day === day).map((x) => `${x.start} – ${x.end}`),
      }));
      const hours = Math.round(s.slots.reduce((n, x) => n + minutes(x.end) - minutes(x.start), 0) / 6) / 10;
      const every = s.interval || 1;
      const rhythm = s.mode !== 'periodic' ? 'par semaine' : `tous les ${every} ${s.unit === 'day' ? 'jour(s)' : 'semaine(s)'}`;
      return { ...c, color: COLORS[i % COLORS.length], days, summary: `${hours} h ${rhythm}` };
    });
  }
}