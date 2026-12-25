import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingsService } from '../../../core/services/meetings.service';
import {
  MeetIconComponent,
  MEETING_THEME,
  IconName,
} from '../shared/meetings-shared';
import {
  Account,
  Comment,
  Conversation,
  DashboardApi,
  NextClass,
  Recording,
  Registration,
  SchoolClass,
  SiteStatus,
  Storage,
} from '../../../core/services/dashboard-api.service';
import { Chart, DashboardChartComponent } from './dashboard-chart.component';

/** À adapter à vos routes Angular. */
const ROUTES = {
  meetings: '/meetings',
  chat: '/chat',
  recordings: '/recordings',
  enrollments: '/enrollments',
  users: '/users',
  classes: '/classes',
  archive: '/archive',
  site: '/home-admin',
};
const DAYS = [
  'Chaque jour prévu',
  'Lun',
  'Mar',
  'Mer',
  'Jeu',
  'Ven',
  'Sam',
  'Dim',
];

interface Row {
  key: string | number;
  title: string;
  sub?: string;
  tag?: string;
  action?: { label: string; run: () => void };
}
/** rows : undefined = chargement, null = erreur. */
interface Panel {
  title: string;
  rows: Row[] | null | undefined;
  empty: string;
  link: string;
}
interface Metric {
  label: string;
  value: string;
  note: string;
  icon: IconName;
  color: string;
}

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [MeetIconComponent, DashboardChartComponent],
  template: `
    <div class="dash">
      <header class="page-header">
        <div>
          <span class="kicker">{{ dateLabel }} · {{ roleLabel() }}</span>
          <h1>{{ greeting }}, {{ user()?.name }}</h1>
        </div>
        <button
          type="button"
          class="btn btn-outline"
          style="margin-left:auto"
          (click)="refresh()"
        >
          Actualiser
        </button>
        <div class="hero-avatar">{{ user()?.avatar }}</div>
      </header>

      <section class="metrics" aria-label="Indicateurs">
        @for (m of metrics(); track m.label) {
          <article class="metric-card" [style.--c]="m.color">
            <div class="metric-heading">
              <span>{{ m.label }}</span
              ><span class="metric-icon"
                ><app-meet-icon [name]="m.icon"
              /></span>
            </div>
            <div class="metric-value">{{ m.value }}</div>
            <div class="metric-annotation">{{ m.note }}</div>
          </article>
        }
      </section>

      <section
        aria-label="Graphiques"
        style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))"
      >
        @for (c of charts(); track c.title) {
          <app-dashboard-chart [chart]="c" />
        }
      </section>

      <div class="grid">
        <div class="main">
          @for (p of mainPanels(); track p.title) {
            <section class="panel">
              <div class="panel-head">
                <h2>{{ p.title }}</h2>
                <button
                  type="button"
                  class="btn btn-outline"
                  (click)="open(p.link)"
                >
                  Tout voir
                </button>
              </div>
              <ul class="rows">
                @for (r of p.rows; track r.key) {
                  <li class="row">
                    <div class="row-text">
                      <strong>{{ r.title }}</strong
                      ><small>{{ r.sub }}</small>
                    </div>
                    @if (r.tag) {
                      <span class="tag">{{ r.tag }}</span>
                    }
                    @if (r.action) {
                      <button
                        type="button"
                        class="btn btn-primary"
                        (click)="r.action.run()"
                      >
                        {{ r.action.label }}
                      </button>
                    }
                  </li>
                } @empty {
                  <li class="empty">
                    {{
                      p.rows === undefined
                        ? 'Chargement…'
                        : p.rows === null
                          ? 'Impossible de charger ces données. Rechargez la page.'
                          : p.empty
                    }}
                  </li>
                }
              </ul>
            </section>
          }
        </div>

        <aside class="side">
          @if (spotlight(); as s) {
            <section class="spotlight">
              <span class="spot-tag" [class.live]="s.live">{{
                s.live ? 'En direct maintenant' : 'Prochaine séance'
              }}</span>
              <h2>{{ s.title }}</h2>
              <p>{{ s.sub }}</p>
              <button type="button" class="btn" (click)="open(routes.meetings)">
                {{ s.live ? 'Rejoindre' : 'Voir les réunions' }}
              </button>
            </section>
          }
          <section class="panel">
            <div class="panel-head"><h2>Accès rapide</h2></div>
            <div class="quick">
              @for (q of quickActions(); track q.title) {
                <button type="button" class="quick-btn" (click)="open(q.link)">
                  <span class="quick-icon"
                    ><app-meet-icon [name]="q.icon"
                  /></span>
                  <span class="quick-text"
                    ><strong>{{ q.title }}</strong></span
                  >
                </button>
              }
            </div>
          </section>
        </aside>
      </div>

      @if (toast(); as msg) {
        <div class="toast" role="status">{{ msg }}</div>
      }
    </div>
  `,
  styles: [
    MEETING_THEME,
    `
      :host {
        min-height: 100%;
        background: var(--canvas);
      }
      svg {
        width: 100%;
        height: 100%;
      }
      h1,
      h2,
      h3,
      p,
      em {
        margin: 0;
        font-style: normal;
      }
      button {
        font: inherit;
      }
      .dash {
        display: flex;
        width: min(1200px, 100%);
        min-height: 100dvh;
        flex-direction: column;
        gap: 12px;
        margin: 0 auto;
        padding: 16px clamp(12px, 2.5vw, 24px) 32px;
      }

      /* ── En-tête (même rythme que la page Réunions) ── */
      .page-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .page-header h1 {
        margin: 3px 0 2px;
        font-size: 1.3rem;
        letter-spacing: -0.025em;
      }
      .subtitle {
        color: var(--muted);
        font-size: 0.74rem;
      }
      .ph-right {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .connection {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 9px;
        border-radius: 99px;
        background: #dcfce7;
        color: #15803d;
        font-size: 0.6rem;
        font-weight: 750;
      }
      .connection i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--online);
      }
      .hero-avatar {
        display: grid;
        width: 32px;
        height: 32px;
        place-items: center;
        border-radius: 50%;
        background: var(--navy);
        color: #fff;
        font-size: 0.6rem;
        font-weight: 800;
      }

      /* ── Indicateurs ── */
      .metrics {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
      }
      .metric-card,
      .panel {
        min-width: 0;
        border: 1px solid var(--border);
        border-radius: 12px;
        background: var(--surface);
      }
      .metric-card {
        position: relative;
        display: flex;
        flex-direction: column;
        padding: 12px 14px 10px;
        overflow: hidden;
        transition:
          border-color 140ms ease,
          box-shadow 140ms ease;
        animation: card-in 240ms ease-out backwards;
      }
      .metric-card::before {
        content: '';
        position: absolute;
        left: 0;
        top: 12px;
        bottom: 12px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--c);
      }
      .metric-card:hover {
        border-color: #c7d2e5;
        box-shadow: 0 8px 20px rgb(17 30 54 / 8%);
      }
      .metric-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        color: var(--ink-secondary);
        font-size: 0.68rem;
        font-weight: 650;
      }
      .metric-icon {
        display: grid;
        width: 26px;
        height: 26px;
        flex: 0 0 26px;
        place-items: center;
        border-radius: 8px;
        background: var(--navy-soft);
        color: var(--navy);
      }
      .metric-icon app-meet-icon {
        width: 14px;
        height: 14px;
      }
      .metric-value {
        margin: 7px 0 5px;
        color: var(--ink);
        font-size: clamp(1.3rem, 2.2vw, 1.55rem);
        font-weight: 800;
        letter-spacing: -0.03em;
        line-height: 1.1;
      }
      .metric-foot {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .delta {
        padding: 1px 7px;
        border-radius: 99px;
        font-size: 0.58rem;
        font-weight: 750;
      }
      .delta.positive {
        background: #dcfce7;
        color: #15803d;
      }
      .delta.negative {
        background: #fef3c7;
        color: #92400e;
      }
      .delta.neutral {
        background: var(--navy-soft);
        color: var(--ink-secondary);
      }
      .metric-annotation {
        margin-top: 6px;
        color: var(--muted);
        font-size: 0.62rem;
        line-height: 1.35;
      }

      /* ── Panneaux ── */
      .panel {
        padding: 11px 12px;
      }
      .panel-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 8px;
      }
      .panel-head h2 {
        color: var(--ink);
        font-size: 0.78rem;
        font-weight: 800;
        letter-spacing: -0.01em;
      }
      .kicker + h2 {
        margin-top: 3px;
      }
      .panel-head p {
        margin-top: 2px;
        color: var(--muted);
        font-size: 0.62rem;
      }
      .count {
        display: grid;
        min-width: 22px;
        height: 18px;
        place-items: center;
        padding: 0 6px;
        border-radius: 99px;
        background: var(--navy-tint);
        color: var(--navy);
        font-size: 0.6rem;
        font-weight: 800;
      }
      .alert-count {
        padding: 2px 8px;
        border-radius: 99px;
        background: #fef3c7;
        color: #92400e;
        font-size: 0.58rem;
        font-weight: 800;
        white-space: nowrap;
      }
      .trend {
        padding: 2px 8px;
        border-radius: 99px;
        background: #dcfce7;
        color: #15803d;
        font-size: 0.62rem;
        font-weight: 750;
        white-space: nowrap;
      }
      .trend.down {
        background: #fef3c7;
        color: #92400e;
      }
      .hint {
        margin: -2px 0 6px;
        color: var(--muted);
        font-size: 0.64rem;
      }

      /* ── Graphique revenus ── */
      .chart-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.75fr) minmax(250px, 1fr);
        gap: 10px;
      }
      .chart-wrapper {
        display: flex;
        gap: 8px;
        margin-top: 6px;
      }
      .chart-y {
        display: flex;
        width: 26px;
        height: 170px;
        flex-direction: column;
        align-items: flex-end;
        justify-content: space-between;
        margin-top: -5px;
        color: var(--muted);
        font-size: 0.58rem;
        font-variant-numeric: tabular-nums;
      }
      .chart-area {
        min-width: 0;
        flex: 1;
      }
      .plot {
        position: relative;
        height: 170px;
      }
      .plot svg {
        position: absolute;
        inset: 0;
        overflow: visible;
      }
      .cols {
        position: absolute;
        inset: 0;
        display: flex;
      }
      .col {
        position: relative;
        flex: 1;
        outline: 0;
        cursor: crosshair;
      }
      .col .guide {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 50%;
        width: 0;
        border-left: 1px dashed transparent;
        transition: border-color 0.15s;
      }
      .col .dot {
        position: absolute;
        left: 50%;
        width: 9px;
        height: 9px;
        margin: -4.5px 0 0 -4.5px;
        border: 2px solid var(--accent);
        border-radius: 50%;
        background: #fff;
        transition:
          transform 0.15s,
          background 0.15s;
      }
      .col.is-active .guide {
        border-color: #bfd3f7;
      }
      .col.is-active .dot {
        background: var(--accent);
        box-shadow: 0 0 0 4px rgb(59 130 246 / 18%);
        transform: scale(1.3);
      }
      .tip {
        position: absolute;
        z-index: 2;
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 6px 9px;
        border-radius: 8px;
        background: var(--navy-deep);
        color: #fff;
        box-shadow: 0 12px 30px rgb(11 20 38 / 35%);
        pointer-events: none;
        transform: translate(-50%, calc(-100% - 12px));
        transition:
          left 0.18s,
          top 0.18s;
        white-space: nowrap;
      }
      .tip small {
        color: #9db1d1;
        font-size: 0.58rem;
        font-weight: 600;
      }
      .tip strong {
        font-size: 0.76rem;
        font-weight: 800;
      }
      .tip em {
        color: #86efac;
        font-size: 0.58rem;
        font-weight: 800;
      }
      .tip em.down {
        color: #fcd34d;
      }
      .x-axis {
        display: flex;
        padding-top: 7px;
        color: var(--muted);
        font-size: 0.62rem;
      }
      .x-axis span {
        flex: 1;
        text-align: center;
        transition: color 0.15s;
      }
      .x-axis span.is-active {
        color: var(--navy);
        font-weight: 800;
      }

      /* ── Donut ── */
      .donut-wrap {
        display: grid;
        place-items: center;
        margin: 6px 0 14px;
      }
      .donut {
        position: relative;
        display: grid;
        width: 132px;
        aspect-ratio: 1;
        place-items: center;
        border-radius: 50%;
      }
      .donut::before {
        content: '';
        position: absolute;
        inset: 17px;
        border-radius: 50%;
        background: var(--surface);
        box-shadow: inset 0 0 0 1px var(--border-subtle);
      }
      .donut-center {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .donut-center strong {
        color: var(--ink);
        font-size: 1.35rem;
        font-weight: 800;
        letter-spacing: -0.03em;
      }
      .donut-center small {
        margin-top: 1px;
        color: var(--muted);
        font-size: 0.5rem;
        font-weight: 800;
        letter-spacing: 0.14em;
      }
      .donut-legend {
        display: grid;
        gap: 4px;
      }
      .donut-legend > div {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 5px 8px;
        border-radius: 7px;
        background: var(--canvas);
        color: var(--ink-secondary);
        font-size: 0.68rem;
      }
      .donut-legend i {
        width: 8px;
        height: 8px;
        border-radius: 3px;
        background: var(--dot);
      }
      .donut-legend strong {
        margin-left: auto;
        color: var(--ink);
        font-weight: 800;
      }

      /* ── Grille ── */
      .grid {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
        align-items: start;
        gap: 10px;
      }
      .main,
      .side {
        display: flex;
        min-width: 0;
        flex-direction: column;
        gap: 10px;
      }

      /* ── Listes ── */
      .rows {
        display: flex;
        flex-direction: column;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 7px 6px;
        border-radius: 8px;
        transition: background 140ms ease;
      }
      .row + .row {
        box-shadow: 0 -1px 0 var(--border-subtle);
      }
      .row:hover {
        background: var(--canvas);
        box-shadow: none;
      }
      .row:hover + .row {
        box-shadow: none;
      }
      .row .btn {
        min-height: 26px;
        padding: 0 9px;
      }
      .row.is-done .row-text strong {
        color: var(--muted);
        text-decoration: line-through;
      }
      .row-text {
        display: flex;
        min-width: 0;
        flex: 1;
        flex-direction: column;
        gap: 1px;
      }
      .row-text strong {
        overflow: hidden;
        color: var(--ink);
        font-size: 0.72rem;
        font-weight: 700;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .row-text small {
        color: var(--muted);
        font-size: 0.62rem;
      }
      .compact .row {
        padding: 6px;
      }
      .empty {
        padding: 14px 8px;
        color: var(--muted);
        font-size: 0.7rem;
        text-align: center;
        list-style: none;
      }

      .kind-icon {
        display: grid;
        width: 26px;
        height: 26px;
        flex: 0 0 26px;
        place-items: center;
        border-radius: 8px;
        background: var(--navy-soft);
        color: var(--navy);
      }
      .kind-icon app-meet-icon {
        width: 14px;
        height: 14px;
      }
      .avatar {
        display: grid;
        width: 26px;
        height: 26px;
        flex: 0 0 26px;
        place-items: center;
        border-radius: 50%;
        background: var(--navy);
        color: #fff;
        font-size: 0.52rem;
        font-weight: 800;
      }
      .avatar.sm {
        width: 24px;
        height: 24px;
        flex-basis: 24px;
        font-size: 0.48rem;
      }
      .activity-dot {
        width: 8px;
        height: 8px;
        flex: 0 0 8px;
        margin: 0 5px;
        border-radius: 50%;
      }
      .time {
        min-width: 40px;
        padding: 4px 0;
        border-radius: 8px;
        background: var(--navy-soft);
        color: var(--navy);
        font-size: 0.64rem;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        text-align: center;
      }

      .progress {
        width: 80px;
        height: 4px;
        flex: 0 0 80px;
        overflow: hidden;
        border-radius: 4px;
        background: var(--navy-tint);
      }
      .progress-bar {
        height: 100%;
        border-radius: 4px;
        background: var(--navy);
        transition: width 0.6s ease;
      }
      .progress.is-hot .progress-bar {
        background: #f59e0b;
      }
      .pct {
        width: 30px;
        color: var(--ink);
        font-size: 0.64rem;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
      .meter {
        height: 4px;
        margin-bottom: 8px;
        overflow: hidden;
        border-radius: 4px;
        background: var(--navy-tint);
      }
      .meter-bar {
        height: 100%;
        border-radius: 4px;
        background: var(--online);
        transition: width 0.4s ease;
      }

      .badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: 99px;
        background: var(--navy-soft);
        color: var(--ink-secondary);
        font-size: 0.58rem;
        font-weight: 750;
        white-space: nowrap;
      }
      .badge i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: currentColor;
      }
      .badge.active,
      .badge.live,
      .badge.doc-valid {
        background: #dcfce7;
        color: #15803d;
      }
      .badge.upcoming,
      .badge.done {
        background: #dbeafe;
        color: #1d4ed8;
      }
      .badge.pending,
      .badge.doc-pending {
        background: #fef3c7;
        color: #92400e;
      }
      .badge.doc-missing {
        background: var(--danger-soft);
        color: var(--danger);
      }
      .tag {
        padding: 1px 8px;
        border-radius: 99px;
        background: var(--navy-soft);
        color: var(--ink-secondary);
        font-size: 0.58rem;
        font-weight: 700;
        white-space: nowrap;
      }
      .btn.wide {
        width: 100%;
        margin-top: 8px;
      }

      /* ── Recherche & filtres (onglets soulignés, comme Réunions) ── */
      .search {
        display: flex;
        height: 32px;
        align-items: center;
        gap: 7px;
        margin-bottom: 8px;
        padding: 0 9px;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: var(--surface);
        color: var(--muted);
      }
      .search:focus-within {
        border-color: var(--navy);
        box-shadow: 0 0 0 3px rgb(17 30 54 / 10%);
      }
      .search svg {
        width: 14px;
        height: 14px;
        flex: 0 0 14px;
      }
      .search input {
        min-width: 0;
        flex: 1;
        border: 0;
        outline: 0;
        background: transparent;
        color: var(--ink);
        font: inherit;
        font-size: 0.74rem;
      }
      .chips {
        display: flex;
        max-width: 100%;
        gap: 2px;
        margin-bottom: 8px;
        overflow-x: auto;
        border-bottom: 1px solid var(--border);
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 10px 8px;
        border: 0;
        border-bottom: 2px solid transparent;
        background: none;
        color: var(--muted);
        font-size: 0.72rem;
        font-weight: 650;
        white-space: nowrap;
        cursor: pointer;
      }
      .chip:hover {
        color: var(--navy);
      }
      .chip em {
        min-width: 18px;
        padding: 0 5px;
        border-radius: 99px;
        background: var(--navy-tint);
        font-size: 0.6rem;
        line-height: 16px;
        text-align: center;
      }
      .chip.is-active {
        border-bottom-color: var(--navy);
        color: var(--navy);
      }
      .chip.is-active em {
        background: var(--navy);
        color: #fff;
      }

      .check {
        display: grid;
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        place-items: center;
        padding: 3px;
        border: 1.5px solid #cbd5e1;
        border-radius: 5px;
        background: var(--surface);
        color: transparent;
        cursor: pointer;
        transition:
          background 140ms ease,
          border-color 140ms ease;
      }
      .check:hover {
        border-color: var(--navy);
      }
      .check.is-on {
        border-color: var(--online);
        background: var(--online);
        color: #fff;
      }

      /* ── Annonces ── */
      .composer {
        display: flex;
        align-items: flex-end;
        gap: 7px;
        margin-bottom: 10px;
      }
      .composer textarea {
        min-width: 0;
        flex: 1;
        padding: 7px 10px;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: var(--canvas);
        color: var(--ink);
        font: inherit;
        font-size: 0.74rem;
        line-height: 1.45;
        resize: vertical;
      }
      .composer textarea:focus {
        border-color: var(--navy);
        outline: 0;
        background: var(--surface);
      }
      .bubbles {
        display: flex;
        flex-direction: column;
        gap: 7px;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .bubble {
        padding: 8px 11px 6px;
        border-left: 3px solid var(--accent);
        border-radius: 4px 8px 8px 4px;
        background: var(--canvas);
      }
      .bubble p {
        color: var(--ink-secondary);
        font-size: 0.72rem;
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
      .bubble time {
        display: block;
        margin-top: 3px;
        color: var(--muted);
        font-size: 0.58rem;
      }

      /* ── Semaine ── */
      .week {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 3px;
        margin-bottom: 8px;
        padding: 2px;
        border-radius: 8px;
        background: var(--navy-tint);
      }
      .day {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1px;
        padding: 5px 0 6px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--ink-secondary);
        cursor: pointer;
        transition: background 140ms ease;
      }
      .day small {
        color: var(--muted);
        font-size: 0.5rem;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .day strong {
        font-size: 0.78rem;
        font-weight: 800;
      }
      .day i {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: transparent;
      }
      .day i.has {
        background: #94a3b8;
      }
      .day:hover {
        background: rgb(255 255 255 / 55%);
      }
      .day.is-today strong {
        color: var(--accent);
      }
      .day.is-active {
        background: var(--surface);
        color: var(--navy);
        box-shadow: 0 1px 4px rgb(17 30 54 / 14%);
      }
      .day.is-active i.has {
        background: var(--accent);
      }

      .presence {
        min-width: 62px;
        padding: 3px 9px;
        border: 1px solid var(--border);
        border-radius: 99px;
        background: var(--surface);
        color: var(--muted);
        font-size: 0.58rem;
        font-weight: 800;
        cursor: pointer;
      }
      .presence:hover {
        background: var(--canvas);
      }
      .presence.is-present {
        border-color: #bbf7d0;
        background: #dcfce7;
        color: #15803d;
      }
      .presence.is-absent {
        border-color: #fecaca;
        background: var(--danger-soft);
        color: var(--danger);
      }

      /* ── Réunion à la une (même carte que dans Réunions) ── */
      .spotlight {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 14px;
        border-radius: 12px;
        background: linear-gradient(
          145deg,
          var(--navy-hover),
          var(--navy-deep)
        );
        color: #fff;
        box-shadow: 0 10px 24px rgb(11 20 38 / 20%);
      }
      .spotlight h2 {
        margin: 5px 0 0;
        font-size: 0.9rem;
        line-height: 1.35;
      }
      .spotlight p {
        color: rgb(255 255 255 / 70%);
        font-size: 0.66rem;
      }
      .spotlight .btn {
        align-self: stretch;
        margin-top: 8px;
        background: #fff;
        color: var(--navy);
      }
      .spotlight .btn app-meet-icon {
        width: 13px;
        height: 13px;
      }
      .spot-tag {
        padding: 2px 8px;
        border-radius: 99px;
        background: rgb(255 255 255 / 14%);
        font-size: 0.58rem;
        font-weight: 800;
      }
      .spot-tag.live {
        background: var(--online);
        color: #062814;
      }

      /* ── Accès rapide ── */
      .quick {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
      }
      .quick-btn {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 8px;
        border: 1px solid var(--border);
        border-radius: 9px;
        background: var(--surface);
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition:
          background 140ms ease,
          border-color 140ms ease;
      }
      .quick-btn:hover {
        border-color: #c7d2e5;
        background: var(--canvas);
      }
      .quick-icon {
        display: grid;
        width: 26px;
        height: 26px;
        flex: 0 0 26px;
        place-items: center;
        border-radius: 8px;
        background: var(--navy-soft);
        color: var(--navy);
      }
      .quick-icon app-meet-icon {
        width: 14px;
        height: 14px;
      }
      .quick-text {
        display: flex;
        min-width: 0;
        flex-direction: column;
      }
      .quick-text strong {
        color: var(--ink);
        font-size: 0.7rem;
        font-weight: 700;
      }
      .quick-text small {
        color: var(--muted);
        font-size: 0.58rem;
      }

      @keyframes card-in {
        from {
          opacity: 0;
          transform: translateY(6px);
        }
      }

      /* ── Responsive ── */
      @media (max-width: 1100px) {
        .metrics {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 960px) {
        .grid,
        .chart-grid {
          grid-template-columns: 1fr;
        }
        .distribution-panel {
          display: grid;
          grid-template-columns: auto 1fr;
          align-items: center;
          column-gap: 18px;
        }
        .distribution-panel .panel-head {
          grid-column: 1 / -1;
        }
        .donut-wrap {
          margin: 4px 0;
        }
      }
      @media (max-width: 640px) {
        .connection {
          display: none;
        }
        .metrics {
          gap: 8px;
        }
        .metric-card {
          padding: 11px 12px 9px;
        }
        .panel {
          padding: 11px;
        }
        .plot,
        .chart-y {
          height: 150px;
        }
        .distribution-panel {
          display: block;
        }
        .donut-wrap {
          margin: 8px 0 12px;
        }
        .progress {
          width: 48px;
          flex-basis: 48px;
        }
        .quick {
          grid-template-columns: 1fr;
        }
        .row {
          flex-wrap: wrap;
        }
      }
    `,
  ],
})
export class DashboardPageComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly api = inject(DashboardApi);
  private readonly meetingsService = inject(MeetingsService);

  readonly routes = ROUTES;
  readonly user = this.auth.currentUser;
  readonly role = computed<string>(() => this.auth.role() ?? '');
  readonly isAdmin = computed(
    () => this.role() === 'manager' || this.role() === 'super_admin',
  );

  private readonly now = new Date();
  readonly greeting = this.now.getHours() < 18 ? 'Bonjour' : 'Bonsoir';
  readonly dateLabel = this.now.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  readonly roleLabel = computed(
    () =>
      (
        ({
          student: 'Espace Étudiant',
          teacher: 'Espace Enseignant',
          manager: 'Espace Manager',
          super_admin: 'Espace Super admin',
        }) as Record<string, string>
      )[this.role()] ?? '',
  );

  private readonly next = signal<NextClass | null | undefined>(undefined);
  private readonly classes = signal<SchoolClass[] | null | undefined>(
    undefined,
  );
  private readonly users = signal<Account[] | null | undefined>(undefined);
  private readonly regs = signal<Registration[] | null | undefined>(undefined);
  private readonly recordings = signal<Recording[] | null | undefined>(
    undefined,
  );
  private readonly conversations = signal<Conversation[] | null | undefined>(
    undefined,
  );
  private readonly storage = signal<Storage | null | undefined>(undefined);
  private readonly site = signal<SiteStatus | null | undefined>(undefined);
  private readonly comments = signal<Comment[] | null | undefined>(undefined);
  readonly toast = signal<string | null>(null);

  /** Chaque rôle n'appelle que les API dont il a besoin. */
  ngOnInit(): void {
    this.api.conversations().subscribe((v) => this.conversations.set(v));
    if (this.isAdmin()) {
      this.api.classes().subscribe((v) => this.classes.set(v));
      this.loadRegistrations();
      this.api.users().subscribe((v) => this.users.set(v));
      this.api.siteStatus().subscribe((v) => this.site.set(v));
      this.api.comments().subscribe((v) => this.comments.set(v));
      if (this.role() === 'super_admin')
        this.api.storage().subscribe((v) => this.storage.set(v));
    } else {
      this.api.nextClass().subscribe((v) => this.next.set(v));
      this.api.recordings().subscribe((v) => this.recordings.set(v));
      this.api.myClasses().subscribe((v) => this.classes.set(v));
    }
  }

  refresh(): void {
    this.ngOnInit();
    this.notify('Actualisation des données…');
  }

  readonly charts = computed<Chart[]>(() =>
    this.isAdmin() ? this.adminCharts() : this.memberCharts(),
  );

  /** Les 6 derniers mois, au format AAAA-MM. */
  private months() {
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(
        this.now.getFullYear(),
        this.now.getMonth() - 5 + i,
        1,
      );
      return {
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('fr-FR', { month: 'short' }),
      };
    });
  }

  private adminCharts(): Chart[] {
    const regs = this.regs(),
      users = this.users(),
      classes = this.classes();
    const months = this.months();
    const sum = (list: { amount: number }[]) =>
      list.reduce((s, p) => s + p.amount, 0);
    const count = <T>(list: T[], label: (x: T) => string) => {
      const map = new Map<string, number>();
      for (const x of list) map.set(label(x), (map.get(label(x)) ?? 0) + 1);
      return [...map]
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
    };
    const STATUS: Record<string, string> = {
      pre_registered: 'Pré-inscrits',
      contacted: 'Contactés',
      awaiting_payment: 'En attente de paiement',
      enrolled: 'Inscrits',
      completed: 'Terminés',
      cancelled: 'Annulés',
    };
    // sans date de paiement, mieux vaut « pas de données » que des zéros trompeurs
    const dated = this.paid().filter((p) => p.createdAt);
    const list: Chart[] = [
      {
        title: 'Encaissements sur 6 mois',
        type: 'columns',
        unit: 'TND, selon la date de saisie du paiement',
        data:
          regs &&
          months.map((m) => ({
            label: m.label,
            value: sum(dated.filter((p) => p.createdAt!.startsWith(m.key))),
          })),
      },
      {
        title: 'Demandes reçues sur 6 mois',
        type: 'columns',
        unit: 'Dossiers créés',
        data:
          regs &&
          months.map((m) => ({
            label: m.label,
            value: regs.filter((r) => r.createdAt.startsWith(m.key)).length,
          })),
      },
      {
        title: 'Dossiers par statut',
        type: 'donut',
        unit: 'Hors dossiers archivés',
        data:
          regs &&
          count(
            regs.filter((r) => !r.archived),
            (r) => STATUS[r.status] ?? r.status,
          ),
      },
      {
        title: 'Services les plus demandés',
        type: 'bars',
        unit: 'dossiers',
        data: regs && count(regs, (r) => r.service).slice(0, 5),
      },
      {
        title: 'Remplissage des classes',
        type: 'bars',
        unit: 'élèves',
        data:
          users === null || classes === null
            ? null
            : users &&
              classes &&
              classes
                .filter((c) => c.active)
                .map((c) => ({
                  label: c.name,
                  max: c.capacity,
                  value: users.filter(
                    (u) => u.role === 'student' && u.classIds.includes(c.id),
                  ).length,
                })),
      },
    ];
    if (this.role() === 'super_admin') {
      const s = this.storage();
      const KINDS: Record<string, string> = {
        image: 'Images',
        video: 'Vidéos',
        audio: 'Audio',
        application: 'Documents',
        text: 'Texte',
      };
      const sizes = new Map<string, number>();
      for (const [mime, bytes] of Object.entries(s?.byMime ?? {})) {
        const kind = KINDS[mime.split('/')[0]] ?? 'Autres';
        sizes.set(kind, (sizes.get(kind) ?? 0) + bytes);
      }
      list.push({
        title: 'Stockage de l’archive par type',
        type: 'donut',
        unit: 'Mo, corbeille comprise',
        data:
          s &&
          [...sizes].map(([label, bytes]) => ({
            label,
            value: Math.round((bytes / 1024 ** 2) * 10) / 10,
          })),
      });
    }
    return list;
  }

  private memberCharts(): Chart[] {
    const classes = this.myClasses();
    const hours = (start: string, end: string) => {
      const minutes = (t: string) =>
        Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      return (minutes(end) - minutes(start)) / 60;
    };
    const slots = (classes ?? [])
      .filter((c) => c.active)
      .flatMap((c) => c.schedule.slots.map((s) => ({ ...s, name: c.name })));
    const weekly = slots.filter((s) => s.day > 0);
    const round = (n: number) => Math.round(n * 10) / 10;
    const total = (list: typeof slots) =>
      round(list.reduce((n, s) => n + hours(s.start, s.end), 0));
    return [
      {
        title: 'Ma charge par jour',
        type: 'columns',
        unit: 'Heures des créneaux à jour fixe',
        data:
          classes &&
          DAYS.slice(1).map((label, i) => ({
            label,
            value: total(weekly.filter((s) => s.day === i + 1)),
          })),
      },
      {
        title: 'Répartition par classe',
        type: 'donut',
        unit: 'Heures par semaine',
        data:
          classes &&
          [...new Set(weekly.map((s) => s.name))].map((name) => ({
            label: name,
            value: total(weekly.filter((s) => s.name === name)),
          })),
      },
    ];
  }

  private loadRegistrations(): void {
    this.api.registrations().subscribe((v) => this.regs.set(v));
  }

  /** Pour un élève ou un enseignant, l'API ne renvoie que ses classes. */
  private readonly myClasses = computed(() => this.classes());

  private readonly meetings = computed(() =>
    this.meetingsService.meetings().filter((m) => m.status !== 'ended'),
  );

  readonly spotlight = computed(() => {
    const live = this.meetings().find((m) => m.status === 'live');
    if (live) return { live: true, title: live.title, sub: live.host };
    const n = this.next()?.next;
    if (n)
      return {
        live: false,
        title: n.title,
        sub: `${n.date} à ${n.time}, ${n.duration}, avec ${n.host}`,
      };
    const m = this.meetings()[0];
    return m
      ? { live: false, title: m.title, sub: `${m.date} à ${m.time}` }
      : null;
  });

  private readonly newRegs = computed(() =>
    this.regs()?.filter((r) => !r.archived && r.status === 'pre_registered'),
  );
  private readonly paid = computed(() =>
    (this.regs() ?? [])
      .flatMap((r) => r.payments)
      .filter((p) => p.status === 'paid'),
  );

  readonly metrics = computed<Metric[]>(() => {
    const BLUE = '#111e36',
      SKY = '#3b82f6',
      AMBER = '#f59e0b',
      GREEN = '#22c55e';
    const card = (
      label: string,
      value: number | string | undefined,
      note: string,
      icon: IconName,
      color: string,
    ): Metric => ({
      label,
      value: value === undefined ? '…' : String(value),
      note,
      icon,
      color,
    });
    const loaded = <T>(
      data: T[] | null | undefined,
      n: (d: T[]) => number | string,
    ) => (data === null ? '—' : data ? n(data) : undefined);

    if (!this.isAdmin()) {
      return [
        card(
          'Mes classes',
          loaded(this.myClasses(), (d) => d.length),
          'Classes où vous êtes inscrit',
          'book',
          BLUE,
        ),
        card(
          'Réunions à venir',
          this.meetings().length,
          'En direct ou planifiées',
          'calendar',
          SKY,
        ),
        card(
          'Enregistrements',
          loaded(this.recordings(), (d) => d.length),
          'Séances à revoir',
          'camera',
          AMBER,
        ),
        card(
          'Conversations',
          loaded(this.conversations(), (d) => d.length),
          'Messagerie',
          'chat',
          GREEN,
        ),
      ];
    }
    const month = this.now.toISOString().slice(0, 7);
    const list = [
      card(
        'Nouvelles demandes',
        loaded(
          this.newRegs() ?? (this.regs() as null | undefined),
          (d) => d.length,
        ),
        'Pré-inscrits à contacter',
        'file',
        AMBER,
      ),
      card(
        'Encaissé ce mois',
        loaded(
          this.regs(),
          () =>
            this.paid()
              .filter((p) => p.createdAt?.startsWith(month))
              .reduce((s, p) => s + p.amount, 0) + ' TND',
        ),
        'Paiements saisis ce mois et encaissés',
        'money',
        GREEN,
      ),
      card(
        'Élèves actifs',
        loaded(
          this.users(),
          (d) => d.filter((u) => u.role === 'student' && u.isActive).length,
        ),
        'Comptes élèves',
        'users',
        BLUE,
      ),
      card(
        'Classes actives',
        loaded(this.classes(), (d) => d.filter((c) => c.active).length),
        'Ouvertes actuellement',
        'book',
        SKY,
      ),
    ];
    return list;
  });

  readonly mainPanels = computed<Panel[]>(() => {
    const map = <T>(data: T[] | null | undefined, fn: (d: T) => Row) =>
      data && data.map(fn);
    const chats: Panel = {
      title: 'Conversations récentes',
      empty: 'Aucune conversation. Démarrez-en une dans la messagerie.',
      link: ROUTES.chat,
      rows: map(
        this.conversations() &&
          [...this.conversations()!]
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .slice(0, 4),
        (c) => ({
          key: c.id,
          title: c.title,
          sub: c.kind === 'direct' ? 'Discussion directe' : 'Groupe',
        }),
      ),
    };

    if (!this.isAdmin()) {
      return [
        {
          title:
            this.role() === 'teacher'
              ? 'Mes classes à enseigner'
              : 'Mes classes',
          empty: 'Aucune classe ne vous est affectée.',
          link: ROUTES.meetings,
          rows: map(this.myClasses(), (c) => ({
            key: c.id,
            title: c.name,
            tag: c.level,
            sub: c.schedule.slots
              .map((s) => `${DAYS[s.day]} ${s.start}–${s.end}`)
              .join(', '),
          })),
        },
        {
          title: 'Derniers enregistrements',
          empty: 'Aucun enregistrement disponible.',
          link: ROUTES.recordings,
          rows: map(
            this.recordings()?.slice(0, 4) ?? this.recordings(),
            (r) => ({ key: r.id, title: r.title, sub: `${r.host}, ${r.date}` }),
          ),
        },
        chats,
      ];
    }

    const panels: Panel[] = [
      {
        title: 'Nouvelles demandes',
        empty: 'Toutes les demandes ont été contactées.',
        link: ROUTES.enrollments,
        rows: map(
          this.newRegs()?.slice(0, 5) ?? (this.regs() as null | undefined),
          (r: Registration) => ({
            key: r.id,
            title: r.name,
            sub: r.service,
            action: { label: 'Marquer contacté', run: () => this.contact(r) },
          }),
        ),
      },
      {
        title: 'Soldes à encaisser',
        empty: 'Aucun solde en attente.',
        link: ROUTES.enrollments,
        rows: map(
          this.regs() &&
            this.regs()!
              .filter((r) => !r.archived && r.status !== 'cancelled')
              .map((r) => ({
                ...r,
                due:
                  (r.price ?? 0) -
                  r.payments
                    .filter((p) => p.status === 'paid')
                    .reduce((s, p) => s + p.amount, 0),
              }))
              .filter((r) => r.due > 0)
              .sort((a, b) => b.due - a.due)
              .slice(0, 5),
          (r) => ({
            key: r.id,
            title: r.name,
            sub: r.service,
            tag: `${r.due} TND`,
          }),
        ),
      },
      {
        title: 'Site public',
        empty: 'Aucune information.',
        link: ROUTES.site,
        rows: this.sitePanelRows(),
      },
    ];

    if (this.role() === 'super_admin') {
      const s = this.storage();
      const gb = (n: number) => (n / 1024 ** 3).toFixed(1) + ' Go';
      panels.push({
        title: 'Comptes et stockage',
        empty: 'Aucune information.',
        link: ROUTES.users,
        rows:
          this.users() === null
            ? null
            : this.users() && [
                {
                  key: 'staff',
                  title: 'Membres du staff',
                  tag: String(
                    this.users()!.filter(
                      (u) => u.role === 'manager' || u.role === 'super_admin',
                    ).length,
                  ),
                },
                {
                  key: 'off',
                  title: 'Comptes désactivés',
                  tag: String(this.users()!.filter((u) => !u.isActive).length),
                },
                {
                  key: 'disk',
                  title: 'Archive utilisée',
                  tag: s
                    ? `${gb(s.used)} / ${gb(s.quota)}`
                    : s === null
                      ? 'Indisponible'
                      : '…',
                },
              ],
      });
    }
    return [...panels, chats];
  });

  private sitePanelRows(): Row[] | null | undefined {
    const site = this.site(),
      comments = this.comments();
    if (site === null || comments === null) return null;
    if (!site || !comments) return undefined;
    return [
      {
        key: 'pub',
        title: site.dirty ? 'Modifications non publiées' : 'Le site est à jour',
        tag: site.dirty ? 'À publier' : 'Publié',
      },
      {
        key: 'com',
        title: 'Avis non approuvés',
        tag: String(comments.filter((c) => !c.approved).length),
      },
    ];
  }

  readonly quickActions = computed(() => {
    const link = (title: string, icon: IconName, to: string) => ({
      title,
      icon,
      link: to,
    });
    const common = [
      link('Réunions', 'calendar', ROUTES.meetings),
      link('Messages', 'chat', ROUTES.chat),
    ];
    if (!this.isAdmin())
      return [...common, link('Enregistrements', 'camera', ROUTES.recordings)];
    const admin = [
      ...common,
      link('Inscriptions', 'notes', ROUTES.enrollments),
      link('Utilisateurs', 'users', ROUTES.users),
    ];
    return this.role() === 'super_admin'
      ? [
          ...admin,
          link('Archive', 'file', ROUTES.archive),
          link('Site public', 'pen', ROUTES.site),
        ]
      : admin;
  });

  open(route: string): void {
    void this.router.navigate([route]);
  }

  private contact(r: Registration): void {
    this.api.markContacted(r.id).subscribe({
      next: () => {
        this.notify(`${r.name} : marqué contacté`);
        this.loadRegistrations();
      },
      error: () => this.notify('Changement de statut impossible. Réessayez.'),
    });
  }

  private notify(message: string): void {
    this.toast.set(message);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
