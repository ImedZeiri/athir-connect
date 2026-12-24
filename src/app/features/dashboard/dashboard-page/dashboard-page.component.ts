import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { Meeting, MeetingsService } from '../../../core/services/meetings.service';
import { MeetIconComponent, MEETING_THEME, IconName } from '../shared/meetings-shared';

/** Page « Réunions » : à adapter si votre route porte un autre nom. */
const MEETINGS_ROUTE = '/meetings';
const STATUS_ORDER: Record<Meeting['status'], number> = { live: 0, upcoming: 1, ended: 2 };

interface Task { id: number; title: string; course: string; due: string; done: boolean; }
interface VisaDoc { name: string; status: 'valid' | 'pending' | 'missing'; }
interface Session { time: string; title: string; who: string; type: string; }
type Presence = 'present' | 'absent' | null;
interface Announcement { id: number; text: string; time: string; }
type ReqStatus = 'new' | 'approved' | 'rejected';
interface Req { id: number; name: string; course: string; amount: number; status: ReqStatus; }
type ActivityType = 'payment' | 'signup' | 'doc' | 'message';
interface Activity { text: string; time: string; color: string; type: ActivityType; }
type StudentFilter = 'all' | 'active' | 'pending' | 'done';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [MeetIconComponent],
  template: `
    <div class="dash">

      <!-- EN-TÊTE DE PAGE -->
      <header class="page-header">
        <div class="ph-left">
          <span class="kicker">{{ dateLabel }} · {{ roleLabel() }}</span>
          <h1>{{ greeting }}, {{ user()?.name }}</h1>
          <p class="subtitle">{{ heroHint() }}</p>
        </div>
        <div class="ph-right">
          <span class="connection"><i></i> En ligne</span>
          <div class="hero-avatar">{{ user()?.avatar }}</div>
        </div>
      </header>

      <!-- INDICATEURS -->
      <section class="metrics" aria-label="Indicateurs">
        @for (card of statsCards(); track card.label) {
          <article class="metric-card" [style.--c]="card.color">
            <div class="metric-heading">
              <span>{{ card.label }}</span>
              <span class="metric-icon"><app-meet-icon [name]="card.icon" /></span>
            </div>
            <div class="metric-value">{{ card.value }}</div>
            <div class="metric-foot"><span [class]="'delta ' + card.tone">{{ card.foot }}</span></div>
            <div class="metric-annotation">{{ card.note }}</div>
          </article>
        }
      </section>

      <!-- MANAGER : GRAPHIQUE + DONUT -->
      @if (role() === 'manager') {
        <section class="chart-grid">
          <article class="panel">
            <div class="panel-head">
              <div><h2>Revenus sur 6 mois</h2><p>En milliers de TND · survolez une période</p></div>
              <span class="trend" [class.down]="revenueTrend() < 0">
                {{ revenueTrend() >= 0 ? '↗ +' : '↘ ' }}{{ revenueTrend() }}% ce mois
              </span>
            </div>
            <div class="chart-wrapper">
              <div class="chart-y">
                @for (t of revenueTicks; track t) { <span>{{ t }}k</span> }
              </div>
              <div class="chart-area">
                <div class="plot" (mouseleave)="hoverIdx.set(null)">
                  <svg viewBox="0 0 700 220" preserveAspectRatio="none" role="img" aria-label="Courbe des revenus mensuels en milliers de dinars">
                    <defs>
                      <linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stop-color="#3b82f6" stop-opacity=".22" />
                        <stop offset="100%" stop-color="#3b82f6" stop-opacity="0" />
                      </linearGradient>
                    </defs>
                    @for (g of revenueGrid; track g) {
                      <line x1="0" [attr.y1]="g" x2="700" [attr.y2]="g" stroke="#e3e8f2" stroke-dasharray="3 5" vector-effect="non-scaling-stroke" />
                    }
                    <path [attr.d]="revenueArea" fill="url(#areaFill)" />
                    <path [attr.d]="revenueLine" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
                  </svg>
                  <div class="cols">
                    @for (p of revenuePoints; track p.m; let i = $index) {
                      <div class="col" tabindex="0" [class.is-active]="revenueActive().i === i"
                           (mouseenter)="hoverIdx.set(i)" (focus)="hoverIdx.set(i)" (blur)="hoverIdx.set(null)">
                        <span class="guide"></span>
                        <span class="dot" [style.top.%]="p.py"></span>
                      </div>
                    }
                  </div>
                  <div class="tip" [style.left.%]="revenueActive().px" [style.top.%]="revenueActive().py">
                    <small>{{ revenueActive().m }}</small>
                    <strong>{{ revenueActive().v }}k TND</strong>
                    @if (revenueActive().delta !== null) {
                      <em [class.down]="revenueActive().delta! < 0">{{ revenueActive().delta! >= 0 ? '+' : '' }}{{ revenueActive().delta }}%</em>
                    }
                  </div>
                </div>
                <div class="x-axis">
                  @for (m of revenue; track m.m; let i = $index) { <span [class.is-active]="revenueActive().i === i">{{ m.m }}</span> }
                </div>
              </div>
            </div>
          </article>

          <article class="panel distribution-panel">
            <div class="panel-head">
              <div><h2>Pipeline des inscriptions</h2><p>Répartition par statut</p></div>
              <span class="count">{{ requests().length }}</span>
            </div>
            <div class="donut-wrap">
              <div class="donut" [style.background]="pipelineGradient()" role="img" aria-label="Répartition des inscriptions">
                <div class="donut-center"><strong>{{ treatedPct() }}%</strong><small>TRAITÉES</small></div>
              </div>
            </div>
            <div class="donut-legend">
              <div><i style="--dot:#3b82f6"></i><span>À traiter</span><strong>{{ pipeline().new }}</strong></div>
              <div><i style="--dot:#22c55e"></i><span>Validées</span><strong>{{ pipeline().approved }}</strong></div>
              <div><i style="--dot:#cbd5e1"></i><span>Refusées</span><strong>{{ pipeline().rejected }}</strong></div>
            </div>
          </article>
        </section>
      }

      <div class="grid">

        <!-- ═════════ COLONNE PRINCIPALE ═════════ -->
        <div class="main">

          @switch (role()) {

            <!-- ───── ÉTUDIANT ───── -->
            @case ('student') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">APPRENTISSAGE</span><h2>Mes cours en cours</h2></div>
                  <span class="count">{{ studentCourses.length }}</span>
                </div>
                <ul class="rows">
                  @for (c of studentCourses; track c.name) {
                    <li class="row">
                      <span class="kind-icon"><app-meet-icon name="book" /></span>
                      <div class="row-text"><strong>{{ c.name }}</strong><small>{{ c.teacher }}</small></div>
                      <div class="progress"><div class="progress-bar" [style.width]="c.progress + '%'"></div></div>
                      <span class="pct">{{ c.progress }}%</span>
                      <button type="button" class="btn btn-outline" (click)="notify('Reprise de « ' + c.name + ' »')">Reprendre</button>
                    </li>
                  }
                </ul>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">À FAIRE</span><h2>Mes devoirs</h2></div>
                  <span class="count">{{ tasksDone() }}/{{ tasks().length }}</span>
                </div>
                <div class="meter"><div class="meter-bar" [style.width]="tasksPct() + '%'"></div></div>
                <ul class="rows">
                  @for (t of tasks(); track t.id) {
                    <li class="row" [class.is-done]="t.done">
                      <button type="button" class="check" [class.is-on]="t.done" role="checkbox" [attr.aria-checked]="t.done" [attr.aria-label]="t.title" (click)="toggleTask(t.id)">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      </button>
                      <div class="row-text"><strong>{{ t.title }}</strong><small>{{ t.course }}</small></div>
                      <span class="tag">{{ t.due }}</span>
                    </li>
                  }
                </ul>
              </section>
            }

            <!-- ───── ENSEIGNANT ───── -->
            @case ('teacher') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">SUIVI</span><h2>Mes étudiants</h2></div>
                  <span class="count">{{ filteredStudents().length }}</span>
                </div>
                <label class="search">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                  <input type="search" placeholder="Rechercher un étudiant ou un cours…" aria-label="Rechercher un étudiant" [value]="query()" (input)="query.set($any($event.target).value)" />
                </label>
                <div class="chips" role="group" aria-label="Filtrer par statut">
                  @for (f of studentFilters; track f.id) {
                    <button type="button" class="chip" [class.is-active]="studentFilter() === f.id" [attr.aria-pressed]="studentFilter() === f.id" (click)="studentFilter.set(f.id)">{{ f.label }}<em>{{ studentCount(f.id) }}</em></button>
                  }
                </div>
                <ul class="rows">
                  @for (s of filteredStudents(); track s.name) {
                    <li class="row">
                      <span class="avatar">{{ s.initials }}</span>
                      <div class="row-text"><strong>{{ s.name }}</strong><small>{{ s.course }}</small></div>
                      <div class="progress"><div class="progress-bar" [style.width]="s.progress + '%'"></div></div>
                      <span class="badge" [class]="'badge ' + s.status">{{ s.statusLabel }}</span>
                    </li>
                  } @empty {
                    <li class="empty">Aucun étudiant ne correspond à votre recherche.</li>
                  }
                </ul>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">COMMUNICATION</span><h2>Annonces à la classe</h2></div>
                  <span class="count">{{ announcements().length }}</span>
                </div>
                <div class="composer">
                  <textarea #box rows="2" placeholder="Écrire une annonce… (Ctrl + Entrée pour publier)" aria-label="Nouvelle annonce" [value]="draft()" (input)="draft.set(box.value)" (keydown.control.enter)="publish()"></textarea>
                  <button type="button" class="btn btn-primary" [disabled]="!draft().trim()" (click)="publish()">Publier</button>
                </div>
                <ul class="bubbles">
                  @for (a of announcements(); track a.id) {
                    <li class="bubble"><p>{{ a.text }}</p><time>{{ a.time }}</time></li>
                  } @empty {
                    <li class="empty">Aucune annonce pour le moment.</li>
                  }
                </ul>
              </section>
            }

            <!-- ───── MANAGER ───── -->
            @case ('manager') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">VALIDATION</span><h2>Inscriptions à traiter</h2></div>
                  <span class="alert-count">{{ pendingRequests().length }} À TRAITER</span>
                </div>
                <ul class="rows">
                  @for (r of pendingRequests(); track r.id) {
                    <li class="row">
                      <span class="avatar">{{ initials(r.name) }}</span>
                      <div class="row-text"><strong>{{ r.name }}</strong><small>{{ r.course }} · {{ r.amount }} TND</small></div>
                      <button type="button" class="btn btn-danger-soft" (click)="decide(r.id, 'rejected')">Refuser</button>
                      <button type="button" class="btn btn-primary" (click)="decide(r.id, 'approved')">Valider</button>
                    </li>
                  } @empty {
                    <li class="empty">Toutes les inscriptions ont été traitées.</li>
                  }
                </ul>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">FLUX</span><h2>Activité récente</h2></div>
                </div>
                <div class="chips" role="group" aria-label="Filtrer l’activité">
                  @for (f of activityFilters; track f.id) {
                    <button type="button" class="chip" [class.is-active]="activityFilter() === f.id" [attr.aria-pressed]="activityFilter() === f.id" (click)="activityFilter.set(f.id)">{{ f.label }}<em>{{ activityCount(f.id) }}</em></button>
                  }
                </div>
                <ul class="rows">
                  @for (a of filteredActivity(); track a.text) {
                    <li class="row">
                      <span class="activity-dot" [style.background]="a.color"></span>
                      <div class="row-text"><strong>{{ a.text }}</strong><small>{{ a.time }}</small></div>
                    </li>
                  } @empty {
                    <li class="empty">Aucune activité dans cette catégorie.</li>
                  }
                </ul>
              </section>
            }
          }
        </div>

        <!-- ═════════ COLONNE LATÉRALE ═════════ -->
        <aside class="side">

          @if (spotlight(); as next) {
            <section class="spotlight">
              <span class="spot-tag" [class.live]="next.status === 'live'">{{ next.status === 'live' ? 'En direct maintenant' : 'Prochaine réunion' }}</span>
              <h2>{{ next.title }}</h2>
              <p>{{ next.host }}</p>
              <p>{{ next.date }} · {{ next.time }} · {{ next.duration }}</p>
              <button type="button" class="btn" (click)="openMeetings()">
                <app-meet-icon [name]="next.status === 'live' ? 'camera' : 'calendar'" />
                {{ next.status === 'live' ? 'Rejoindre' : 'Voir les détails' }}
              </button>
            </section>
          } @else {
            <section class="spotlight">
              <span class="spot-tag">En cours</span>
              <h2>{{ currentFocus() }}</h2>
              <p>Aucune réunion prévue pour le moment.</p>
              <button type="button" class="btn" (click)="openMeetings()"><app-meet-icon name="calendar" /> Ouvrir les réunions</button>
            </section>
          }

          <section class="panel">
            <div class="panel-head">
              <div><span class="kicker">RÉUNIONS</span><h2>À venir</h2></div>
              <span class="count">{{ activeMeetings().length }}</span>
            </div>
            <ul class="rows compact">
              @for (m of activeMeetings().slice(0, 3); track m.id) {
                <li class="row">
                  <span class="time">{{ m.time }}</span>
                  <div class="row-text"><strong>{{ m.title }}</strong><small>{{ m.host }} · {{ m.date }}</small></div>
                  <span [class]="'badge ' + m.status"><i></i>{{ m.status === 'live' ? 'En direct' : 'À venir' }}</span>
                </li>
              } @empty {
                <li class="empty">Aucune réunion à venir.</li>
              }
            </ul>
            <button type="button" class="btn btn-outline wide" (click)="openMeetings()">Toutes les réunions</button>
          </section>

          @if (role() !== 'manager') {
            <section class="panel">
              <div class="panel-head">
                <div><span class="kicker">AGENDA</span><h2>Ma semaine</h2></div>
              </div>
              <div class="week" role="tablist" aria-label="Jours de la semaine">
                @for (d of weekDays; track d.idx) {
                  <button type="button" role="tab" class="day" [class.is-active]="selectedDay() === d.idx" [class.is-today]="d.today" [attr.aria-selected]="selectedDay() === d.idx" (click)="selectedDay.set(d.idx)">
                    <small>{{ d.label }}</small>
                    <strong>{{ d.num }}</strong>
                    <i [class.has]="hasSessions(d.idx)"></i>
                  </button>
                }
              </div>
              <ul class="rows compact">
                @for (s of daySessions(); track s.time + s.title) {
                  <li class="row">
                    <span class="time">{{ s.time }}</span>
                    <div class="row-text"><strong>{{ s.title }}</strong><small>{{ s.who }}</small></div>
                    <span class="tag">{{ s.type }}</span>
                  </li>
                } @empty {
                  <li class="empty">Rien de prévu ce jour-là.</li>
                }
              </ul>
            </section>
          }

          @switch (role()) {
            @case ('student') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">VISA FRANCE</span><h2>Mon dossier</h2></div>
                  <span class="count">{{ docsPct() }}%</span>
                </div>
                <div class="meter"><div class="meter-bar" [style.width]="docsPct() + '%'"></div></div>
                <ul class="rows compact">
                  @for (d of visaDocs(); track d.name) {
                    <li class="row">
                      <div class="row-text"><strong>{{ d.name }}</strong></div>
                      <span class="badge" [class]="'badge doc-' + d.status">{{ docLabel(d.status) }}</span>
                    </li>
                  }
                </ul>
              </section>
            }

            @case ('teacher') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">AUJOURD’HUI</span><h2>Présences</h2></div>
                  <span class="count">{{ presentCount() }}/{{ teacherStudents.length }}</span>
                </div>
                <p class="hint">Allemand B1 — Groupe A</p>
                <ul class="rows compact">
                  @for (s of teacherStudents; track s.name) {
                    <li class="row">
                      <span class="avatar sm">{{ s.initials }}</span>
                      <div class="row-text"><strong>{{ s.name }}</strong></div>
                      <button type="button" class="presence" [class.is-present]="presence()[s.name] === 'present'" [class.is-absent]="presence()[s.name] === 'absent'" [attr.aria-label]="'Présence de ' + s.name" (click)="cyclePresence(s.name)">
                        {{ presence()[s.name] === 'present' ? 'Présent' : presence()[s.name] === 'absent' ? 'Absent' : 'Marquer' }}
                      </button>
                    </li>
                  }
                </ul>
                <button type="button" class="btn btn-outline wide" (click)="markAllPresent()">Tout marquer présent</button>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">À CORRIGER</span><h2>Copies en attente</h2></div>
                  <span class="count">{{ correctionsTotal }}</span>
                </div>
                <ul class="rows compact">
                  @for (c of corrections; track c.title) {
                    <li class="row">
                      <span class="kind-icon"><app-meet-icon name="pen" /></span>
                      <div class="row-text"><strong>{{ c.title }}</strong><small>{{ c.course }}</small></div>
                      <span class="tag">{{ c.count }} copies</span>
                    </li>
                  }
                </ul>
              </section>
            }

            @case ('manager') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="kicker">ÉQUIPE</span><h2>Charge des enseignants</h2></div>
                </div>
                <ul class="rows compact">
                  @for (t of teacherLoad; track t.name) {
                    <li class="row">
                      <span class="avatar sm">{{ initials(t.name) }}</span>
                      <div class="row-text">
                        <strong>{{ t.name }}</strong>
                        <small>{{ t.students }} étudiants</small>
                      </div>
                      <div class="progress" [class.is-hot]="t.load >= 80"><div class="progress-bar" [style.width]="t.load + '%'"></div></div>
                      <span class="pct">{{ t.load }}%</span>
                    </li>
                  }
                </ul>
              </section>
            }
          }

          <section class="panel">
            <div class="panel-head">
              <div><span class="kicker">RACCOURCIS</span><h2>Accès rapide</h2></div>
            </div>
            <div class="quick">
              @for (q of quickActions(); track q.title) {
                <button type="button" class="quick-btn" (click)="notify('« ' + q.title + ' » : à relier à votre route')">
                  <span class="quick-icon"><app-meet-icon [name]="q.icon" /></span>
                  <span class="quick-text"><strong>{{ q.title }}</strong><small>{{ q.sub }}</small></span>
                </button>
              }
            </div>
          </section>
        </aside>
      </div>

      @if (toast(); as msg) {
        <div class="toast" role="status" aria-live="polite">{{ msg }}</div>
      }

    </div>
  `,
  styles: [
    MEETING_THEME,
    `
    :host { min-height: 100%; background: var(--canvas); }
    svg { width: 100%; height: 100%; }
    h1, h2, h3, p, em { margin: 0; font-style: normal; }
    button { font: inherit; }
    .dash { display: flex; width: min(1200px, 100%); min-height: 100dvh; flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }

    /* ── En-tête (même rythme que la page Réunions) ── */
    .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .page-header h1 { margin: 3px 0 2px; font-size: 1.3rem; letter-spacing: -.025em; }
    .subtitle { color: var(--muted); font-size: .74rem; }
    .ph-right { display: flex; align-items: center; gap: 10px; }
    .connection { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 99px; background: #dcfce7; color: #15803d; font-size: .6rem; font-weight: 750; }
    .connection i { width: 6px; height: 6px; border-radius: 50%; background: var(--online); }
    .hero-avatar { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .6rem; font-weight: 800; }

    /* ── Indicateurs ── */
    .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .metric-card, .panel { min-width: 0; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
    .metric-card { position: relative; display: flex; flex-direction: column; padding: 12px 14px 10px; overflow: hidden; transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
    .metric-card::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--c); }
    .metric-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
    .metric-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: var(--ink-secondary); font-size: .68rem; font-weight: 650; }
    .metric-icon { display: grid; width: 26px; height: 26px; flex: 0 0 26px; place-items: center; border-radius: 8px; background: var(--navy-soft); color: var(--navy); }
    .metric-icon app-meet-icon { width: 14px; height: 14px; }
    .metric-value { margin: 7px 0 5px; color: var(--ink); font-size: clamp(1.3rem, 2.2vw, 1.55rem); font-weight: 800; letter-spacing: -.03em; line-height: 1.1; }
    .metric-foot { display: flex; align-items: center; gap: 6px; }
    .delta { padding: 1px 7px; border-radius: 99px; font-size: .58rem; font-weight: 750; }
    .delta.positive { background: #dcfce7; color: #15803d; }
    .delta.negative { background: #fef3c7; color: #92400e; }
    .delta.neutral { background: var(--navy-soft); color: var(--ink-secondary); }
    .metric-annotation { margin-top: 6px; color: var(--muted); font-size: .62rem; line-height: 1.35; }

    /* ── Panneaux ── */
    .panel { padding: 11px 12px; }
    .panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
    .panel-head h2 { color: var(--ink); font-size: .78rem; font-weight: 800; letter-spacing: -.01em; }
    .kicker + h2 { margin-top: 3px; }
    .panel-head p { margin-top: 2px; color: var(--muted); font-size: .62rem; }
    .count { display: grid; min-width: 22px; height: 18px; place-items: center; padding: 0 6px; border-radius: 99px; background: var(--navy-tint); color: var(--navy); font-size: .6rem; font-weight: 800; }
    .alert-count { padding: 2px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: .58rem; font-weight: 800; white-space: nowrap; }
    .trend { padding: 2px 8px; border-radius: 99px; background: #dcfce7; color: #15803d; font-size: .62rem; font-weight: 750; white-space: nowrap; }
    .trend.down { background: #fef3c7; color: #92400e; }
    .hint { margin: -2px 0 6px; color: var(--muted); font-size: .64rem; }

    /* ── Graphique revenus ── */
    .chart-grid { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(250px, 1fr); gap: 10px; }
    .chart-wrapper { display: flex; gap: 8px; margin-top: 6px; }
    .chart-y { display: flex; width: 26px; height: 170px; flex-direction: column; align-items: flex-end; justify-content: space-between; margin-top: -5px; color: var(--muted); font-size: .58rem; font-variant-numeric: tabular-nums; }
    .chart-area { min-width: 0; flex: 1; }
    .plot { position: relative; height: 170px; }
    .plot svg { position: absolute; inset: 0; overflow: visible; }
    .cols { position: absolute; inset: 0; display: flex; }
    .col { position: relative; flex: 1; outline: 0; cursor: crosshair; }
    .col .guide { position: absolute; top: 0; bottom: 0; left: 50%; width: 0; border-left: 1px dashed transparent; transition: border-color .15s; }
    .col .dot { position: absolute; left: 50%; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border: 2px solid var(--accent); border-radius: 50%; background: #fff; transition: transform .15s, background .15s; }
    .col.is-active .guide { border-color: #bfd3f7; }
    .col.is-active .dot { background: var(--accent); box-shadow: 0 0 0 4px rgb(59 130 246 / 18%); transform: scale(1.3); }
    .tip { position: absolute; z-index: 2; display: flex; flex-direction: column; gap: 1px; padding: 6px 9px; border-radius: 8px; background: var(--navy-deep); color: #fff; box-shadow: 0 12px 30px rgb(11 20 38 / 35%); pointer-events: none; transform: translate(-50%, calc(-100% - 12px)); transition: left .18s, top .18s; white-space: nowrap; }
    .tip small { color: #9db1d1; font-size: .58rem; font-weight: 600; }
    .tip strong { font-size: .76rem; font-weight: 800; }
    .tip em { color: #86efac; font-size: .58rem; font-weight: 800; }
    .tip em.down { color: #fcd34d; }
    .x-axis { display: flex; padding-top: 7px; color: var(--muted); font-size: .62rem; }
    .x-axis span { flex: 1; text-align: center; transition: color .15s; }
    .x-axis span.is-active { color: var(--navy); font-weight: 800; }

    /* ── Donut ── */
    .donut-wrap { display: grid; place-items: center; margin: 6px 0 14px; }
    .donut { position: relative; display: grid; width: 132px; aspect-ratio: 1; place-items: center; border-radius: 50%; }
    .donut::before { content: ''; position: absolute; inset: 17px; border-radius: 50%; background: var(--surface); box-shadow: inset 0 0 0 1px var(--border-subtle); }
    .donut-center { position: relative; display: flex; flex-direction: column; align-items: center; }
    .donut-center strong { color: var(--ink); font-size: 1.35rem; font-weight: 800; letter-spacing: -.03em; }
    .donut-center small { margin-top: 1px; color: var(--muted); font-size: .5rem; font-weight: 800; letter-spacing: .14em; }
    .donut-legend { display: grid; gap: 4px; }
    .donut-legend > div { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 7px; background: var(--canvas); color: var(--ink-secondary); font-size: .68rem; }
    .donut-legend i { width: 8px; height: 8px; border-radius: 3px; background: var(--dot); }
    .donut-legend strong { margin-left: auto; color: var(--ink); font-weight: 800; }

    /* ── Grille ── */
    .grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); align-items: start; gap: 10px; }
    .main, .side { display: flex; min-width: 0; flex-direction: column; gap: 10px; }

    /* ── Listes ── */
    .rows { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
    .row { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 8px; transition: background 140ms ease; }
    .row + .row { box-shadow: 0 -1px 0 var(--border-subtle); }
    .row:hover { background: var(--canvas); box-shadow: none; }
    .row:hover + .row { box-shadow: none; }
    .row .btn { min-height: 26px; padding: 0 9px; }
    .row.is-done .row-text strong { color: var(--muted); text-decoration: line-through; }
    .row-text { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .row-text strong { overflow: hidden; color: var(--ink); font-size: .72rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
    .row-text small { color: var(--muted); font-size: .62rem; }
    .compact .row { padding: 6px; }
    .empty { padding: 14px 8px; color: var(--muted); font-size: .7rem; text-align: center; list-style: none; }

    .kind-icon { display: grid; width: 26px; height: 26px; flex: 0 0 26px; place-items: center; border-radius: 8px; background: var(--navy-soft); color: var(--navy); }
    .kind-icon app-meet-icon { width: 14px; height: 14px; }
    .avatar { display: grid; width: 26px; height: 26px; flex: 0 0 26px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .52rem; font-weight: 800; }
    .avatar.sm { width: 24px; height: 24px; flex-basis: 24px; font-size: .48rem; }
    .activity-dot { width: 8px; height: 8px; flex: 0 0 8px; margin: 0 5px; border-radius: 50%; }
    .time { min-width: 40px; padding: 4px 0; border-radius: 8px; background: var(--navy-soft); color: var(--navy); font-size: .64rem; font-weight: 800; font-variant-numeric: tabular-nums; text-align: center; }

    .progress { width: 80px; height: 4px; flex: 0 0 80px; overflow: hidden; border-radius: 4px; background: var(--navy-tint); }
    .progress-bar { height: 100%; border-radius: 4px; background: var(--navy); transition: width .6s ease; }
    .progress.is-hot .progress-bar { background: #f59e0b; }
    .pct { width: 30px; color: var(--ink); font-size: .64rem; font-weight: 800; font-variant-numeric: tabular-nums; text-align: right; }
    .meter { height: 4px; margin-bottom: 8px; overflow: hidden; border-radius: 4px; background: var(--navy-tint); }
    .meter-bar { height: 100%; border-radius: 4px; background: var(--online); transition: width .4s ease; }

    .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
    .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
    .badge.active, .badge.live, .badge.doc-valid { background: #dcfce7; color: #15803d; }
    .badge.upcoming, .badge.done { background: #dbeafe; color: #1d4ed8; }
    .badge.pending, .badge.doc-pending { background: #fef3c7; color: #92400e; }
    .badge.doc-missing { background: var(--danger-soft); color: var(--danger); }
    .tag { padding: 1px 8px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 700; white-space: nowrap; }
    .btn.wide { width: 100%; margin-top: 8px; }

    /* ── Recherche & filtres (onglets soulignés, comme Réunions) ── */
    .search { display: flex; height: 32px; align-items: center; gap: 7px; margin-bottom: 8px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
    .search:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .search svg { width: 14px; height: 14px; flex: 0 0 14px; }
    .search input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: .74rem; }
    .chips { display: flex; max-width: 100%; gap: 2px; margin-bottom: 8px; overflow-x: auto; border-bottom: 1px solid var(--border); }
    .chip { display: inline-flex; align-items: center; gap: 6px; padding: 7px 10px 8px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font-size: .72rem; font-weight: 650; white-space: nowrap; cursor: pointer; }
    .chip:hover { color: var(--navy); }
    .chip em { min-width: 18px; padding: 0 5px; border-radius: 99px; background: var(--navy-tint); font-size: .6rem; line-height: 16px; text-align: center; }
    .chip.is-active { border-bottom-color: var(--navy); color: var(--navy); }
    .chip.is-active em { background: var(--navy); color: #fff; }

    .check { display: grid; width: 18px; height: 18px; flex: 0 0 18px; place-items: center; padding: 3px; border: 1.5px solid #cbd5e1; border-radius: 5px; background: var(--surface); color: transparent; cursor: pointer; transition: background 140ms ease, border-color 140ms ease; }
    .check:hover { border-color: var(--navy); }
    .check.is-on { border-color: var(--online); background: var(--online); color: #fff; }

    /* ── Annonces ── */
    .composer { display: flex; align-items: flex-end; gap: 7px; margin-bottom: 10px; }
    .composer textarea { min-width: 0; flex: 1; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; font-size: .74rem; line-height: 1.45; resize: vertical; }
    .composer textarea:focus { border-color: var(--navy); outline: 0; background: var(--surface); }
    .bubbles { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .bubble { padding: 8px 11px 6px; border-left: 3px solid var(--accent); border-radius: 4px 8px 8px 4px; background: var(--canvas); }
    .bubble p { color: var(--ink-secondary); font-size: .72rem; line-height: 1.5; overflow-wrap: anywhere; }
    .bubble time { display: block; margin-top: 3px; color: var(--muted); font-size: .58rem; }

    /* ── Semaine ── */
    .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin-bottom: 8px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
    .day { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 5px 0 6px; border: 0; border-radius: 6px; background: transparent; color: var(--ink-secondary); cursor: pointer; transition: background 140ms ease; }
    .day small { color: var(--muted); font-size: .5rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
    .day strong { font-size: .78rem; font-weight: 800; }
    .day i { width: 4px; height: 4px; border-radius: 50%; background: transparent; }
    .day i.has { background: #94a3b8; }
    .day:hover { background: rgb(255 255 255 / 55%); }
    .day.is-today strong { color: var(--accent); }
    .day.is-active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
    .day.is-active i.has { background: var(--accent); }

    .presence { min-width: 62px; padding: 3px 9px; border: 1px solid var(--border); border-radius: 99px; background: var(--surface); color: var(--muted); font-size: .58rem; font-weight: 800; cursor: pointer; }
    .presence:hover { background: var(--canvas); }
    .presence.is-present { border-color: #bbf7d0; background: #dcfce7; color: #15803d; }
    .presence.is-absent { border-color: #fecaca; background: var(--danger-soft); color: var(--danger); }

    /* ── Réunion à la une (même carte que dans Réunions) ── */
    .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
    .spotlight h2 { margin: 5px 0 0; font-size: .9rem; line-height: 1.35; }
    .spotlight p { color: rgb(255 255 255 / 70%); font-size: .66rem; }
    .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
    .spotlight .btn app-meet-icon { width: 13px; height: 13px; }
    .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
    .spot-tag.live { background: var(--online); color: #062814; }

    /* ── Accès rapide ── */
    .quick { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .quick-btn { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); color: inherit; text-align: left; cursor: pointer; transition: background 140ms ease, border-color 140ms ease; }
    .quick-btn:hover { border-color: #c7d2e5; background: var(--canvas); }
    .quick-icon { display: grid; width: 26px; height: 26px; flex: 0 0 26px; place-items: center; border-radius: 8px; background: var(--navy-soft); color: var(--navy); }
    .quick-icon app-meet-icon { width: 14px; height: 14px; }
    .quick-text { display: flex; min-width: 0; flex-direction: column; }
    .quick-text strong { color: var(--ink); font-size: .7rem; font-weight: 700; }
    .quick-text small { color: var(--muted); font-size: .58rem; }

    @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }

    /* ── Responsive ── */
    @media (max-width: 1100px) {
      .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 960px) {
      .grid, .chart-grid { grid-template-columns: 1fr; }
      .distribution-panel { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 18px; }
      .distribution-panel .panel-head { grid-column: 1 / -1; }
      .donut-wrap { margin: 4px 0; }
    }
    @media (max-width: 640px) {
      .connection { display: none; }
      .metrics { gap: 8px; }
      .metric-card { padding: 11px 12px 9px; }
      .panel { padding: 11px; }
      .plot, .chart-y { height: 150px; }
      .distribution-panel { display: block; }
      .donut-wrap { margin: 8px 0 12px; }
      .progress { width: 48px; flex-basis: 48px; }
      .quick { grid-template-columns: 1fr; }
      .row { flex-wrap: wrap; }
    }
  `,
  ],
})
export class DashboardPageComponent {
  readonly auth = inject(AuthService);
  readonly user = this.auth.currentUser;
  /** Le super admin voit le tableau de bord du manager. */
  readonly role = computed(() => {
    const role = this.auth.role();
    return role === 'super_admin' ? 'manager' : role;
  });
  private readonly router = inject(Router);
  private readonly meetingsService = inject(MeetingsService);

