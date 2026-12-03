import { Component } from '@angular/core';

interface Recording {
  id: string;
  title: string;
  host: string;
  date: string;
  duration: string;
  size: string;
  views: number;
}

@Component({
  selector: 'app-recordings',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Enregistrements</h2>
          <p>Replay de vos sessions passées</p>
        </div>
      </header>

      <div class="recordings-grid">
        @for (r of recordings; track r.id) {
          <div class="rec-card">
            <div class="rec-thumb">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
              <span class="rec-duration">{{ r.duration }}</span>
            </div>
            <div class="rec-body">
              <strong>{{ r.title }}</strong>
              <span class="rec-host">{{ r.host }}</span>
              <div class="rec-meta">
                <span>📅 {{ r.date }}</span>
                <span>💾 {{ r.size }}</span>
                <span>👁 {{ r.views }} vues</span>
              </div>
              <div class="rec-actions">
                <button class="btn-play">▶ Regarder</button>
                <button class="btn-ghost">⬇ Télécharger</button>
              </div>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { --teal: #19403c; --coral: #be644d; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 24px; }
    .page-header {
      h2 { margin: 0 0 2px; font-size: 1.2rem; font-weight: 800; color: var(--teal); }
      p  { margin: 0; font-size: .8rem; color: #667781; }
    }
    .recordings-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
    .rec-card { background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); }
    .rec-thumb {
      position: relative; height: 140px;
      background: linear-gradient(135deg, var(--teal), #2d6a63);
      display: grid; place-items: center;
      svg { width: 48px; height: 48px; fill: rgb(255 255 255 / 30%); stroke: none; }
    }
    .rec-duration {
      position: absolute; bottom: 8px; right: 10px;
      background: rgb(0 0 0 / 60%); color: #fff;
      font-size: .68rem; font-weight: 700; padding: 2px 7px; border-radius: 4px;
    }
    .rec-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
    .rec-body strong { font-size: .88rem; font-weight: 700; color: #1a2e2b; }
    .rec-host { font-size: .72rem; color: #667781; }
    .rec-meta { display: flex; gap: 10px; flex-wrap: wrap; span { font-size: .7rem; color: #8696a0; } }
    .rec-actions { display: flex; gap: 8px; margin-top: 4px; }
    .btn-play {
      padding: 6px 12px; border: none; border-radius: 8px;
      background: var(--teal); color: #fff; font-size: .76rem; font-weight: 700; cursor: pointer;
    }
    .btn-ghost {
      padding: 6px 12px; border: 1px solid #d4d9e8; border-radius: 8px;
      background: transparent; color: #4a5878; font-size: .76rem; font-weight: 600; cursor: pointer;
    }
    @media (max-width: 680px) {
      .page-wrap { padding: 20px 16px; }
      .recordings-grid { grid-template-columns: 1fr; }
    }
  `]
})
export class RecordingsComponent {
  readonly recordings: Recording[] = [
    { id: 'R1', title: 'Allemand B1 — Leçon 7 : Les verbes modaux', host: 'Sonia Mansouri', date: '13 jan. 2025', duration: '1:28:04', size: '420 Mo', views: 14 },
    { id: 'R2', title: 'IELTS — Writing Task 2 Stratégies', host: 'Yassine Hamdi', date: '10 jan. 2025', duration: '1:55:30', size: '560 Mo', views: 22 },
    { id: 'R3', title: 'Visa Étudiant France — Documents requis', host: 'Nadia Chaabane', date: '8 jan. 2025', duration: '58:12', size: '280 Mo', views: 31 },
    { id: 'R4', title: 'Français A2 — Conjugaison passé composé', host: 'Sonia Mansouri', date: '6 jan. 2025', duration: '1:10:45', size: '340 Mo', views: 18 },
    { id: 'R5', title: 'Admission Master — Choix des universités', host: 'Yassine Hamdi', date: '3 jan. 2025', duration: '45:20', size: '210 Mo', views: 9 },
    { id: 'R6', title: 'Allemand B1 — Leçon 6 : La grammaire des cas', host: 'Sonia Mansouri', date: '30 déc. 2024', duration: '1:32:18', size: '450 Mo', views: 16 },
  ];
}
