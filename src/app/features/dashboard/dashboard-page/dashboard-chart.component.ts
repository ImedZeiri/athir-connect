import { Component, Input } from '@angular/core';

export interface Point { label: string; value: number; max?: number; }
/** data : undefined = chargement, null = erreur. */
export interface Chart { title: string; type: 'columns' | 'donut' | 'bars'; unit: string; data: Point[] | null | undefined; }

const COLORS = ['#111e36', '#3b82f6', '#22c55e', '#f59e0b', '#94a3b8', '#8b5cf6'];

@Component({
  selector: 'app-dashboard-chart',
  standalone: true,
  template: `
    <h2>{{ chart.title }}</h2>
    @if (!chart.data || !total) {
      <p class="empty">{{ chart.data === undefined ? 'Chargement…' : chart.data === null ? 'Impossible de charger ces données.' : 'Pas encore de données.' }}</p>
    } @else if (chart.type === 'columns') {
      <ul class="columns">
        @for (p of chart.data; track $index) {
          <li><b>{{ p.value }}</b><span><i [style.height.%]="p.value / peak * 100"></i></span><small>{{ p.label }}</small></li>
        }
      </ul>
      <p class="unit">{{ chart.unit }}</p>
    } @else if (chart.type === 'donut') {
      <div class="donut-box">
        <div class="ring" [style.background]="gradient" aria-hidden="true"><strong>{{ total }}</strong></div>
        <ul>
          @for (p of chart.data; track p.label; let i = $index) {
            <li><i [style.background]="color(i)"></i>{{ p.label }}<b>{{ p.value }}</b></li>
          }
        </ul>
      </div>
      <p class="unit">{{ chart.unit }}</p>
    } @else {
      <ul class="bars">
        @for (p of chart.data; track $index) {
          <li><div>{{ p.label }}<b>{{ p.value }}{{ p.max ? ' / ' + p.max : '' }} {{ chart.unit }}</b></div>
            <span><i [style.width.%]="width(p)" [class.full]="p.max && p.value >= p.max"></i></span></li>
        }
      </ul>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--ink); }
    h2 { margin: 0 0 12px; font-size: .82rem; } ul { margin: 0; padding: 0; list-style: none; }
    .empty, .unit { margin: 8px 0 0; color: var(--muted); font-size: .68rem; text-align: center; }
    .columns { display: flex; gap: 8px; height: 170px; }
    .columns li { display: flex; flex: 1; min-width: 0; flex-direction: column; align-items: center; gap: 4px; font-size: .62rem; }
    .columns span { display: flex; flex: 1; width: 100%; max-width: 34px; align-items: flex-end; border-bottom: 1px solid var(--border); }
    .columns i { width: 100%; border-radius: 5px 5px 0 0; background: #3b82f6; }
    .donut-box { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 16px; }
    .ring { display: grid; width: 128px; height: 128px; place-items: center; border-radius: 50%; }
    .ring strong { display: grid; width: 88px; height: 88px; place-items: center; border-radius: 50%; background: var(--surface); font-size: 1.1rem; }
    .donut-box ul { flex: 1; min-width: 130px; }
    .donut-box li { display: flex; align-items: center; gap: 7px; padding: 3px 0; font-size: .7rem; }
    .donut-box li i { width: 8px; height: 8px; border-radius: 3px; } b { font-variant-numeric: tabular-nums; }
    .donut-box li b, .bars b { margin-left: auto; }
    .bars li { margin-bottom: 10px; font-size: .7rem; } .bars div { display: flex; gap: 8px; margin-bottom: 4px; }
    .bars span { display: block; height: 7px; overflow: hidden; border-radius: 7px; background: var(--navy-tint); }
    .bars i { display: block; height: 100%; background: var(--navy); } .bars i.full { background: #f59e0b; }
    :host { padding: 16px; border-radius: 14px; } h2 { margin-bottom: 16px; font-size: .92rem; }
    .empty { display: grid; min-height: 130px; place-content: center; font-size: .76rem; }
    .unit { margin-top: 12px; font-size: .7rem; }
    .columns li { font-size: .7rem; } .columns i { min-height: 2px; border-radius: 6px 6px 0 0; }
    .columns li:last-child i { background: var(--navy); }
    .donut-box li, .bars li { font-size: .76rem; }
    :host { padding: 12px 14px; border-radius: 12px; } h2 { margin-bottom: 10px; font-size: .78rem; }
    .columns { height: 140px; } .columns i { width: min(60%, 26px); margin-inline: auto; border-radius: 4px 4px 0 0; background: #2f5fd0; }
    .ring { width: 92px; height: 92px; } .ring strong { width: 64px; height: 64px; font-size: .95rem; }
    .donut-box li, .bars li { font-size: .66rem; } .bars span { height: 5px; }
    .empty { min-height: 100px; }
    :host { padding: 14px 16px; border-radius: 14px; } h2 { font-size: .86rem; }
    .columns { height: 160px; } .columns li:last-child i { background: var(--navy); }
    :host { padding: 10px 12px; border-radius: 10px; } h2 { margin-bottom: 8px; font-size: .76rem; }
    .columns { height: 112px; } .ring { width: 78px; height: 78px; } .ring strong { width: 54px; height: 54px; font-size: .82rem; }
    .empty { min-height: 72px; }
    /* finitions : couleurs, ombres et survol uniquement */
    :host { box-shadow: 0 1px 2px rgb(11 20 38 / 5%); transition: border-color .15s, box-shadow .15s; }
    :host:hover { border-color: color-mix(in srgb, var(--navy) 22%, var(--border)); box-shadow: 0 6px 16px rgb(11 20 38 / 7%); }
    h2::before { content: ''; display: inline-block; width: 3px; height: .85em; margin-right: 7px; border-radius: 3px; background: var(--navy); vertical-align: -.08em; }
    .columns i { background: linear-gradient(180deg, #5b8def, #2f5fd0); }
    .columns li:last-child i { background: linear-gradient(180deg, color-mix(in srgb, var(--navy) 75%, #3b82f6), var(--navy)); }
    .columns li:hover i { filter: brightness(1.15); }
    .bars i { border-radius: inherit; background: linear-gradient(90deg, var(--navy), #3b82f6); }
    .bars i.full { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
    .donut-box li { border-radius: 6px; }
    .donut-box li:hover { background: var(--navy-soft); }
  `],
})
export class DashboardChartComponent {
  @Input({ required: true }) chart!: Chart;
  get total() { return Math.round((this.chart.data ?? []).reduce((s, p) => s + p.value, 0) * 10) / 10; }
  get peak() { return Math.max(1, ...(this.chart.data ?? []).map((p) => p.value)); }
  color(i: number) { return COLORS[i % COLORS.length]; }
  width(p: Point) { return Math.min(100, (p.value / (p.max || this.peak)) * 100); }
  get gradient() {
    let at = 0;
    const stops = (this.chart.data ?? []).map((p, i) => `${this.color(i)} ${at}% ${(at += (p.value / this.total) * 100)}%`);
    return `conic-gradient(${stops.join(',')})`;
  }
}