  // ───────── Réunions (mêmes données et mêmes règles que la page Réunions) ─────────
  /** Réunions en direct puis à venir, sans les terminées. */
  readonly activeMeetings = computed(() =>
    this.meetingsService
      .meetings()
      .filter((m) => m.status !== 'ended')
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
  );
  readonly liveCount = computed(() => this.activeMeetings().filter((m) => m.status === 'live').length);
  readonly spotlight = computed(() => this.activeMeetings()[0] ?? null);

  openMeetings(): void {
    void this.router.navigate([MEETINGS_ROUTE]);
  }

  // ───────── Général ─────────
  private readonly now = new Date();
  private readonly todayIdx = (this.now.getDay() + 6) % 7; // lundi = 0
  readonly greeting = this.now.getHours() < 18 ? 'Bonjour' : 'Bonsoir';
  readonly dateLabel = this.now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  readonly toast = signal<string | null>(null);
  private toastTimer?: ReturnType<typeof setTimeout>;

  notify(message: string): void {
    this.toast.set(message);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 2400);
  }

  initials(name: string): string {
    return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  }

  roleLabel(): string {
    const map: Record<string, string> = {
      student: 'Espace Étudiant',
      teacher: 'Espace Enseignant',
      manager: 'Espace Manager',
      super_admin: 'Espace Super admin',
    };
    // libellé d'après le vrai rôle
    return map[this.auth.role() ?? ''] ?? '';
  }

  currentFocus(): string {
    const map: Record<string, string> = {
      student: 'Allemand B1 — Module 4',
      teacher: 'Séance : Préparation IELTS',
      manager: 'Suivi des inscriptions',
    };
    return map[this.role() ?? ''] ?? 'Tableau de bord';
  }

  // ───────── Semaine (étudiant & enseignant) ─────────
  readonly weekDays = (() => {
    const monday = new Date(this.now);
    monday.setDate(this.now.getDate() - this.todayIdx);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return {
        idx: i,
        num: d.getDate(),
        label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''),
        today: i === this.todayIdx,
      };
    });
  })();
  readonly selectedDay = signal(this.todayIdx);

  private readonly studentSchedule: Record<number, Session[]> = {
    0: [{ time: '10:00', title: 'Allemand B1', who: 'Sonia Mansouri', type: 'Cours' }, { time: '16:00', title: 'Admission Master', who: 'Sonia Mansouri', type: 'RDV' }],
    1: [{ time: '14:00', title: 'Préparation IELTS', who: 'Yassine Hamdi', type: 'Atelier' }],
    2: [{ time: '10:00', title: 'Allemand B1', who: 'Sonia Mansouri', type: 'Cours' }],
    3: [{ time: '14:00', title: 'Préparation IELTS', who: 'Yassine Hamdi', type: 'Atelier' }, { time: '17:00', title: 'Dossier Visa', who: 'Nadia Chaabane', type: 'RDV' }],
    4: [{ time: '09:00', title: 'Dossier Visa France', who: 'Nadia Chaabane', type: 'RDV' }],
  };
  private readonly teacherSchedule: Record<number, Session[]> = {
    0: [{ time: '09:00', title: 'Allemand B1', who: 'Groupe A', type: 'Cours' }, { time: '14:00', title: 'Français A2', who: 'Groupe C', type: 'Cours' }],
    1: [{ time: '10:00', title: 'Préparation IELTS', who: 'Groupe B', type: 'Atelier' }],
    2: [{ time: '09:00', title: 'Allemand B1', who: 'Groupe A', type: 'Cours' }, { time: '15:00', title: 'Préparation IELTS', who: 'Groupe B', type: 'Atelier' }],
    3: [{ time: '11:00', title: 'Français A2', who: 'Groupe C', type: 'Cours' }],
    4: [{ time: '09:00', title: 'Allemand B1', who: 'Groupe A', type: 'Cours' }],
  };

  private schedule(): Record<number, Session[]> {
    return this.role() === 'teacher' ? this.teacherSchedule : this.studentSchedule;
  }
  readonly daySessions = computed(() => this.schedule()[this.selectedDay()] ?? []);
  hasSessions(idx: number): boolean {
    return (this.schedule()[idx] ?? []).length > 0;
  }
  private weekSessionCount(): number {
    return Object.values(this.schedule()).reduce((n, list) => n + list.length, 0);
  }

  // ───────── Étudiant ─────────
  readonly studentCourses = [
    { name: 'Allemand B1',         teacher: 'Sonia Mansouri', progress: 72 },
    { name: 'Préparation IELTS',   teacher: 'Yassine Hamdi',  progress: 45 },
    { name: 'Dossier Visa France', teacher: 'Nadia Chaabane', progress: 90 },
    { name: 'Admission Master',    teacher: 'Sonia Mansouri', progress: 30 },
  ];
  private readonly avgProgress = Math.round(
    this.studentCourses.reduce((s, c) => s + c.progress, 0) / this.studentCourses.length
  );

  readonly tasks = signal<Task[]>([
    { id: 1, title: 'Exercices de grammaire — Konjunktiv', course: 'Allemand B1',         due: 'Demain', done: false },
    { id: 2, title: 'Essai IELTS Writing Task 2',          course: 'Préparation IELTS',   due: 'Ven.',   done: false },
    { id: 3, title: 'Traduire l’attestation d’hébergement', course: 'Dossier Visa France', due: 'Lun.',   done: true  },
    { id: 4, title: 'Lettre de motivation (brouillon)',    course: 'Admission Master',    due: 'Mer.',   done: false },
  ]);
  readonly tasksDone = computed(() => this.tasks().filter((t) => t.done).length);
  readonly tasksPct = computed(() => Math.round((this.tasksDone() / (this.tasks().length || 1)) * 100));
  toggleTask(id: number): void {
    this.tasks.update((list) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  }

  readonly visaDocs = signal<VisaDoc[]>([
    { name: 'Passeport',                  status: 'valid'   },
    { name: 'Attestation d’inscription',  status: 'valid'   },
    { name: 'Photos d’identité',          status: 'valid'   },
    { name: 'Justificatif de ressources', status: 'pending' },
    { name: 'Attestation d’hébergement',  status: 'pending' },
    { name: 'Assurance voyage',           status: 'missing' },
  ]);
  private readonly docsValid = computed(() => this.visaDocs().filter((d) => d.status === 'valid').length);
  readonly docsPct = computed(() => Math.round((this.docsValid() / (this.visaDocs().length || 1)) * 100));
  docLabel(status: VisaDoc['status']): string {
    return { valid: 'Validé', pending: 'En attente', missing: 'Manquant' }[status];
  }

  // ───────── Enseignant ─────────
  readonly teacherStudents = [
    { name: 'Amira Bensalem', initials: 'AB', course: 'Allemand B1',       progress: 72, status: 'active',  statusLabel: 'Actif'      },
    { name: 'Karim Trabelsi', initials: 'KT', course: 'Préparation IELTS', progress: 45, status: 'pending', statusLabel: 'En attente' },
    { name: 'Lina Gharbi',    initials: 'LG', course: 'Allemand B1',       progress: 88, status: 'done',    statusLabel: 'Terminé'    },
    { name: 'Omar Jebali',    initials: 'OJ', course: 'Français A2',       progress: 60, status: 'active',  statusLabel: 'Actif'      },
  ];
  readonly studentFilters: { id: StudentFilter; label: string }[] = [
    { id: 'all', label: 'Tous' }, { id: 'active', label: 'Actifs' },
    { id: 'pending', label: 'En attente' }, { id: 'done', label: 'Terminés' },
  ];
  readonly query = signal('');
  readonly studentFilter = signal<StudentFilter>('all');
  readonly filteredStudents = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.studentFilter();
    return this.teacherStudents.filter(
      (s) => (f === 'all' || s.status === f) && (!q || (s.name + ' ' + s.course).toLowerCase().includes(q))
    );
  });

  readonly presence = signal<Record<string, Presence>>({});
  readonly presentCount = computed(() => Object.values(this.presence()).filter((p) => p === 'present').length);
  cyclePresence(name: string): void {
    const next: Record<string, Presence> = { null: 'present', present: 'absent', absent: null };
    this.presence.update((p) => ({ ...p, [name]: next[String(p[name] ?? null)] }));
  }
  markAllPresent(): void {
    this.presence.set(Object.fromEntries(this.teacherStudents.map((s) => [s.name, 'present' as Presence])));
    this.notify('Tous les étudiants sont marqués présents');
  }

  readonly corrections = [
    { title: 'Dictée n°3',    course: 'Allemand B1',       count: 12 },
    { title: 'Writing Task 2', course: 'Préparation IELTS', count: 8 },
    { title: 'Quiz oral A2',  course: 'Français A2',       count: 5 },
  ];
  readonly correctionsTotal = this.corrections.reduce((n, c) => n + c.count, 0);

  private idCounter = 100;
  readonly draft = signal('');
  readonly announcements = signal<Announcement[]>([
    { id: 1, text: 'Rappel : le test de grammaire B1 aura lieu vendredi à 9h.', time: 'Hier, 17:40' },
  ]);
  publish(): void {
    const text = this.draft().trim();
    if (!text) return;
    const time = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    this.announcements.update((list) => [{ id: ++this.idCounter, text, time: 'Aujourd’hui, ' + time }, ...list]);
    this.draft.set('');
    this.notify('Annonce publiée');
  }

  // ───────── Manager ─────────
  readonly revenue = [
    { m: 'Juil.', v: 11 }, { m: 'Août', v: 9 }, { m: 'Sept.', v: 14 },
    { m: 'Oct.', v: 16 }, { m: 'Nov.', v: 15 }, { m: 'Déc.', v: 18 },
  ];
  readonly revenueMax = Math.max(...this.revenue.map((r) => r.v));
  readonly revenueTrend = computed(() => {
    const last = this.revenue[this.revenue.length - 1].v;
    const prev = this.revenue[this.revenue.length - 2].v;
    return Math.round(((last - prev) / prev) * 100);
  });

  // Courbe des revenus (viewBox 700×220, marge 10px haut/bas), points centrés sur leurs colonnes
  readonly revenueAxisMax = Math.ceil(this.revenueMax / 5) * 5;
  readonly revenueTicks = [4, 3, 2, 1, 0].map((i) => (this.revenueAxisMax / 4) * i);
  readonly revenueGrid = [10, 60, 110, 160, 210];
  readonly revenuePoints = this.revenue.map((r, i) => {
    const x = +(((i + 0.5) * 700) / this.revenue.length).toFixed(2);
    const y = +(210 - (r.v / this.revenueAxisMax) * 200).toFixed(2);
    return { m: r.m, v: r.v, x, y, px: +((x / 700) * 100).toFixed(2), py: +((y / 220) * 100).toFixed(2) };
  });
  readonly revenueLine = this.revenuePoints
    .map((p, i, arr) => {
      if (!i) return 'M' + p.x + ' ' + p.y;
      const q = arr[i - 1];
      const cx = +((q.x + p.x) / 2).toFixed(2);
      return 'C' + cx + ' ' + q.y + ' ' + cx + ' ' + p.y + ' ' + p.x + ' ' + p.y;
    })
    .join(' ');
  readonly revenueArea =
    this.revenueLine + ' L' + this.revenuePoints[this.revenuePoints.length - 1].x + ' 210 L' + this.revenuePoints[0].x + ' 210 Z';
  readonly hoverIdx = signal<number | null>(null);
  readonly revenueActive = computed(() => {
    const i = this.hoverIdx() ?? this.revenuePoints.length - 1;
    const p = this.revenuePoints[i];
    const prev = this.revenuePoints[i - 1];
    return { ...p, i, delta: prev ? Math.round(((p.v - prev.v) / prev.v) * 100) : (null as number | null) };
  });

  readonly requests = signal<Req[]>([
    { id: 1, name: 'Amira Bensalem', course: 'Allemand B1',        amount: 350, status: 'new' },
    { id: 2, name: 'Sami Ayari',     course: 'Préparation IELTS',  amount: 420, status: 'new' },
    { id: 3, name: 'Yosra Dridi',    course: 'Dossier Visa France', amount: 500, status: 'new' },
    { id: 4, name: 'Lina Gharbi',    course: 'Allemand B1',        amount: 350, status: 'approved' },
    { id: 5, name: 'Hedi Karray',    course: 'Français A2',        amount: 300, status: 'rejected' },
  ]);
  readonly pendingRequests = computed(() => this.requests().filter((r) => r.status === 'new'));
  readonly pipeline = computed(() => {
    const list = this.requests();
    return {
      new: list.filter((r) => r.status === 'new').length,
      approved: list.filter((r) => r.status === 'approved').length,
      rejected: list.filter((r) => r.status === 'rejected').length,
    };
  });
  decide(id: number, status: ReqStatus): void {
    const target = this.requests().find((r) => r.id === id);
    this.requests.update((list) => list.map((r) => (r.id === id ? { ...r, status } : r)));
    if (target) this.notify(`${target.name} : inscription ${status === 'approved' ? 'validée' : 'refusée'}`);
  }

  readonly treatedPct = computed(() => {
    const p = this.pipeline();
    const total = p.new + p.approved + p.rejected;
    return total ? Math.round(((p.approved + p.rejected) / total) * 100) : 0;
  });
  readonly pipelineGradient = computed(() => {
    const p = this.pipeline();
    const total = p.new + p.approved + p.rejected;
    if (!total) return '#e3e8f2';
    const a = (p.new / total) * 100;
    const b = a + (p.approved / total) * 100;
    return `conic-gradient(#3b82f6 0 ${a}%, #22c55e ${a}% ${b}%, #cbd5e1 ${b}% 100%)`;
  });

  readonly teacherLoad = [
    { name: 'Sonia Mansouri', students: 52, load: 85 },
    { name: 'Yassine Hamdi',  students: 38, load: 60 },
    { name: 'Nadia Chaabane', students: 27, load: 45 },
  ];

  readonly activityFilters: { id: ActivityType | 'all'; label: string }[] = [
    { id: 'all', label: 'Tout' }, { id: 'signup', label: 'Inscriptions' },
    { id: 'payment', label: 'Paiements' }, { id: 'doc', label: 'Documents' }, { id: 'message', label: 'Messages' },
  ];
  readonly activityFilter = signal<ActivityType | 'all'>('all');
  private readonly managerActivity: Activity[] = [
    { text: 'Nouvelle inscription : Amira Bensalem (Allemand B1)', time: 'Il y a 10 min', color: '#3b82f6', type: 'signup' },
    { text: 'Paiement reçu : Karim Trabelsi — 350 TND',            time: 'Il y a 35 min', color: '#22c55e', type: 'payment' },
    { text: 'Document soumis : Dossier visa — Lina Gharbi',        time: 'Il y a 1h',     color: '#111e36', type: 'doc' },
    { text: 'Nouveau message conseiller : Omar Jebali',            time: 'Il y a 2h',     color: '#eab308', type: 'message' },
    { text: 'Paiement reçu : Sami Ayari — 420 TND',                time: 'Hier, 16h30',   color: '#22c55e', type: 'payment' },
  ];
  readonly filteredActivity = computed(() => {
    const f = this.activityFilter();
    return f === 'all' ? this.managerActivity : this.managerActivity.filter((a) => a.type === f);
  });

  studentCount(id: StudentFilter): number {
    return id === 'all' ? this.teacherStudents.length : this.teacherStudents.filter((s) => s.status === id).length;
  }
  activityCount(id: ActivityType | 'all'): number {
    return id === 'all' ? this.managerActivity.length : this.managerActivity.filter((a) => a.type === id).length;
  }

  // ───────── Hero, stats, raccourcis ─────────
  readonly heroHint = computed(() => {
    const live = this.liveCount();
    const meetingHint = live ? ` · ${live} réunion${live > 1 ? 's' : ''} en direct` : '';
    return this.roleHint() + meetingHint;
  });

  private readonly roleHint = computed(() => {
    switch (this.role()) {
      case 'student': {
        const left = this.tasks().length - this.tasksDone();
        return left ? `${left} devoir${left > 1 ? 's' : ''} à rendre` : 'Tous vos devoirs sont rendus ✓';
      }
      case 'teacher': return `${this.correctionsTotal} copies à corriger`;
      default: {
        const n = this.pendingRequests().length;
        return n ? `${n} inscription${n > 1 ? 's' : ''} à valider` : 'Rien en attente ✓';
      }
    }
  });

  readonly statsCards = computed(() => {
    const ICON: Record<'book' | 'file' | 'check' | 'bars' | 'users' | 'users2' | 'cal' | 'money' | 'pen', IconName> = { book: 'book', file: 'file', check: 'check', bars: 'bars', users: 'users', users2: 'users', cal: 'calendar', money: 'money', pen: 'pen' };
    type Tone = 'positive' | 'negative' | 'neutral';
    const BLUE = '#111e36', SKY = '#3b82f6', AMBER = '#f59e0b', GREEN = '#22c55e';

    if (this.role() === 'student') {
      const left = this.tasks().length - this.tasksDone();
      return [
        { label: 'Cours inscrits',   value: String(this.studentCourses.length),           color: BLUE,  icon: ICON.book,  tone: 'neutral' as Tone,  foot: '● EN COURS',                         note: 'Cours auxquels vous êtes inscrit' },
        { label: 'Devoirs rendus',   value: `${this.tasksDone()}/${this.tasks().length}`, color: SKY,   icon: ICON.check, tone: (left ? 'negative' : 'positive') as Tone, foot: left ? `${left} à rendre` : '✓ À JOUR', note: 'Avancement de vos devoirs' },
        { label: 'Dossier visa',     value: `${this.docsPct()}%`,                         color: AMBER, icon: ICON.file,  tone: (this.docsPct() === 100 ? 'positive' : 'negative') as Tone, foot: this.docsPct() === 100 ? '✓ COMPLET' : 'INCOMPLET', note: `${this.docsValid()} documents validés sur ${this.visaDocs().length}` },
        { label: 'Progression moy.', value: `${this.avgProgress}%`,                       color: GREEN, icon: ICON.bars,  tone: 'positive' as Tone, foot: '↗ MOYENNE',                          note: 'Calculée sur l’ensemble de vos cours' },
      ];
    }
    if (this.role() === 'teacher') return [
      { label: 'Étudiants',         value: String(this.teacherStudents.length * 6),                  color: BLUE,  icon: ICON.users, tone: 'neutral' as Tone,  foot: '● TOUS GROUPES',  note: 'Effectif total suivi' },
      { label: 'Séances / semaine', value: String(this.weekSessionCount()),                          color: SKY,   icon: ICON.cal,   tone: 'neutral' as Tone,  foot: '● PLANIFIÉES',    note: 'Cours et ateliers de la semaine' },
      { label: 'Présents',          value: `${this.presentCount()}/${this.teacherStudents.length}`,  color: GREEN, icon: ICON.check, tone: 'positive' as Tone, foot: '● AUJOURD’HUI',   note: 'Groupe A — appel du jour' },
      { label: 'Copies à corriger', value: String(this.correctionsTotal),                            color: AMBER, icon: ICON.pen,   tone: (this.correctionsTotal ? 'negative' : 'positive') as Tone, foot: this.correctionsTotal ? 'À TRAITER' : '✓ TOUT CORRIGÉ', note: 'Copies en attente de correction' },
    ];
    const pend = this.pendingRequests().length;
    return [
      { label: 'Étudiants',      value: '142', color: BLUE,  icon: ICON.users,  tone: 'neutral' as Tone,  foot: '● INSCRITS',     note: 'Effectif total de l’école' },
      { label: 'Enseignants',    value: '11',  color: SKY,   icon: ICON.users2, tone: 'neutral' as Tone,  foot: '● ACTIFS',       note: 'Équipe pédagogique' },
      { label: 'À valider',      value: String(pend), color: AMBER, icon: ICON.file, tone: (pend ? 'negative' : 'positive') as Tone, foot: pend ? 'EN ATTENTE' : '✓ RIEN EN ATTENTE', note: 'Inscriptions à traiter' },
      { label: 'Revenus (mois)', value: this.revenue[this.revenue.length - 1].v + 'k', color: GREEN, icon: ICON.money, tone: (this.revenueTrend() >= 0 ? 'positive' : 'negative') as Tone, foot: (this.revenueTrend() >= 0 ? '↗ +' : '↘ ') + this.revenueTrend() + '%', note: 'Variation vs mois précédent' },
    ];
  });

  readonly quickActions = computed(() => {
    switch (this.role()) {
      case 'student': return [
        { title: 'Documents',  sub: 'Déposer un fichier', icon: 'file' as IconName },
        { title: 'Messages',   sub: 'Mes conseillers',    icon: 'chat' as IconName },
        { title: 'Ressources', sub: 'Supports de cours',  icon: 'book' as IconName },
        { title: 'Paiements',  sub: 'Mes échéances',      icon: 'money' as IconName },
      ];
      case 'teacher': return [
        { title: 'Créer un cours', sub: 'Nouvelle session',  icon: 'plus' as IconName },
        { title: 'Notes',          sub: 'Saisir les notes',  icon: 'notes' as IconName },
        { title: 'Messages',       sub: 'Étudiants',         icon: 'chat' as IconName },
        { title: 'Ressources',     sub: 'Partager un fichier', icon: 'copy' as IconName },
      ];
      default: return [
        { title: 'Inscriptions', sub: 'Nouveaux dossiers', icon: 'notes' as IconName },
        { title: 'Paiements',    sub: 'Suivi financier',   icon: 'money' as IconName },
        { title: 'Équipe',       sub: 'Enseignants',       icon: 'users' as IconName },
        { title: 'Rapports',     sub: 'Exporter',          icon: 'bars' as IconName },
      ];
    }
  });
}