import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ArchiveService, ArchiveFolderDto } from '../../../core/services/archive.service';
import { ArchiveFileListComponent } from './archive-file-list.component';
import { ArchiveUploadZoneComponent } from './archive-upload-zone.component';
import { ARCHIVE_STYLES, formatSize, FileListState, errMsg } from '../../../core/services/archive.utils';
import { StorageInfo } from '../../../core/services/archive.kinds';
import { ArchiveStorageComponent } from './archive-storage.component';
import { ArchiveFolderTreeComponent } from './archive-folder-tree.component';

@Component({
  selector: 'app-archive',
  standalone: true,
  imports: [RouterLink, ArchiveFileListComponent, ArchiveUploadZoneComponent, ArchiveStorageComponent, ArchiveFolderTreeComponent],
  template: `
    <div class="archive-page">
      <header class="page-header">
        <div class="heading-copy">
          <h1>Mes archives</h1>
          <p>
            {{ folders().length }} dossier(s) ·
            @if (state.q) { {{ state.total() }} résultat(s) } @else { {{ state.total() }} fichier(s) non classé(s) }
          </p>
        </div>
      </header>

      <div class="top-row">
        <app-archive-upload-zone variant="card" [folderId]="null" [remaining]="remaining()" (uploaded)="refresh()" />
        <div class="side">
          <app-archive-storage [info]="storage()" />
          <a class="trash-link" routerLink="/archive/trash">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4M11.5 9v4"/></svg>
            Corbeille
            @if (storage()?.trashed) { <span class="trash-size">· {{ size(storage()!.trashed) }}</span> }
          </a>
        </div>
      </div>

      @if (error()) {
        <p class="error-banner" role="alert">
          <span>{{ error() }}</span>
          <button type="button" class="btn-ghost btn-sm" (click)="error.set(null)">Fermer</button>
        </p>
      }

      <div class="split">
        <aside class="tree-pane archive-section">
          <h2>Arborescence</h2>
          <p class="section-hint">Créez des dossiers avec « + », glissez un dossier sur un autre pour le déplacer, ou glissez-y des fichiers pour les classer.</p>
          @if (loadingFolders()) {
            <p class="loading-state">Chargement…</p>
          } @else {
            <div class="tree-box">
              <app-archive-folder-tree [folders]="folders()" [selectedId]="null"
                (selectFolder)="openFolder($event)" (changed)="refresh()" (failed)="error.set($event)" />
            </div>
          }
        </aside>

        <section class="archive-section files-pane">
          <h2>{{ state.q ? 'Résultats de la recherche' : 'Fichiers non classés' }}</h2>
          <p class="section-hint">{{ state.q ? 'La recherche porte sur tous vos dossiers.' : 'Retrouvez ici les fichiers qui ne sont pas encore dans un dossier.' }}</p>
          <app-archive-file-list [state]="state" [folders]="folders()" (changed)="refresh()" (failed)="error.set($event)" />
        </section>
      </div>
    </div>
  `,
  styles: [ARCHIVE_STYLES, `
    :host { display: block; min-height: 100%; }
    .archive-page { display: flex; flex-direction: column; gap: 12px; width: min(1200px, 100%); margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
    .archive-page > * { min-width: 0; margin-top: 0; margin-bottom: 0; }
    .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .heading-copy h1 { margin: 0; font-size: 1.3rem; line-height: 1.25; letter-spacing: -.025em; }
    .heading-copy p { margin: 2px 0 0; color: var(--a-muted); font-size: .74rem; }
    .archive-section { margin-bottom: 0; }
    .archive-section h2 { margin-bottom: 2px; }
    .section-hint { margin: 0 0 10px; }

    .top-row { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 12px; align-items: stretch; }
    .side { --storage-gap: 0; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .trash-link { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 12px; font-size: .8125rem; font-weight: 600; text-decoration: none; color: var(--a-muted); background: var(--a-surface); border: 1px solid var(--a-border); border-radius: var(--a-radius); transition: color .15s, border-color .15s, background .15s; }
    .trash-link:hover, .trash-link:focus-visible { color: var(--a-accent); border-color: var(--a-accent); background: var(--a-accent-soft); }
    .trash-link svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .trash-size { font-weight: 500; font-variant-numeric: tabular-nums; }

    .tree-box { background: var(--a-surface); border: 1px solid var(--a-border); border-radius: var(--a-radius); padding: 8px; max-height: min(70vh, 640px); overflow: auto; }

    .split { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 16px; align-items: start; }
    .tree-pane { position: sticky; top: 12px; min-width: 0; }
    .files-pane { min-width: 0; }

    @media (max-width: 900px) {
      .split { grid-template-columns: 1fr; }
      .tree-pane { position: static; }
    }
    @media (max-width: 760px) { .top-row { grid-template-columns: 1fr; } }
  `],
})
export class ArchiveComponent implements OnInit {
  private readonly api = inject(ArchiveService);
  private readonly router = inject(Router);

  readonly size = formatSize;

  folders = signal<ArchiveFolderDto[]>([]);
  loadingFolders = signal(false);
  error = signal<string | null>(null);

  storage = signal<StorageInfo | null>(null);
  remaining = computed(() => { const s = this.storage(); return s ? Math.max(0, s.quota - s.used) : null; });

  /** Sans recherche : fichiers non classés. Avec une recherche : tous les dossiers. */
  readonly state: FileListState = new FileListState(this.api, () => ({ unfiled: !this.state.q }));

  async ngOnInit() {
    void this.loadStorage();
    this.loadingFolders.set(true);
    try {
      this.folders.set(await this.api.getFolders());
      await this.state.load();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de charger les données.'));
    } finally {
      this.loadingFolders.set(false);
    }
  }

  /** Rechargement silencieux (arborescence + liste). */
  async refresh() {
    void this.loadStorage();
    try {
      const [folders] = await Promise.all([this.api.getFolders(), this.state.load({ silent: true })]);
      this.folders.set(folders);
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de rafraîchir les données.'));
    }
  }

  private async loadStorage() {
    try { this.storage.set(await this.api.getStorage()); } catch { /* non bloquant */ }
  }

  openFolder(id: string | null) {
    void this.router.navigate(id ? ['/archive', id] : ['/archive']);
  }
}