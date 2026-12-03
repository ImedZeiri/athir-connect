import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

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
  imports: [RouterOutlet],
  template: `
    <div class="dash">

      <!-- EN-TÊTE DE PAGE -->
      <header class="page-header">
        <div class="ph-left">
          <div class="eyebrow">{{ dateLabel }} <span class="eyebrow-dash"></span> {{ roleLabel() }}</div>
          <h1>{{ greeting }}, {{ user()?.name }}</h1>
          <p class="subtitle">{{ heroHint() }}</p>
        </div>
        <div class="ph-right">
          <span class="connection"><i></i> EN LIGNE</span>
          <div class="hero-avatar">{{ user()?.avatar }}</div>
        </div>
      </header>

      <!-- INDICATEURS -->
      <section class="metrics" aria-label="Indicateurs">
        @for (card of statsCards(); track card.label) {
          <article class="metric-card" [style.--c]="card.color">
            <div class="metric-heading">
              <span>{{ card.label }}</span>
              <span class="metric-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" [innerHTML]="safe(card.icon)"></svg>
              </span>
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
                        <stop offset="0%" stop-color="#406fc3" stop-opacity=".22" />
                        <stop offset="100%" stop-color="#406fc3" stop-opacity="0" />
                      </linearGradient>
                    </defs>
                    @for (g of revenueGrid; track g) {
                      <line x1="0" [attr.y1]="g" x2="700" [attr.y2]="g" stroke="#e8edf5" stroke-dasharray="3 5" vector-effect="non-scaling-stroke" />
                    }
                    <path [attr.d]="revenueArea" fill="url(#areaFill)" />
                    <path [attr.d]="revenueLine" fill="none" stroke="#4774c8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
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
              <div><i style="--dot:#4b74c7"></i><span>À traiter</span><strong>{{ pipeline().new }}</strong></div>
              <div><i style="--dot:#49b88a"></i><span>Validées</span><strong>{{ pipeline().approved }}</strong></div>
              <div><i style="--dot:#c5cfdf"></i><span>Refusées</span><strong>{{ pipeline().rejected }}</strong></div>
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
                  <div><span class="eyebrow">APPRENTISSAGE</span><h2>Mes cours en cours</h2></div>
                  <span class="count">{{ studentCourses.length }}</span>
                </div>
                <ul class="rows">
                  @for (c of studentCourses; track c.name) {
                    <li class="row">
                      <span class="kind-icon">#</span>
                      <div class="row-text"><strong>{{ c.name }}</strong><small>{{ c.teacher }}</small></div>
                      <div class="progress"><div class="progress-bar" [style.width]="c.progress + '%'"></div></div>
                      <span class="pct">{{ c.progress }}%</span>
                      <button type="button" class="btn ghost" (click)="notify('Reprise de « ' + c.name + ' »')">Reprendre</button>
                    </li>
                  }
                </ul>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="eyebrow">À FAIRE</span><h2>Mes devoirs</h2></div>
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
                  <div><span class="eyebrow">SUIVI</span><h2>Mes étudiants</h2></div>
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
                  <div><span class="eyebrow">COMMUNICATION</span><h2>Annonces à la classe</h2></div>
                  <span class="count">{{ announcements().length }}</span>
                </div>
                <div class="composer">
                  <textarea #box rows="2" placeholder="Écrire une annonce… (Ctrl + Entrée pour publier)" aria-label="Nouvelle annonce" [value]="draft()" (input)="draft.set(box.value)" (keydown.control.enter)="publish()"></textarea>
                  <button type="button" class="btn primary" [disabled]="!draft().trim()" (click)="publish()">Publier</button>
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
                  <div><span class="eyebrow">VALIDATION</span><h2>Inscriptions à traiter</h2></div>
                  <span class="alert-count">{{ pendingRequests().length }} À TRAITER</span>
                </div>
                <ul class="rows">
                  @for (r of pendingRequests(); track r.id) {
                    <li class="row">
                      <span class="avatar">{{ initials(r.name) }}</span>
                      <div class="row-text"><strong>{{ r.name }}</strong><small>{{ r.course }} · {{ r.amount }} TND</small></div>
                      <button type="button" class="btn ghost danger" (click)="decide(r.id, 'rejected')">Refuser</button>
                      <button type="button" class="btn primary" (click)="decide(r.id, 'approved')">Valider</button>
                    </li>
                  } @empty {
                    <li class="empty">🎉 Toutes les inscriptions ont été traitées.</li>
                  }
                </ul>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="eyebrow">FLUX</span><h2>Activité récente</h2></div>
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

          <section class="focus">
            <div class="focus-head"><span class="eyebrow eyebrow-light">EN COURS</span><span class="focus-chip">✦ FOCUS</span></div>
            <strong>{{ currentFocus() }}</strong>
            <small>Mis à jour à l’instant</small>
          </section>

          @if (role() !== 'manager') {
            <section class="panel">
              <div class="panel-head">
                <div><span class="eyebrow">AGENDA</span><h2>Ma semaine</h2></div>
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
                  <li class="empty">Rien de prévu ce jour-là. 🌿</li>
                }
              </ul>
            </section>
          }

          @switch (role()) {
            @case ('student') {
              <section class="panel">
                <div class="panel-head">
                  <div><span class="eyebrow">VISA FRANCE</span><h2>Mon dossier</h2></div>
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
                  <div><span class="eyebrow">AUJOURD’HUI</span><h2>Présences</h2></div>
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
                <button type="button" class="btn ghost wide" (click)="markAllPresent()">Tout marquer présent</button>
              </section>

              <section class="panel">
                <div class="panel-head">
                  <div><span class="eyebrow">À CORRIGER</span><h2>Copies en attente</h2></div>
                  <span class="count">{{ correctionsTotal }}</span>
                </div>
                <ul class="rows compact">
                  @for (c of corrections; track c.title) {
                    <li class="row">
                      <span class="kind-icon">✎</span>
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
                  <div><span class="eyebrow">ÉQUIPE</span><h2>Charge des enseignants</h2></div>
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
              <div><span class="eyebrow">RACCOURCIS</span><h2>Accès rapide</h2></div>
            </div>
            <div class="quick">
              @for (q of quickActions(); track q.title) {
                <button type="button" class="quick-btn" (click)="notify('« ' + q.title + ' » : à relier à votre route')">
                  <span class="quick-icon">{{ q.emoji }}</span>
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

      <router-outlet />
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap');

    :host {
      --navy: #152239;
      --primary: #315a9e;
      --primary-hover: #244b8c;
      --accent: #4774c8;
      --online: #49b88a;
      --surface: #fff;
      --canvas: #f5f7fb;
      --border: #e5eaf2;
      --line: #eef1f6;
      --muted: #8895a8;
      --ink: #24334b;
      --ink-2: #55677f;
      --title: #1d2d45;
      --tint: #eaf0fa;
      --radius: 10px;
      display: block;
      background: transparent;
      color: var(--ink);
      font-family: 'DM Sans', sans-serif;
      font-synthesis: none;
      -webkit-font-smoothing: antialiased;
    }

    * { box-sizing: border-box; }
    svg { width: 100%; height: 100%; }
    button { font: inherit; cursor: pointer; }
    h1, h2, h3, p, em { margin: 0; font-style: normal; }
    h1, h2, h3 { font-family: 'Manrope', sans-serif; }
    :focus-visible { outline: 2px solid #93b6f1; outline-offset: 2px; }

    .dash { display: flex; flex-direction: column; gap: 14px; max-width: 1440px; margin: 0 auto; padding: clamp(12px, 2vw, 26px) clamp(12px, 2.4vw, 32px); min-height: 100dvh; }
    .eyebrow { color: #6682ae; font-size: 9px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
    .eyebrow-light { color: rgb(255 255 255 / 60%); }
    .eyebrow-dash { display: inline-block; width: 11px; height: 1px; margin: 0 7px; background: #b8c8db; vertical-align: middle; }

    /* ── En-tête ── */
    .page-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .page-header h1 { margin: 5px 0 3px; color: var(--title); font-size: clamp(20px, 2.2vw, 25px); font-weight: 800; letter-spacing: -.04em; }
    .subtitle { color: var(--muted); font-size: 12px; }
    .ph-right { display: flex; align-items: center; gap: 12px; }
    .connection { display: flex; align-items: center; gap: 6px; padding: 5px 9px; border: 1px solid #d9efe4; border-radius: 999px; background: #f1faf6; color: #3f7e64; font-size: 9px; font-weight: 800; letter-spacing: .1em; }
    .connection i { width: 6px; height: 6px; border-radius: 50%; background: var(--online); box-shadow: 0 0 0 3px #49b88a22; }
    .hero-avatar { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: linear-gradient(135deg, #dce7f6, #c6d8f1); color: #2f4f7a; font-size: 10px; font-weight: 800; }

    /* ── Indicateurs ── */
    .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .metric-card, .panel { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); box-shadow: 0 2px 10px #233a5b07; }
    .metric-card { position: relative; display: flex; flex-direction: column; padding: 13px 15px 11px; overflow: hidden; transition: transform .2s, box-shadow .2s; }
    .metric-card::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--c); opacity: .85; }
    .metric-card:hover { transform: translateY(-1px); box-shadow: 0 8px 20px #233a5b12; }
    .metric-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: #6f7d92; font-size: 11px; font-weight: 700; }
    .metric-icon { width: 26px; height: 26px; flex: 0 0 26px; padding: 6px; border-radius: 7px; color: var(--c); background: color-mix(in srgb, var(--c) 11%, white); }
    .metric-value { margin: 8px 0 6px; color: #202f47; font: 800 clamp(22px, 2.3vw, 27px)/1.1 'Manrope', sans-serif; letter-spacing: -.05em; }
    .metric-foot { display: flex; align-items: center; gap: 6px; }
    .delta { padding: 3px 6px; border-radius: 4px; font-size: 9px; font-weight: 800; letter-spacing: .02em; }
    .delta.positive { background: #e8f7ee; color: #27865c; }
    .delta.negative { background: #fff1ec; color: #bb6d48; }
    .delta.neutral { background: #eaf1fc; color: #4e7cbd; }
    .metric-annotation { margin-top: 7px; color: #a2adba; font-size: 10px; line-height: 1.35; }

    /* ── Panneaux ── */
    .panel { min-width: 0; padding: 14px 16px; }
    .panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .panel-head h2 { color: #283952; font-size: 13px; font-weight: 800; letter-spacing: -.01em; }
    .eyebrow + h2 { margin-top: 4px; }
    .panel-head p { margin-top: 3px; color: #98a4b2; font-size: 10px; }
    .count { display: grid; place-items: center; min-width: 24px; height: 20px; padding: 0 7px; border-radius: 999px; background: var(--tint); color: #2b548f; font-size: 10px; font-weight: 800; }
    .alert-count { padding: 4px 8px; border-radius: 999px; background: #fff2e7; color: #9d6b48; font-size: 9px; font-weight: 800; white-space: nowrap; }
    .trend { padding: 4px 8px; border-radius: 999px; background: #e8f7ee; color: #27865c; font-size: 10px; font-weight: 800; white-space: nowrap; }
    .trend.down { background: #fff1ec; color: #bb6d48; }
    .hint { margin: -2px 0 6px; color: var(--muted); font-size: 10px; }

    /* ── Graphique revenus ── */
    .chart-grid { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(250px, 1fr); gap: 12px; }
    .chart-wrapper { display: flex; gap: 8px; margin-top: 6px; }
    .chart-y { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; width: 26px; height: 170px; margin-top: -5px; padding-bottom: 0; color: #a4afbd; font-size: 9px; font-variant-numeric: tabular-nums; }
    .chart-area { flex: 1; min-width: 0; }
    .plot { position: relative; height: 170px; }
    .plot svg { position: absolute; inset: 0; overflow: visible; }
    .cols { position: absolute; inset: 0; display: flex; }
    .col { position: relative; flex: 1; outline: 0; cursor: crosshair; }
    .col .guide { position: absolute; left: 50%; top: 0; bottom: 0; width: 0; border-left: 1px dashed transparent; transition: border-color .15s; }
    .col .dot { position: absolute; left: 50%; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border: 2px solid var(--accent); border-radius: 50%; background: #fff; transition: transform .15s, background .15s; }
    .col.is-active .guide { border-color: #b8c8e4; }
    .col.is-active .dot { background: var(--accent); transform: scale(1.3); box-shadow: 0 0 0 4px #4774c826; }
    .tip { position: absolute; z-index: 2; display: flex; flex-direction: column; gap: 1px; padding: 6px 9px; border-radius: 7px; background: var(--navy); color: #fff; box-shadow: 0 8px 20px #15223933; pointer-events: none; transform: translate(-50%, calc(-100% - 12px)); transition: left .18s, top .18s; white-space: nowrap; }
    .tip small { color: #9db1d1; font-size: 9px; font-weight: 600; }
    .tip strong { font: 800 12px 'Manrope', sans-serif; }
    .tip em { color: #7fd6ad; font-size: 9px; font-weight: 800; }
    .tip em.down { color: #f0a98a; }
    .x-axis { display: flex; padding-top: 7px; color: #a4afbd; font-size: 10px; }
    .x-axis span { flex: 1; text-align: center; transition: color .15s; }
    .x-axis span.is-active { color: #2b548f; font-weight: 800; }

    /* ── Donut ── */
    .donut-wrap { display: grid; place-items: center; margin: 6px 0 14px; }
    .donut { position: relative; display: grid; place-items: center; width: 132px; aspect-ratio: 1; border-radius: 50%; }
    .donut::before { content: ''; position: absolute; inset: 17px; border-radius: 50%; background: #fff; box-shadow: inset 0 0 0 1px #edf1f7; }
    .donut-center { position: relative; display: flex; flex-direction: column; align-items: center; }
    .donut-center strong { color: #293b57; font: 800 22px 'Manrope', sans-serif; letter-spacing: -.04em; }
    .donut-center small { margin-top: 1px; color: #9aa8ba; font-size: 7px; font-weight: 800; letter-spacing: .14em; }
    .donut-legend { display: grid; gap: 4px; }
    .donut-legend > div { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px; background: #f8fafd; color: #738197; font-size: 11px; }
    .donut-legend i { width: 8px; height: 8px; border-radius: 3px; background: var(--dot); }
    .donut-legend strong { margin-left: auto; color: #3c4b63; font-weight: 800; }

    /* ── Grille ── */
    .grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 12px; align-items: start; }
    .main, .side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }

    /* ── Listes ── */
    .rows { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
    .row { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 7px; transition: background .15s; }
    .row + .row { box-shadow: 0 -1px 0 var(--line); }
    .row:hover { background: #f6f9fd; box-shadow: none; }
    .row:hover + .row { box-shadow: none; }
    .row.is-done .row-text strong { color: var(--muted); text-decoration: line-through; }
    .row-text { display: flex; flex: 1; flex-direction: column; gap: 1px; min-width: 0; }
    .row-text strong { overflow: hidden; color: #37475e; font-size: 11.5px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
    .row-text small { color: #9aa7b5; font-size: 10px; }
    .compact .row { padding: 6px; }
    .compact .row-text strong { font-size: 11px; }
    .empty { padding: 14px 8px; color: #8998aa; font-size: 11px; text-align: center; list-style: none; }

    .kind-icon { display: grid; place-items: center; width: 26px; height: 26px; flex: 0 0 26px; border-radius: 7px; background: #eaf1fc; color: #4e7cbd; font-size: 12px; font-weight: 800; }
    .avatar { display: grid; place-items: center; width: 26px; height: 26px; flex: 0 0 26px; border-radius: 50%; background: linear-gradient(135deg, #e3ecf8, #cfdef2); color: #2f4f7a; font-size: 9px; font-weight: 800; }
    .avatar.sm { width: 24px; height: 24px; flex-basis: 24px; font-size: 8px; }
    .activity-dot { width: 8px; height: 8px; flex: 0 0 8px; margin: 0 5px; border-radius: 50%; box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 0%, transparent); }
    .time { min-width: 38px; padding: 3px 0; border-radius: 5px; background: var(--tint); color: #2b548f; font-size: 10px; font-weight: 800; text-align: center; font-variant-numeric: tabular-nums; }

    .progress { width: 80px; height: 4px; flex: 0 0 80px; overflow: hidden; border-radius: 4px; background: #e8edf5; }
    .progress-bar { height: 100%; border-radius: 4px; background: linear-gradient(90deg, #315a9e, #6f9ae0); transition: width .6s ease; }
    .progress.is-hot .progress-bar { background: linear-gradient(90deg, #d9a35a, #bb6d48); }
    .pct { width: 30px; color: #35445c; font-size: 10px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
    .meter { height: 4px; margin-bottom: 8px; overflow: hidden; border-radius: 4px; background: #e8f0ee; }
    .meter-bar { height: 100%; border-radius: 4px; background: linear-gradient(90deg, #69ae91, #49b88a); transition: width .4s ease; }

    .badge { padding: 3px 7px; border-radius: 999px; font-size: 9px; font-weight: 800; white-space: nowrap; }
    .badge.active, .badge.doc-valid { background: #e8f7ee; color: #27865c; }
    .badge.pending, .badge.doc-pending { background: #fff3e7; color: #9d6b48; }
    .badge.done { background: var(--tint); color: #2b548f; }
    .badge.doc-missing { background: #fff1ec; color: #bb6d48; }
    .tag { padding: 3px 7px; border-radius: 999px; background: #f0f4fa; color: var(--ink-2); font-size: 9px; font-weight: 700; white-space: nowrap; }

    /* ── Boutons ── */
    .btn { padding: 5px 10px; border: 1px solid transparent; border-radius: 6px; font-size: 10.5px; font-weight: 700; white-space: nowrap; transition: transform .2s, background .2s, opacity .2s; }
    .btn.primary { border-color: var(--primary); background: var(--primary); color: #fff; }
    .btn.primary:hover:not(:disabled) { background: var(--primary-hover); transform: translateY(-1px); }
    .btn.primary:disabled { opacity: .4; cursor: not-allowed; }
    .btn.ghost { border-color: #dfe5ef; background: #fff; color: var(--ink-2); }
    .btn.ghost:hover { background: #f0f4fa; }
    .btn.ghost.danger:hover { border-color: #f1cfc2; background: #fff1ec; color: #bb6d48; }
    .btn.wide { width: 100%; margin-top: 8px; padding: 7px; }

    /* ── Recherche & onglets ── */
    .search { display: flex; align-items: center; gap: 7px; height: 32px; margin-bottom: 8px; padding: 0 10px; border: 1px solid #dfe5ee; border-radius: 7px; background: #fff; transition: border-color .15s, box-shadow .15s; }
    .search:focus-within { border-color: #93b6f1; box-shadow: 0 0 0 3px #93b6f133; }
    .search svg { width: 14px; height: 14px; flex: 0 0 14px; color: #8591a2; }
    .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: #3f506b; font: inherit; font-size: 11.5px; }
    .chips { display: flex; flex-wrap: wrap; gap: 2px; width: fit-content; max-width: 100%; margin-bottom: 8px; padding: 2px; border-radius: 8px; background: #f0f4fa; }
    .chip { display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border: 0; border-radius: 6px; background: transparent; color: #7b8aa0; font-size: 11px; font-weight: 600; transition: background .15s, color .15s, box-shadow .15s; }
    .chip em { min-width: 16px; padding: 1px 4px; border-radius: 999px; background: #e1e8f3; color: #7b8aa0; font-size: 9px; font-weight: 800; text-align: center; }
    .chip:hover { color: #2b548f; }
    .chip.is-active { background: #fff; color: #2b548f; font-weight: 700; box-shadow: 0 1px 3px #233a5b1f; }
    .chip.is-active em { background: var(--tint); color: #2b548f; }

    .check { display: grid; place-items: center; width: 18px; height: 18px; flex: 0 0 18px; padding: 3px; border: 1.5px solid #c9d3e0; border-radius: 5px; background: #fff; color: transparent; transition: background .15s, border-color .15s; }
    .check:hover { border-color: var(--primary); }
    .check.is-on { border-color: var(--online); background: var(--online); color: #fff; }

    /* ── Annonces ── */
    .composer { display: flex; align-items: flex-end; gap: 7px; margin-bottom: 10px; }
    .composer textarea { flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid #dfe5ee; border-radius: 7px; background: #f8fafd; color: var(--ink); font: inherit; font-size: 11.5px; line-height: 1.45; resize: vertical; }
    .composer textarea:focus { outline: 0; border-color: #93b6f1; background: #fff; }
    .bubbles { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .bubble { padding: 8px 11px 6px; border-left: 3px solid var(--accent); border-radius: 4px 7px 7px 4px; background: #f5f8fd; }
    .bubble p { color: #4b5c75; font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }
    .bubble time { display: block; margin-top: 3px; color: #a2adba; font-size: 9px; }

    /* ── Semaine (onglets) ── */
    .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin-bottom: 8px; padding: 3px; border-radius: 9px; background: #f0f4fa; }
    .day { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 5px 0 6px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-2); transition: background .15s, box-shadow .15s; }
    .day small { color: var(--muted); font-size: 8px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
    .day strong { font: 800 12.5px 'Manrope', sans-serif; }
    .day i { width: 4px; height: 4px; border-radius: 50%; background: transparent; }
    .day i.has { background: #a9bddc; }
    .day:hover { background: #e6edf8; }
    .day.is-today strong { color: var(--primary); }
    .day.is-active { background: #fff; color: #2b548f; box-shadow: 0 1px 3px #233a5b1f; }
    .day.is-active small { color: #2b548f; }
    .day.is-active i.has { background: var(--accent); }

    .presence { min-width: 62px; padding: 4px 9px; border: 1px solid #dfe5ef; border-radius: 999px; background: #fff; color: var(--muted); font-size: 9px; font-weight: 800; transition: background .15s; }
    .presence:hover { background: #f0f4fa; }
    .presence.is-present { border-color: #cdeedb; background: #e8f7ee; color: #27865c; }
    .presence.is-absent { border-color: #f6d9cd; background: #fff1ec; color: #bb6d48; }

    /* ── Focus ── */
    .focus { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; overflow: hidden; border-radius: var(--radius); background: linear-gradient(135deg, #152239 0%, #1f3354 100%); color: #fff; box-shadow: 0 8px 22px #15223924; }
    .focus::after { content: ''; position: absolute; right: -30px; top: -40px; width: 120px; height: 120px; border-radius: 50%; background: radial-gradient(circle, #4774c855, transparent 70%); }
    .focus-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
    .focus-chip { padding: 4px 7px; border-radius: 999px; background: #ffffff1a; color: #c9d8f2; font-size: 8px; font-weight: 800; letter-spacing: .08em; }
    .focus strong { position: relative; font: 700 15px/1.4 'Manrope', sans-serif; letter-spacing: -.02em; }
    .focus small { color: #90a7c6; font-size: 10px; }

    /* ── Accès rapide ── */
    .quick { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .quick-btn { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border: 1px solid #e3e9f2; border-radius: 8px; background: #fff; color: inherit; text-align: left; transition: background .2s, border-color .2s, transform .2s; }
    .quick-btn:hover { border-color: #cdd9ea; background: #f6f9fd; transform: translateY(-1px); }
    .quick-icon { display: grid; place-items: center; width: 26px; height: 26px; flex: 0 0 26px; border-radius: 7px; background: #eaf1fc; font-size: 13px; }
    .quick-text { display: flex; flex-direction: column; min-width: 0; }
    .quick-text strong { color: #37475e; font-size: 11px; font-weight: 700; }
    .quick-text small { color: #9aa7b5; font-size: 9px; }

    /* ── Toast ── */
    .toast { position: fixed; z-index: 50; right: 18px; bottom: 18px; max-width: 320px; padding: 10px 14px; border-radius: 8px; background: #1d304b; color: #fff; font-size: 11.5px; box-shadow: 0 12px 30px #14203844; animation: toast-in .2s ease-out; }
    @keyframes toast-in { from { opacity: 0; transform: translateY(10px); } }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }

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
      .panel { padding: 12px; }
      .plot, .chart-y { height: 150px; }
      .distribution-panel { display: block; }
      .donut-wrap { margin: 8px 0 12px; }
      .progress { width: 48px; flex-basis: 48px; }
      .quick { grid-template-columns: 1fr; }
      .row { flex-wrap: wrap; }
      .toast { right: 10px; left: 10px; bottom: 12px; max-width: none; }
    }
  `]
})
export class DashboardPageComponent {
  readonly auth = inject(AuthService);
  readonly user = this.auth.currentUser;
  readonly role = this.auth.role;
  private readonly sanitizer = inject(DomSanitizer);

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

