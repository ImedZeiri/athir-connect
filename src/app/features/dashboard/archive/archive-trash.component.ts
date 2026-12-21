import { Component, signal, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArchiveService } from '../../../core/services/archive.service';
import { ArchiveFileListComponent } from './archive-file-list.component';
import { ArchiveConfirmComponent } from './archive-confirm.component';
import { ARCHIVE_STYLES, FileListState, errMsg } from '../../../core/services/archive.utils';

@Component({
  selector: 'app-archive-trash',
  standalone: true,
  imports: [RouterLink, ArchiveFileListComponent, ArchiveConfirmComponent],
  template: `
    <div class="archive-page">
      <nav class="breadcrumb" aria-label="Fil d'Ariane">
        <a routerLink="/archive">Archive</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Corbeille</span>
      </nav>

      <header class="page-header">
        <div class="heading">
          <span class="heading-ico" aria-hidden="true">
            <svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4M11.5 9v4" /></svg>
          </span>
          <div class="heading-copy">
            <h1>Corbeille</h1>
            <p>{{ state.total() }} fichier(s) en attente de suppression</p>
          </div>
        </div>
        <div class="header-tools">
          <a class="back-link" routerLink="/archive">← Retour aux archives</a>
          <button
            type="button"
            class="trash-empty"
            (click)="emptyTrash()"
            [disabled]="state.total() === 0 || busy()"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6" /></svg>
            {{ busy() ? 'Suppression…' : 'Vider la corbeille' }}
          </button>
        </div>
      </header>

      <div class="notice" role="note">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" /><path d="M10 9v4.5M10 6.5h.01" /></svg>
        <p>
          Les fichiers restent ici jusqu'à leur suppression définitive. Restaurez-les pour les retrouver dans leur dossier.
        </p>
      </div>

      @if (error()) {
        <p class="error-banner" role="alert">
          <span>{{ error() }}</span>
          <button type="button" class="btn-ghost btn-sm" (click)="error.set(null)">Fermer</button>
        </p>
      }

      <app-archive-file-list
        mode="trash"
        [state]="state"
        (changed)="refresh()"
        (failed)="error.set($event)"
      />
      @if (confirmDlg(); as c) {
        <app-archive-confirm
          [title]="c.title"
          [message]="c.message"
          [confirmLabel]="c.label"
          (confirmed)="runConfirm()"
          (cancelled)="confirmDlg.set(null)"
        />
      }
    </div>
  `,
  styles: [
    ARCHIVE_STYLES,
    `
      :host { display: block; min-height: 100%; }
      .archive-page {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: min(1200px, 100%);
        margin: 0 auto;
        padding: 16px clamp(12px, 2.5vw, 24px) 32px;
      }
      .archive-page > * { min-width: 0; margin-top: 0; margin-bottom: 0; }
      .page-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .heading { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .heading-ico {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 40px;
        height: 40px;
        border-radius: 12px;
        color: var(--a-danger);
        background: color-mix(in srgb, var(--a-danger) 10%, var(--a-surface));
        border: 1px solid color-mix(in srgb, var(--a-danger) 25%, var(--a-border));
      }
      .heading-ico svg, .trash-empty svg, .notice svg {
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .heading-copy h1 { margin: 0; font-size: 1.3rem; line-height: 1.25; letter-spacing: -0.025em; }
      .heading-copy p { margin: 2px 0 0; color: var(--a-muted); font-size: 0.74rem; font-variant-numeric: tabular-nums; }
      .header-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .back-link {
        display: inline-flex;
        align-items: center;
        height: 32px;
        padding: 0 12px;
        border: 1px solid var(--a-border);
        border-radius: 8px;
        background: var(--a-surface);
        color: var(--a-muted);
        font-size: 0.78rem;
        font-weight: 600;
        text-decoration: none;
        transition: color 0.15s, border-color 0.15s, background 0.15s;
      }
      .back-link:hover, .back-link:focus-visible {
        color: var(--a-accent);
        border-color: var(--a-accent);
        background: var(--a-accent-soft);
      }
      .trash-empty {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border: 1px solid color-mix(in srgb, var(--a-danger) 40%, var(--a-border));
        border-radius: 8px;
        background: var(--a-surface);
        color: var(--a-danger);
        font: inherit;
        font-size: 0.78rem;
        font-weight: 650;
        cursor: pointer;
        transition: background 0.15s, color 0.15s, border-color 0.15s;
      }
      .trash-empty:hover:not(:disabled) {
        background: var(--a-danger);
        border-color: var(--a-danger);
        color: #fff;
      }
      .trash-empty:focus-visible { outline: 2px solid var(--a-danger); outline-offset: 2px; }
      .trash-empty:disabled { opacity: 0.45; cursor: not-allowed; }
      .notice {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 14px;
        border: 1px solid var(--a-border);
        border-left: 3px solid var(--a-accent);
        border-radius: var(--a-radius);
        background: var(--a-surface);
        color: var(--a-muted);
      }
      .notice svg { flex: none; margin-top: 1px; color: var(--a-accent); }
      .notice p { margin: 0; font-size: 0.82rem; line-height: 1.45; max-width: 70ch; }
      @media (max-width: 560px) {
        .header-tools { width: 100%; }
        .header-tools > * { flex: 1; justify-content: center; }
      }
    `,
  ],
})
export class ArchiveTrashComponent implements OnInit {
  private readonly api = inject(ArchiveService);

  error = signal<string | null>(null);
  confirmDlg = signal<{ title: string; message: string; label: string; action: () => Promise<unknown> } | null>(null);
  async runConfirm() {
    const c = this.confirmDlg();
    this.confirmDlg.set(null);
    if (c) await c.action();
  }

  busy = signal(false);

  readonly state = new FileListState(this.api, () => ({ trashed: true }));

  async ngOnInit() {
    try {
      await this.state.load();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de charger la corbeille.'));
    }
  }

  /** Rechargement silencieux après une action (restauration / suppression d'un ou plusieurs fichiers). */
  async refresh() {
    this.error.set(null);
    try {
      await this.state.load({ silent: true });
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de rafraîchir la corbeille.'));
    }
  }

  emptyTrash() {
    if (this.busy()) return;
    this.confirmDlg.set({
      title: 'Vider la corbeille',
      message: 'Tous les fichiers de la corbeille seront supprimés définitivement. Cette action est irréversible.',
      label: 'Vider la corbeille',
      action: () => this.doEmptyTrash(),
    });
  }

  private async doEmptyTrash() {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.emptyTrash();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de vider la corbeille.'));
    } finally {
      // Recharge toujours : même en cas d'échec partiel, certains fichiers ont pu être supprimés.
      try {
        await this.state.load({ silent: true });
      } catch {
        /* l'erreur précédente reste affichée */
      }
      this.busy.set(false);
    }
  }
}