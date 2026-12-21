import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingsService, RecurrenceCycle } from '../../../core/services/meetings.service';
import {
  formatDay,
  formatDuration,
  formatMegabytes,
  Recording,
  RecordingsService,
} from '../../../core/services/recordings.service';
import { MeetingAttachmentsService } from '../../../core/services/meeting-attachments.service';
import { MeetingAttachmentsComponent } from '../shared/meeting-attachments.component';
import { downloadFile, initialsOf, MEETING_THEME, MeetIconComponent } from '../shared/meetings-shared';

const CYCLES: Record<RecurrenceCycle, string> = {
  daily: 'Quotidienne',
  weekly: 'Hebdomadaire',
  biweekly: 'Bi-hebdomadaire',
  monthly: 'Mensuelle',
};

/**
 * Route attendue : { path: 'recordings/:id', component: RecordingDetailComponent }
 */
@Component({
  selector: 'app-recording-detail',
  standalone: true,
  imports: [MeetIconComponent, MeetingAttachmentsComponent],
  template: `
    <main class="page-wrap">
      <button type="button" class="back" (click)="back()"><app-meet-icon name="back" /> Enregistrements</button>

      @if (recording(); as rec) {
        <header class="page-header">
          <div class="heading-copy">
            <span class="kicker">Replay</span>
            <h1>{{ rec.title }}</h1>
            <div class="meta">
              <span><span class="avatar" aria-hidden="true">{{ initials(rec.host) }}</span>{{ rec.host }}</span>
              <span><app-meet-icon name="calendar" />{{ day(rec.date) }}</span>
              <span><app-meet-icon name="clock" />{{ duration(rec.durationSec) }}</span>
              <span><app-meet-icon name="file" />{{ size(rec.sizeMb) }}</span>
              <span><app-meet-icon name="eye" />{{ rec.views }} vue(s)</span>
            </div>
          </div>
          <div class="header-btns"><button type="button" class="btn btn-primary" (click)="play(rec)"><app-meet-icon name="play" /> Lire</button><button type="button" class="btn btn-outline" (click)="download(rec)"><app-meet-icon name="download" /> Télécharger</button></div>
        </header>

        <div class="content">
          <section class="main-col">
            <div class="screen">
              @if (videoUrl(); as vUrl) {
                <video [src]="vUrl" controls playsinline autoplay></video>
              } @else {
                <div class="no-video">
                  <span class="play"><app-meet-icon name="play" /></span>
                  <p>La lecture sera disponible lorsque les enregistrements seront reliés à l’application.</p>
                </div>
              }
            </div>

            <section class="card">
              <h2>Réunion</h2>
              @if (meeting(); as m) {
                <div class="meeting-title">
                  <strong>{{ m.title }}</strong>
                  <span [class]="'badge ' + m.status"><i></i>{{ statusLabel(m.status) }}</span>
                  @if (m.isRecurring) {
                    <span class="badge">↻ {{ cycle(m.recurrenceCycle!) }}</span>
                  }
                </div>
                <p class="about">{{ m.description || 'Aucune description n’a été ajoutée à cette réunion.' }}</p>
                <dl>
                  <div><dt><app-meet-icon name="users" /> Animateur</dt><dd>{{ m.host }}</dd></div>
                  <div><dt><app-meet-icon name="calendar" /> Date</dt><dd>{{ m.date }} · {{ m.time }}</dd></div>
                  <div><dt><app-meet-icon name="clock" /> Durée prévue</dt><dd>{{ m.duration }}</dd></div>
                  <div><dt><app-meet-icon name="users" /> Participants</dt><dd>{{ m.participants }}</dd></div>
                </dl>
              } @else {
                <p class="about">La réunion d’origine n’a pas été retrouvée. Les informations de l’enregistrement restent disponibles ci-dessus.</p>
              }
            </section>
          </section>

          <aside class="side" aria-label="Pièces jointes">
            <app-meeting-attachments [meetingId]="attachmentsKey()" [canModerate]="role() === 'manager' || role() === 'teacher'" />
          </aside>
        </div>
      } @else {
        <div class="empty-state">
          <span class="empty-icon"><app-meet-icon name="search" /></span>
          <h3>Enregistrement introuvable</h3>
          <p>Il a peut-être été supprimé.</p>
          <button type="button" class="btn btn-soft" (click)="back()">Retour à la liste</button>
        </div>
      }
    </main>
    @if (toast()) {
      <div class="toast" role="status">{{ toast() }}</div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { min-height: 100%; background: var(--canvas); }
      .page-wrap { display: flex; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
      .back { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; padding: 4px 8px 4px 4px; border: 0; border-radius: 7px; background: none; color: var(--muted); font: inherit; font-size: .72rem; font-weight: 650; cursor: pointer; }
      .back:hover { background: var(--navy-soft); color: var(--navy); }
      .back app-meet-icon { width: 14px; height: 14px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .heading-copy { display: flex; min-width: 0; flex-direction: column; gap: 5px; }
      h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; line-height: 1.3; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; color: var(--muted); font-size: .68rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .avatar { display: grid; width: 18px; height: 18px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .48rem; font-weight: 800; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 340px; align-items: start; gap: 14px; }
      .main-col { display: flex; min-width: 0; flex-direction: column; gap: 12px; }
      .screen { display: grid; aspect-ratio: 16 / 9; place-items: center; overflow: hidden; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); box-shadow: 0 10px 24px rgb(11 20 38 / 18%); }
      .screen video { width: 100%; height: 100%; background: #000; }
      .no-video { display: grid; justify-items: center; gap: 10px; padding: 16px; color: rgb(255 255 255 / 75%); text-align: center; font-size: .72rem; }
      .no-video p { max-width: 320px; margin: 0; }
      .play { display: grid; width: 46px; height: 46px; place-items: center; border-radius: 50%; background: rgb(255 255 255 / 16%); }
      .play app-meet-icon { width: 20px; height: 20px; fill: currentColor; }
      .card { display: flex; flex-direction: column; gap: 8px; padding: 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .card h2 { margin: 0; font-size: .8rem; }
      .meeting-title { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
      .meeting-title strong { font-size: .88rem; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.live { background: #dcfce7; color: #15803d; }
      .badge.upcoming { background: #dbeafe; color: #1d4ed8; }
      .about { margin: 0; color: var(--ink-secondary); font-size: .72rem; line-height: 1.6; }
      dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 4px 18px; margin: 4px 0 0; }
      dl div { display: flex; justify-content: space-between; gap: 10px; padding-bottom: 5px; border-bottom: 1px solid var(--border-subtle); font-size: .68rem; }
      dt { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
      dt app-meet-icon { width: 12px; height: 12px; }
      dd { margin: 0; font-weight: 650; text-align: right; }
      .side { position: sticky; top: 12px; display: flex; max-height: calc(100vh - 24px); min-height: 280px; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .empty-state { display: grid; justify-items: center; gap: 7px; padding: 36px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { margin: 0; font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      @media (max-width: 960px) {
        .content { grid-template-columns: minmax(0, 1fr); }
        .side { position: static; max-height: 520px; }
      }
    `,
  ],
})
export class RecordingDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly recordings = inject(RecordingsService);
  private readonly meetings = inject(MeetingsService);
  private readonly attachmentsSvc = inject(MeetingAttachmentsService);
  private readonly auth = inject(AuthService);
  readonly role = this.auth.role;

  private readonly id = signal(this.route.snapshot.paramMap.get('id') ?? '');
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;
  readonly videoUrl = signal<string | null>(null);

  readonly recording = computed<Recording | null>(() =>
    this.recordings.recordings().find((r) => r.id === this.id()) ?? null
  );

  readonly meeting = computed(() => {
    const rec = this.recording();
    if (!rec) return null;
    const list = this.meetings.meetings();
    const title = rec.title.trim().toLocaleLowerCase();
    return (
      (rec.meetingId ? list.find((m) => m.id === rec.meetingId) : undefined) ??
      list.find((m) => m.title.trim().toLocaleLowerCase() === title) ??
      null
    );
  });

  /** Clé des pièces jointes : réunion liée en priorité, sinon meetingId de l'enregistrement */
  readonly attachmentsKey = computed(() =>
    this.meeting()?.id ?? this.recording()?.meetingId ?? ''
  );

  ngOnInit(): void {
    this.route.paramMap.subscribe(async (params) => {
      const id = params.get('id') ?? '';
      this.id.set(id);
      this.videoUrl.set(null);
      // Charger les enregistrements si nécessaire
      if (!this.recordings.recordings().length) await this.recordings.loadAll();
      // Lancer la vidéo automatiquement
      const rec = this.recording();
      if (rec) void this.play(rec);
      // Charger les pièces jointes liées à la réunion
      const key = this.attachmentsKey();
      if (key) void this.attachmentsSvc.loadForMeeting(key);
    });
  }

  async play(rec: Recording): Promise<void> {
    const url = await this.recordings.getUrl(rec.id);
    this.videoUrl.set(url);
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
  }

  back(): void {
    void this.router.navigateByUrl(this.router.url.split(/[?#]/)[0].replace(/\/+$/, '').replace(/\/[^/]+$/, '') || '/');
  }

  initials(name: string): string { return initialsOf(name); }
  day(iso: string): string { return formatDay(iso); }
  duration(seconds: number): string { return formatDuration(seconds); }
  size(mb: number): string { return formatMegabytes(mb); }
  cycle(cycle: RecurrenceCycle): string { return CYCLES[cycle]; }
  statusLabel(status: string): string {
    return status === 'live' ? 'En direct' : status === 'upcoming' ? 'À venir' : 'Terminée';
  }

  download(rec: Recording): void {
    this.recordings.getUrl(rec.id)
      .then(url => downloadFile(url, rec.title + '.mp4'))
      .catch(() => {
        clearTimeout(this.toastTimer);
        this.toast.set('Téléchargement indisponible.');
        this.toastTimer = setTimeout(() => this.toast.set(''), 2600);
      });
  }
}