  safe(html: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  initials(name: string): string {
    return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  }

  roleLabel(): string {
    const map: Record<string, string> = {
      student: '🎓 Espace Étudiant',
      teacher: '📚 Espace Enseignant',
      manager: '🏢 Espace Manager',
    };
    return map[this.role() ?? ''] ?? '';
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
    if (!total) return '#e8edf5';
    const a = (p.new / total) * 100;
    const b = a + (p.approved / total) * 100;
    return `conic-gradient(#4b74c7 0 ${a}%, #49b88a ${a}% ${b}%, #c5cfdf ${b}% 100%)`;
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
    const ICON = {
      book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      bars: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
      users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
      users2: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      cal: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      money: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
      pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    };
    type Tone = 'positive' | 'negative' | 'neutral';
    const BLUE = '#315a9e', SKY = '#4e7cbd', AMBER = '#c18b42', GREEN = '#319166';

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
        { title: 'Documents',  sub: 'Déposer un fichier', emoji: '📄' },
        { title: 'Messages',   sub: 'Mes conseillers',    emoji: '💬' },
        { title: 'Ressources', sub: 'Supports de cours',  emoji: '📚' },
        { title: 'Paiements',  sub: 'Mes échéances',      emoji: '💳' },
      ];
      case 'teacher': return [
        { title: 'Créer un cours', sub: 'Nouvelle session',  emoji: '➕' },
        { title: 'Notes',          sub: 'Saisir les notes',  emoji: '📝' },
        { title: 'Messages',       sub: 'Étudiants',         emoji: '💬' },
        { title: 'Ressources',     sub: 'Partager un fichier', emoji: '📎' },
      ];
      default: return [
        { title: 'Inscriptions', sub: 'Nouveaux dossiers', emoji: '📝' },
        { title: 'Paiements',    sub: 'Suivi financier',   emoji: '💳' },
        { title: 'Équipe',       sub: 'Enseignants',       emoji: '👥' },
        { title: 'Rapports',     sub: 'Exporter',          emoji: '📊' },
      ];
    }
  });
}