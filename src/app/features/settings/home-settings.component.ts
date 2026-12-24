import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnInit, ViewChild, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Observable, concatMap, from, last, map, of, switchMap, tap } from 'rxjs';
import { MEDIA_LIMITS, REVIEW_LIMIT, STAT_LIMIT, STAT_LABEL_KEYS } from '../../core/data/home-limits';
import { translate } from '../../core/data/home-translations';
import { AdminComment, AdminMedia, AdminStat, HomeContentService, PublicationStatus } from '../../core/services/home.service';
import { I18nService } from '../../core/services/i18n.service';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';

type Tab = 'media' | 'comments' | 'stats';

/** Modification en attente : affichée telle qu'elle apparaîtra, envoyée seulement après confirmation. */
interface Pending {
  /** Clés de traduction. */
  title: string;
  titleParams?: Record<string, string>;
  action: string;
  danger?: boolean;
  text?: string;
  /** Message affiché après réussite. */
  success?: string;
  files?: { src: string; video: boolean; name: string }[];
  media?: { section: string; src: string; video: boolean; title: string; caption: string; hidden: boolean };
  review?: AdminComment;
  stats?: { value: string; labelKey: string }[];
  request: () => Observable<unknown>;
  done?: () => void;
}

const SECTIONS = ['hero', 'gallery1', 'gallery2', 'video'];

interface Message {
  key: string;
  params?: Record<string, string | number>;
  error?: boolean;
}
const youtube = (id: string) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
/** Identifiant seul, ou lien watch / youtu.be / shorts / embed. */
const youtubeId = (input: string) =>
  input.match(/(?:^|youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})(?:$|[?&#/])/)?.[1] ?? '';

@Component({
  selector: 'app-home-settings',
  standalone: true,
  imports: [DatePipe, ImgFallbackDirective],
  template: `
    <section class="settings">
      <header class="head">
        <div class="heading">
          <h1>{{ t('homeAdmin.title') }}</h1>
          @if (status()?.dirty) { <p>{{ t('homeAdmin.draft.text') }}</p> }
          @else if (status()?.publishedAt) { <p>{{ t('homeAdmin.status.last', { date: (status()!.publishedAt | date: 'dd/MM/yyyy HH:mm') ?? '' }) }}</p> }
        </div>
        <div class="header-tools">
          @if (tab() !== 'stats') {
            <label class="search-box">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
              @if (tab() === 'media') {
                <input type="search" [placeholder]="t('homeAdmin.search.media')" [attr.aria-label]="t('homeAdmin.search.media')" [value]="mediaQuery()" (input)="mediaQuery.set($any($event.target).value)" />
              } @else {
                <input type="search" [placeholder]="t('homeAdmin.search.reviews')" [attr.aria-label]="t('homeAdmin.search.reviews')" [value]="reviewQuery()" (input)="reviewQuery.set($any($event.target).value)" />
              }
            </label>
          }
          <button type="button" (click)="openPreview()">{{ t('homeAdmin.preview.open') }}</button>
          <button type="button" class="primary" [attr.aria-expanded]="adding()" (click)="openInsert()">
            + {{ t(tab() === 'media' ? 'homeAdmin.media.add' : tab() === 'comments' ? 'homeAdmin.reviews.add' : 'homeAdmin.stats.add') }}
          </button>
        </div>
      </header>

      <dl class="kpis">
        <div><dt>{{ t('homeAdmin.kpi.media') }}</dt><dd>{{ visibleMedia() }} <small>{{ t('homeAdmin.kpi.of', { max: media().length }) }}</small></dd></div>
        <div><dt>{{ t('homeAdmin.kpi.reviews') }}</dt><dd>{{ approved() }} <small>{{ t('homeAdmin.kpi.of', { max: reviewLimit }) }}</small></dd></div>
        <div><dt>{{ t('homeAdmin.tabs.stats') }}</dt><dd>{{ stats().length }} <small>{{ t('homeAdmin.kpi.of', { max: statLimit }) }}</small></dd></div>
        <div><dt>{{ t('homeAdmin.kpi.publication') }}</dt><dd [class.warn]="status()?.dirty">{{ t(!status() ? 'homeAdmin.status.unknown' : status()!.dirty ? 'homeAdmin.kpi.toPublish' : 'homeAdmin.kpi.upToDate') }}</dd></div>
      </dl>

      <div class="tools-row">
        <nav class="tabs" [attr.aria-label]="t('homeAdmin.tabs.label')">
          @for (item of tabs(); track item.id) {
            <button type="button" [class.active]="tab() === item.id" [attr.aria-current]="tab() === item.id ? 'page' : null" (click)="selectTab(item.id)">
              {{ t(item.label) }} <span>{{ item.count }}</span>
            </button>
          }
        </nav>
        <div class="view-tools">
          @if (tab() === 'comments') {
            <select [attr.aria-label]="t('homeAdmin.tabs.reviews')" (change)="reviewFilter.set($any($event.target).value)">
              <option value="all" [selected]="reviewFilter() === 'all'">{{ t('homeAdmin.search.all') }}</option>
              <option value="approved" [selected]="reviewFilter() === 'approved'">{{ t('homeAdmin.reviews.approved') }}</option>
              <option value="pending" [selected]="reviewFilter() === 'pending'">{{ t('homeAdmin.reviews.pending') }}</option>
            </select>
          }
          <div class="view-switch" role="group" [attr.aria-label]="label('homeAdmin.view.label', 'Mode d’affichage')">
            <button type="button" [class.active]="viewMode() === 'grid'" [attr.aria-pressed]="viewMode() === 'grid'" (click)="viewMode.set('grid')" [title]="label('homeAdmin.view.grid', 'Grille')" [attr.aria-label]="label('homeAdmin.view.grid', 'Grille')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>
            </button>
            <button type="button" [class.active]="viewMode() === 'list'" [attr.aria-pressed]="viewMode() === 'list'" (click)="viewMode.set('list')" [title]="label('homeAdmin.view.list', 'Liste')" [attr.aria-label]="label('homeAdmin.view.list', 'Liste')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
            </button>
          </div>
        </div>
      </div>

      @if (message(); as m) {
        <p class="note" [class.error]="m.error" role="status">{{ t(m.key, m.params) }}
          <button type="button" (click)="message.set(null)" [attr.aria-label]="t('homeAdmin.message.close')">×</button></p>
      }

      <div class="layout">
        <div class="content">
      @switch (tab()) {
        @case ('media') {
          @if (newSection() === 'hero') { <p class="hint">{{ t('homeAdmin.media.heroHint') }}</p> }
          <div class="section-chips" role="group" [attr.aria-label]="t('homeAdmin.field.section')">
            @for (s of sections; track s) {
              <button type="button" class="chip" [class.on]="newSection() === s" [attr.aria-pressed]="newSection() === s" (dragover)="dragOver($event)" (drop)="dropOnSection(s, $event)" (click)="selectSection(s)">
                {{ sectionName(s) }} <span>{{ usage(s) }}</span>
              </button>
            }
            <small>{{ filteredMedia(newSection()).length }} / {{ inSection(newSection()).length }}</small>
          </div>
          @if (full(newSection())) { <p class="hint">{{ t('homeAdmin.media.full') }}</p> }
          <dialog #insertDialog class="insert" [attr.aria-label]="t('homeAdmin.media.add')" (cancel)="busy() && $event.preventDefault()" (close)="closeInsert()">
          <form class="panel insert-modal" #add (submit)="createMediaDirect($event)">
            <header class="insert-head"><div><strong>{{ t('homeAdmin.media.add') }}</strong><small>{{ sectionName(newSection()) }} · {{ t('homeAdmin.draft.title') }}</small></div><button type="button" class="close-modal" (click)="closeInsert()" [attr.aria-label]="t('homeAdmin.message.close')">×</button></header>
            <input type="hidden" name="section" [value]="newSection()" />
            <label>{{ t('homeAdmin.field.title') }} <input name="title" maxlength="150" /></label>
            <label>{{ t('homeAdmin.field.caption') }} <input name="caption" maxlength="200" /></label>
            @if (newSection() === 'video') {
              <label>{{ t('homeAdmin.field.videoFile') }}
                <span class="pick"><input class="sr" name="file" type="file" multiple [disabled]="full(newSection())" accept="video/mp4,video/webm" (change)="picked('media', $event)" />
                  <span class="btn">{{ t('homeAdmin.file.choose') }}</span><output>{{ fileNames()['media'] || t('homeAdmin.file.none') }}</output></span>
              </label>
              <label>{{ t('homeAdmin.field.youtube') }} <input name="youtubeId" placeholder="https://youtu.be/…" /></label>
            } @else {
              <label>{{ t('homeAdmin.field.imageFile') }}
                <span class="pick"><input class="sr" name="file" type="file" multiple [disabled]="full(newSection())" accept="image/jpeg,image/png,image/webp" (change)="picked('media', $event)" />
                  <span class="btn">{{ t('homeAdmin.file.choose') }}</span><output>{{ fileNames()['media'] || t('homeAdmin.file.none') }}</output></span>
              </label>
            }
            @if (slots(newSection()) !== null) { <p class="hint wide">{{ t('homeAdmin.media.slots', { count: slots(newSection())! }) }}</p> }
            <button class="primary" [disabled]="full(newSection()) || busy()">{{ t('homeAdmin.action.addDraft') }}</button>
            @if (message(); as m) { <p class="note wide" [class.error]="m.error" role="alert">{{ t(m.key, m.params) }}</p> }
          </form>
          </dialog>
          @for (s of [newSection()]; track s) {
            <div class="grid" [class.list]="viewMode() === 'list'">
              @if (!loaded().media) { @for (i of [1, 2, 3]; track i) { <div class="card ghost" aria-hidden="true"><i></i><i></i><i></i></div> } } @else {
@for (m of filteredMedia(s); track m.id) {
                <form class="card draggable-card" [attr.data-id]="m.id" [class.off]="!m.active" [attr.draggable]="!busy()" (dragstart)="dragStart(m, $event)" (dragover)="dragOver($event)" (drop)="dropOnMedia(m, $event)" (dragend)="dragEnd()" (input)="markChanged($event)" (submit)="previewEdit(m, $event)">
                  @if (m.url && m.mimeType?.startsWith('video/')) {
                    <video [src]="m.url" preload="metadata" muted></video>
                  } @else {
                    <img appImgFallback [src]="thumb(m)" alt="" />
                  }
                  @if (!m.active) { <span class="badge">{{ t('homeAdmin.media.hidden') }}</span> }
                  <label>{{ t('homeAdmin.field.title') }} <input name="title" [value]="m.title" maxlength="150" /></label>
                  <label>{{ t('homeAdmin.field.caption') }} <input name="caption" [value]="m.caption" maxlength="200" /></label>
                  @if (!isVideo(m)) {
                    <label>{{ t('homeAdmin.field.section') }}
                      <select name="section" (change)="chooseSection(m.id, $any($event.target).value)">
                        @for (target of imageSections; track target) {
                          <option [value]="target" [selected]="target === targetOf(m)" [disabled]="m.active && target !== m.section && full(target)">
                            {{ sectionName(target) }} ({{ usage(target) }})
                          </option>
                        }
                      </select>
                    </label>
                  }
                  <label>{{ t('homeAdmin.field.order') }}
                    <select name="position">
                      @for (o of mediaOrders(m); track o.value) {
                        <option [value]="o.value" [disabled]="o.taken" [selected]="o.selected">{{ o.value }}{{ o.taken ? ' (' + t('homeAdmin.order.taken') + ')' : '' }}</option>
                      }
                    </select>
                  </label>
                  <footer>
                    <button type="button" [disabled]="isFirstMedia(m) || busy()" (click)="moveMedia(m.id, -1)" [attr.aria-label]="t('homeAdmin.action.up')">↑</button>
                    <button type="button" [disabled]="isLastMedia(m) || busy()" (click)="moveMedia(m.id, 1)" [attr.aria-label]="t('homeAdmin.action.down')">↓</button>
                    <button class="save">{{ t('homeAdmin.action.save') }}</button>
                    <button type="button" (click)="previewToggle(m)">{{ t(m.active ? 'homeAdmin.action.hide' : 'homeAdmin.action.show') }}</button>
                    <button type="button" class="danger" (click)="previewDelete(m)">{{ t('homeAdmin.action.delete') }}</button>
                  </footer>
                </form>
              } @empty { <p class="hint">{{ t('homeAdmin.media.empty') }}</p> }
            }
            </div>
          }
        }
        @case ('comments') {
          <dialog #insertDialog class="insert" [attr.aria-label]="t('homeAdmin.reviews.add')" (cancel)="busy() && $event.preventDefault()" (close)="closeInsert()">
          <form class="panel insert-modal" #addReview (submit)="createReviewDirect($event)">
            <header class="insert-head"><div><strong>{{ t('homeAdmin.reviews.add') }}</strong><small>{{ t('homeAdmin.draft.title') }}</small></div><button type="button" class="close-modal" (click)="closeInsert()" [attr.aria-label]="t('homeAdmin.message.close')">×</button></header>
            <label>{{ t('homeAdmin.field.name') }} <input name="name" required (invalid)="invalid($event)" (input)="valid($event)" maxlength="60" /></label>
            <label>{{ t('homeAdmin.field.service') }} <input name="service" required (invalid)="invalid($event)" (input)="valid($event)" maxlength="60" /></label>
            <label>{{ t('homeAdmin.field.country') }} <input name="country" maxlength="60" /></label>
            <label>{{ t('homeAdmin.field.flag') }} <input name="flag" maxlength="8" placeholder="🇹🇳" /></label>
            <label>{{ t('homeAdmin.field.rating') }} <select name="rating">@for (n of [5, 4, 3, 2, 1]; track n) { <option [value]="n">{{ n }} ★</option> }</select></label>
            <label>{{ t('homeAdmin.field.photo') }} 
              <span class="pick"><input class="sr" name="photo" type="file" accept="image/jpeg,image/png,image/webp" (change)="picked('photo', $event)" />
                <span class="btn">{{ t('homeAdmin.file.choose') }}</span><output>{{ fileNames()['photo'] || t('homeAdmin.file.none') }}</output></span></label>
            <label class="wide">{{ t('homeAdmin.field.review') }} <textarea name="text" required (invalid)="invalid($event)" (input)="valid($event)" maxlength="600" rows="3"></textarea></label>
            <button class="primary" [disabled]="approved() >= reviewLimit || busy()">{{ t('homeAdmin.action.addDraft') }}</button>
            @if (approved() >= reviewLimit) { <p class="wide">{{ t('homeAdmin.reviews.full', { max: reviewLimit }) }}</p> }
            @if (message(); as m) { <p class="note wide" [class.error]="m.error" role="alert">{{ t(m.key, m.params) }}</p> }
          </form>
          </dialog>
          <p class="results">{{ filteredComments().length }} / {{ comments().length }}</p>
          <div class="grid reviews" [class.list]="viewMode() === 'list'">
            @if (!loaded().comments) { @for (i of [1, 2, 3]; track i) { <div class="card ghost" aria-hidden="true"><i></i><i></i><i></i></div> } } @else {
@for (c of filteredComments(); track c.id) {
              <article class="card review-card" [class.waiting]="!c.approved">
                <div class="who">
                  <img appImgFallback class="avatar" [src]="c.avatar || 'assets/img/default.svg'" alt="" />
                  <div class="identity"><strong>{{ c.name }}</strong><small>{{ c.service }}</small></div>
                </div>
                <div class="meta">
                  <span class="badge" [class.live]="c.approved">{{ t(c.approved ? 'homeAdmin.reviews.approved' : 'homeAdmin.reviews.pending') }}</span>
                  <span class="stars">{{ c.rating }} ★</span>
                </div>
                <p>{{ c.text }}</p>
                <footer>
                  <label class="pick"><input class="sr" type="file" accept="image/jpeg,image/png,image/webp" (change)="previewAvatar(c, $event)" />
                    <span class="btn">{{ t('homeAdmin.reviews.changePhoto') }}</span></label>
                  <button type="button" class="primary" (click)="previewModerate(c)">{{ t(c.approved ? 'homeAdmin.action.remove' : 'homeAdmin.action.approve') }}</button>
                  <button type="button" class="danger" (click)="previewDeleteComment(c)">{{ t('homeAdmin.action.delete') }}</button>
                </footer>
              </article>
            } @empty { <p class="empty">{{ t('homeAdmin.reviews.empty') }}</p> }
            }
          </div>
        }
        @case ('stats') {
          <div class="grid" [class.list]="viewMode() === 'list'">
            @if (!loaded().stats) { @for (i of [1, 2, 3]; track i) { <div class="card ghost" aria-hidden="true"><i></i><i></i><i></i></div> } } @else {
@for (s of stats(); track s.id; let first = $first, last = $last) {
              <form class="card draggable-card" [attr.draggable]="!busy()" (dragstart)="dragStartStat(s, $event)" (dragover)="dragOver($event)" (drop)="dropOnStat(s, $event)" (dragend)="dragEnd()" (input)="markChanged($event)" (submit)="previewStat($event, s.id)">
                <label>{{ t('homeAdmin.field.value') }} <input name="value" [value]="s.value" required (invalid)="invalid($event)" (input)="valid($event)" maxlength="12" /></label>
                <label>{{ t('homeAdmin.field.label') }}
                  <select name="labelKey" required (invalid)="invalid($event)" (input)="valid($event)">
                    @for (o of labelOptions(s.labelKey); track o.key) {
                      <option [value]="o.key" [selected]="o.key === s.labelKey" [disabled]="o.used">{{ o.text }}{{ o.used ? ' (' + t('homeAdmin.label.used') + ')' : '' }}</option>
                    }
                  </select>
                </label>
                <label>{{ t('homeAdmin.field.order') }}
                  <select name="position">
                    @for (o of statOrders(s); track o.value) {
                      <option [value]="o.value" [disabled]="o.taken" [selected]="o.selected">{{ o.value }}{{ o.taken ? ' (' + t('homeAdmin.order.taken') + ')' : '' }}</option>
                    }
                  </select>
                </label>
                <footer>
                  <button type="button" [disabled]="first || busy()" (click)="moveStat(s.id, -1)" [attr.aria-label]="t('homeAdmin.action.up')">↑</button>
                  <button type="button" [disabled]="last || busy()" (click)="moveStat(s.id, 1)" [attr.aria-label]="t('homeAdmin.action.down')">↓</button>
                  <button class="save">{{ t('homeAdmin.action.save') }}</button>
                  <button type="button" class="danger" (click)="previewDeleteStat(s)">{{ t('homeAdmin.action.delete') }}</button>
                </footer>
              </form>
            }
            }
          </div>
          <dialog #insertDialog class="insert" [attr.aria-label]="t('homeAdmin.stats.add')" (cancel)="busy() && $event.preventDefault()" (close)="closeInsert()">
          <form class="panel insert-modal" #addStat (submit)="createStatDirect($event)">
            <header class="insert-head"><div><strong>{{ t('homeAdmin.stats.add') }}</strong><small>{{ t('homeAdmin.draft.title') }}</small></div><button type="button" class="close-modal" (click)="closeInsert()" [attr.aria-label]="t('homeAdmin.message.close')">×</button></header>
            <label>{{ t('homeAdmin.field.value') }} <input name="value" placeholder="500+" required maxlength="12" /></label>
            <label>{{ t('homeAdmin.field.label') }}
              <select name="labelKey" required><option value="">{{ t('homeAdmin.field.chooseLabel') }}</option>@for (o of labelOptions(); track o.key) { <option [value]="o.key" [disabled]="o.used">{{ o.text }}</option> }</select>
            </label>
            <label>{{ t('homeAdmin.field.order') }} <select name="position">@for (o of statOrders(); track o.value) { <option [value]="o.value" [disabled]="o.taken" [selected]="o.selected">{{ o.value }}</option> }</select></label>
            <footer class="wide"><button class="primary" [disabled]="busy() || stats().length >= statLimit">{{ t('homeAdmin.action.addDraft') }}</button></footer>
            @if (message(); as m) { <p class="note wide" [class.error]="m.error" role="alert">{{ t(m.key, m.params) }}</p> }
          </form>
          </dialog>
        }
      }
        </div>
        <aside class="rail">
          <div class="spotlight">
            <span class="spot-tag" [class.live]="status() && !status()!.dirty">{{ t('homeAdmin.kpi.publication') }}</span>
            <h2 role="status">{{ t(!status() ? 'homeAdmin.status.unknown' : status()!.dirty ? 'homeAdmin.status.dirty' : 'homeAdmin.status.clean') }}</h2>
            @if (status()?.publishedAt) { <p>{{ t('homeAdmin.status.last', { date: (status()!.publishedAt | date: 'dd/MM/yyyy HH:mm') ?? '' }) }}</p> }
            @if (status()?.dirty) {
              <button type="button" [disabled]="busy()" (click)="confirmPublish()">{{ t('homeAdmin.draft.publish') }}</button>
            }
          </div>
          @if (pendingReviews().length) {
            <div class="pending-panel">
              <h2>{{ t('homeAdmin.reviews.pending') }}</h2>
              @for (c of pendingReviews(); track c.id) {
                <button type="button" class="mini-link" (click)="previewModerate(c)">
                  <i></i><span><strong>{{ c.name }}</strong><small>{{ c.service }}</small></span>
                </button>
              }
            </div>
          }
        </aside>
      </div>
    </section>

    <dialog #previewDialog class="site-preview" [style.width]="width() === '100%' ? '96vw' : 'calc(' + width() + ' + 30px)'" [attr.aria-label]="t('homeAdmin.preview.dialog')" (close)="previewOpen.set(false)">
      @if (previewOpen()) {
        <header class="toolbar">
          <strong>{{ t('homeAdmin.preview.draft') }}</strong>
          <span class="devices">
            @for (d of devices; track d.label) {
              <button type="button" [class.primary]="width() === d.width" (click)="width.set(d.width)">{{ t(d.label) }}</button>
            }
          </span>
          <button type="button" (click)="previewDialog.close()">{{ t('homeAdmin.preview.back') }}</button>
          <button type="button" class="primary" [disabled]="busy() || !frameReady() || !status()?.dirty" (click)="publish()">
            {{ t(busy() ? 'homeAdmin.preview.publishing' : 'homeAdmin.preview.publish') }}
          </button>
        </header>
        @if (message()?.error) { <p class="note error" role="alert">{{ t(message()!.key, message()!.params) }}</p> }
        <div class="screen">
          @if (!frameReady()) {
            <div class="gen" role="status">
              <svg class="gen-page" viewBox="0 0 400 280" aria-hidden="true">
                <rect class="frame" x="1" y="1" width="398" height="278" rx="14" />
                <path class="line" d="M1 34h398" />
                <circle class="ink" cx="18" cy="17" r="3.5" /><circle class="ink" cx="30" cy="17" r="3.5" /><circle class="ink" cx="42" cy="17" r="3.5" />
                <rect class="address" x="120" y="9" width="160" height="16" rx="8" />
                <rect class="track" x="1" y="34" width="398" height="2" />
                <rect class="progress" x="1" y="34" width="110" height="2" />

                <rect class="sk s1" x="24" y="62" width="150" height="14" rx="4" />
                <rect class="sk s1" x="24" y="84" width="120" height="14" rx="4" />
                <rect class="sk s2" x="24" y="110" width="160" height="6" rx="3" />
                <rect class="sk s2" x="24" y="122" width="132" height="6" rx="3" />
                <rect class="cta s3" x="24" y="140" width="72" height="20" rx="6" />
                <rect class="sk s2" x="220" y="56" width="156" height="108" rx="10" />
                <circle class="art" cx="345" cy="82" r="10" />
                <path class="art" d="M232 150l40-46 28 30 18-18 46 34z" />

                <g class="s3"><rect class="card" x="24" y="186" width="108" height="70" rx="8" /><circle class="sk" cx="44" cy="206" r="9" /><path class="rows" d="M35 228h82M35 241h56" /></g>
                <g class="s4"><rect class="card" x="146" y="186" width="108" height="70" rx="8" /><circle class="sk" cx="166" cy="206" r="9" /><path class="rows" d="M157 228h82M157 241h56" /></g>
                <g class="s5"><rect class="card" x="268" y="186" width="108" height="70" rx="8" /><circle class="sk" cx="288" cy="206" r="9" /><path class="rows" d="M279 228h82M279 241h56" /></g>
              </svg>
              <span>{{ t('homeAdmin.preview.frame') }}</span>
            </div>
          }
          <iframe src="/?apercu=1" [title]="t('homeAdmin.preview.frame')" [style.width]="width()" [style.visibility]="frameReady() ? 'visible' : 'hidden'" (load)="onFrameLoad($event)"></iframe>
        </div>
      }
    </dialog>

    <dialog #dialog aria-labelledby="preview-title" (cancel)="busy() && $event.preventDefault()" (close)="closed()">
      @if (pending(); as p) {
        <h2 id="preview-title">{{ t(p.title, p.titleParams) }}</h2>
        @if (p.text) { <p>{{ t(p.text) }}</p> }
        @if (p.media; as m) {
          <figure [class]="'stage ' + m.section" [class.off]="m.hidden">
            @if (m.video) { <video [src]="m.src" controls muted></video> }
            @else { <img appImgFallback [src]="m.src" alt="" /> }
            <figcaption><strong>{{ m.title }}</strong><span>{{ m.caption }}</span></figcaption>
          </figure>
          <p>{{ sectionName(m.section) }}{{ m.hidden ? ' · ' + t('homeAdmin.media.notVisible') : '' }}</p>
        }
        @if (p.files; as list) {
          <div class="thumbs">
            @for (f of list; track f.src) {
              <figure>
                @if (f.video) { <video [src]="f.src" muted preload="metadata"></video> } @else { <img [src]="f.src" alt="" /> }
                <figcaption class="name">{{ f.name }}</figcaption>
              </figure>
            }
          </div>
          <p>{{ sectionName(newSection()) }} ({{ list.length }})</p>
        }
        @if (p.review; as r) {
          <blockquote class="stage review">
            <div class="who">
              <img appImgFallback class="avatar" [src]="r.avatar || 'assets/img/default.svg'" alt="" />
              <strong>{{ r.name }}</strong><span>{{ '★'.repeat(r.rating) }}</span>
            </div>
            <p>{{ r.text }}</p><small>{{ r.service }}</small>
          </blockquote>
        }
        @if (p.stats; as list) {
          <div class="stage band">
            @for (s of list; track $index) { <div><b>{{ s.value }}</b><span>{{ t(s.labelKey) }}</span></div> }
          </div>
        }
        @if (message()?.error) { <p class="note error" role="alert">{{ t(message()!.key, message()!.params) }}</p> }
        @if (busy()) {
          <div class="loader" role="status">
            <span class="spin" aria-hidden="true"></span>
            @if (progress(); as pr) {
              <span>{{ t('homeAdmin.upload.progress', { done: pr.done, total: pr.total }) }}</span>
              <progress [value]="pr.done" [max]="pr.total"></progress>
            } @else { <span>{{ t('homeAdmin.action.sending') }}</span> }
          </div>
        }
        <footer>
          <button type="button" [disabled]="busy()" (click)="dialog.close()">{{ t('homeAdmin.action.cancel') }}</button>
          <button type="button" [class]="p.danger ? 'danger' : 'primary'" [disabled]="busy()" (click)="confirm(p)">
            {{ t(busy() ? 'homeAdmin.action.sending' : p.action) }}
          </button>
        </footer>
      }
    </dialog>
  `,
  styles: [`
    :host {
      --canvas: #f6f7fb; --surface: #fff; --navy: #111e36; --navy-hover: #1b2d4f; --navy-deep: #0b1426;
      --navy-soft: #f1f3f8; --navy-tint: #e8ebf3; --border: #e2e6ef; --border-subtle: #edf0f5;
      --ink: #111e36; --ink-secondary: #3b4a66; --muted: #6b7690; --online: #22c55e; --danger: #b91c1c;
      display: block; min-height: 100%; background: var(--canvas); color: var(--ink);
    }
    .settings { display: flex; box-sizing: border-box; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; font-size: .75rem; }
    h1, h2, p, figure, blockquote, dl, dd { margin: 0; }
    svg { width: 14px; height: 14px; flex: 0 0 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    button, .btn, input, select, textarea { box-sizing: border-box; min-height: 30px; padding: 4px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; font-size: .72rem; }
    input, select, textarea { width: 100%; min-width: 0; }
    button, .btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-weight: 650; white-space: nowrap; cursor: pointer; }
    button:not(:disabled):hover, .pick:hover .btn { border-color: var(--navy); }
    button.primary { border-color: var(--navy); background: var(--navy); color: #fff; }
    button.primary:not(:disabled):hover { background: var(--navy-hover); }
    button.danger { color: var(--danger); }
    button.danger:not(:disabled):hover { border-color: #fca5a5; background: #fee2e2; }
    button:disabled { opacity: .45; cursor: not-allowed; }
    input:focus, select:focus, textarea:focus { outline: 0; border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    button:focus-visible, .pick:focus-within { outline: 2px solid var(--navy); outline-offset: 2px; }
    label { display: grid; gap: 4px; color: var(--ink-secondary); font-size: .7rem; font-weight: 650; }

    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    h1 { font-size: 1.3rem; letter-spacing: -.025em; }
    .heading p { margin-top: 2px; color: var(--muted); font-size: .74rem; }
    .header-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .header-tools button { min-height: 32px; }
    .search-box { display: flex; width: 260px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
    .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .search-box input { padding: 0; border: 0; box-shadow: none; background: transparent; }

    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--border); }
    .kpis > div { padding: 10px 12px; background: var(--surface); }
    .kpis dt { color: var(--muted); font-size: .66rem; }
    .kpis dd { margin-top: 3px; font-size: 1.1rem; font-weight: 800; }
    .kpis small { color: var(--muted); font-size: .62rem; font-weight: 500; }
    .kpis dd.warn { color: #b45309; }

    .tools-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border); }
    .tabs { display: flex; max-width: 100%; gap: 2px; overflow-x: auto; }
    .tabs button { padding: 8px 10px 9px; border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: none; color: var(--muted); }
    .tabs button.active { border-bottom-color: var(--navy); color: var(--navy); }
    .tabs span, .section-chips span { min-width: 18px; padding: 0 5px; border-radius: 99px; background: var(--navy-tint); color: var(--ink-secondary); font-size: .6rem; line-height: 16px; }
    .tabs button.active span { background: var(--navy); color: #fff; }
    .view-tools { display: flex; align-items: center; gap: 6px; padding-bottom: 6px; }
    .view-tools select { width: auto; }
    .view-switch { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
    .view-switch button { width: 28px; min-height: 26px; padding: 0; border: 0; background: transparent; color: var(--muted); }
    .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }

    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
    .content { display: flex; min-width: 0; flex-direction: column; gap: 10px; container-type: inline-size; }
    .section-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .section-chips .chip { min-height: 28px; border-radius: 99px; }
    .section-chips .chip.on { border-color: var(--navy); background: var(--navy); color: #fff; }
    .section-chips .chip.on span { background: rgb(255 255 255 / 18%); color: #fff; }
    .section-chips small, .results, .hint { color: var(--muted); font-size: .68rem; line-height: 1.5; }
    .section-chips small { margin-left: auto; }

    .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
    .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
    .spotlight h2 { font-size: 1.05rem; line-height: 1.35; }
    .spotlight p { color: rgb(255 255 255 / 70%); font-size: .66rem; }
    .spotlight button { align-self: stretch; margin-top: 4px; border-color: #fff; }
    .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
    .spot-tag.live { background: var(--online); color: #062814; }
    .pending-panel { display: flex; flex-direction: column; gap: 3px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
    .pending-panel h2 { font-size: .74rem; }
    .mini-link { justify-content: flex-start; gap: 8px; padding: 5px 6px; border-color: transparent; text-align: left; }
    .mini-link:hover { background: var(--navy-soft); }
    .mini-link i { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: #f59e0b; }
    .mini-link span { display: grid; min-width: 0; }
    .mini-link strong, .mini-link small { overflow: hidden; text-overflow: ellipsis; }
    .mini-link small { color: var(--muted); font-size: .6rem; font-weight: 500; }

    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 235px), 1fr)); align-items: start; gap: 10px; }
    .card { display: grid; min-width: 0; align-content: start; gap: 8px; padding: 10px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); transition: box-shadow .14s ease, border-color .14s ease; }
    .card:hover { box-shadow: 0 6px 16px rgb(17 30 54 / 9%); }
    .card > img, .card > video { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 8px; background: var(--navy-soft); }
    .card.off { background: var(--navy-soft); }
    .card.off > img, .card.off > video { opacity: .4; }
    .card.changed { border-color: #f59e0b; box-shadow: 0 0 0 3px rgb(245 158 11 / 18%); }
    .card.changed button.save { border-color: var(--navy); background: var(--navy); color: #fff; }
    .ghost i { display: block; height: 12px; border-radius: 6px; background: var(--navy-tint); animation: ghost 1.2s ease-in-out infinite alternate; }
    .ghost i:first-child { height: 110px; }
    .ghost i:last-child { width: 60%; }
    @keyframes ghost { to { opacity: .4; } }
    .draggable-card { cursor: grab; }
    .draggable-card:active { cursor: grabbing; }
    .draggable-card.dragging { opacity: .45; outline: 2px dashed var(--navy); outline-offset: 2px; }
    footer { display: flex; flex-wrap: wrap; gap: 5px; }
    .card footer { padding-top: 8px; border-top: 1px solid var(--border-subtle); }
    .card footer .danger { margin-left: auto; }
    .review-card { grid-template-rows: auto auto 1fr auto; align-self: stretch; }
    .review-card p { color: var(--ink-secondary); line-height: 1.55; overflow-wrap: anywhere; }
    .who { display: flex; min-width: 0; align-items: center; gap: 10px; }
    .identity { display: grid; min-width: 0; }
    .identity strong { overflow: hidden; font-size: .82rem; text-overflow: ellipsis; white-space: nowrap; }
    .identity small { color: var(--muted); font-size: .64rem; }
    .avatar { width: 38px; height: 38px; flex: 0 0 38px; border-radius: 50%; object-fit: cover; }
    .meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .stars { color: #b45309; font-weight: 750; }
    .badge { justify-self: start; padding: 1px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: .6rem; font-weight: 750; }
    .badge.live { background: #dcfce7; color: #15803d; }
    .card > .badge { background: var(--navy-tint); color: var(--ink-secondary); }

    .grid.list { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .grid.list > .card { grid-template-columns: minmax(130px, .5fr) repeat(2, minmax(0, 1fr)); align-items: center; column-gap: 12px; }
    .grid.list > .card > img, .grid.list > .card > video { grid-row: span 3; }
    .grid.list > .card > footer { grid-column: 1 / -1; justify-content: flex-end; }
    .grid.list > .review-card { grid-template-columns: minmax(0, .8fr) 120px minmax(0, 1.6fr); grid-template-rows: auto auto; }
    .grid.list .meta { flex-direction: column; align-items: flex-start; }
    .grid > .empty { grid-column: 1 / -1; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); color: var(--muted); text-align: center; }
    @container (max-width: 620px) {
      .grid.list > .card, .grid.list > .review-card { grid-template-columns: minmax(0, 1fr); }
      .grid.list > .card > img, .grid.list > .card > video { grid-row: auto; }
      .grid.list .meta { flex-direction: row; }
    }

    .panel { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); align-items: end; gap: 10px; padding: 14px; }
    dialog.insert { width: min(620px, calc(100vw - 24px)); padding: 0; }
    dialog.insert[open] { display: block; }
    .insert-head { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: -14px -14px 2px; padding: 14px 16px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
    .insert-head div { display: grid; gap: 2px; }
    .insert-head strong { font-size: .95rem; }
    .insert-head small { color: rgb(255 255 255 / 70%); font-size: .66rem; }
    .close-modal { width: 30px; padding: 0; border: 0; background: rgb(255 255 255 / 14%); color: #fff; font-size: 1.1rem; }
    .panel .wide { grid-column: 1 / -1; }
    .panel > button.primary { grid-column: 1 / -1; justify-self: end; }
    .sr { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .pick { position: relative; display: flex; min-width: 0; align-items: center; gap: 8px; border-radius: 8px; cursor: pointer; }
    .panel .pick { padding: 4px 6px; border: 1px dashed var(--border); background: var(--canvas); }
    .pick output { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }

    .note { position: fixed; z-index: 1500; inset-inline: 16px; bottom: 16px; display: flex; width: fit-content; max-width: calc(100% - 32px); align-items: center; gap: 10px; margin-inline: auto; padding: 8px 8px 8px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); box-shadow: 0 14px 36px rgb(11 20 38 / 18%); }
    .note.error { border-color: #fca5a5; background: #fee2e2; color: var(--danger); }

    dialog { position: fixed; inset: 0; box-sizing: border-box; width: min(520px, 94vw); height: fit-content; max-height: 94vh; margin: auto; overflow: auto; padding: 16px; border: 0; border-radius: 16px; background: var(--surface); color: var(--ink); font-size: .75rem; box-shadow: 0 30px 70px rgb(11 20 38 / 35%); }
    dialog[open] { display: grid; gap: 10px; }
    dialog::backdrop { background: rgb(11 20 38 / 45%); backdrop-filter: blur(2px); }
    dialog h2 { font-size: .95rem; }
    dialog footer { justify-content: flex-end; }
    dialog .note { position: static; width: auto; box-shadow: none; }
    .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; max-height: 45vh; overflow: auto; }
    .thumbs img, .thumbs video { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 6px; }
    .thumbs figcaption { position: static; display: block; overflow: hidden; padding: 2px 0 0; background: none; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
    .loader { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--muted); }
    .loader progress { flex: 1; min-width: 120px; height: 6px; accent-color: var(--navy); }
    .spin { width: 16px; height: 16px; border: 2px solid var(--border); border-top-color: var(--navy); border-radius: 50%; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    dialog.site-preview { width: 96vw; max-width: 96vw; height: 94vh; max-height: none; padding: 12px; transition: width .2s ease; }
    dialog.site-preview[open] { display: flex; flex-direction: column; }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .devices { display: flex; gap: 4px; margin-inline: auto; }
    .screen { position: relative; flex: 1; min-height: 0; overflow-x: auto; }
    .gen { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border-radius: 12px; background: var(--canvas); color: var(--muted); font-weight: 650; }
    .gen .gen-page { width: min(460px, 86%); height: auto; max-height: 75%; flex: 0 1 auto; stroke: none; filter: drop-shadow(0 18px 28px rgb(11 20 38 / 12%)); }
    .gen-page .frame { fill: var(--surface); stroke: var(--border); stroke-width: 1.5; }
    .gen-page .line { stroke: var(--border); stroke-width: 1.5; }
    .gen-page .ink { fill: #cbd2e0; }
    .gen-page .address, .gen-page .sk { fill: var(--navy-tint); }
    .gen-page .track { fill: var(--navy-tint); }
    .gen-page .progress { fill: var(--navy); animation: gen-progress 1.6s cubic-bezier(.4,0,.2,1) infinite; }
    .gen-page .cta { fill: var(--navy); }
    .gen-page .art { fill: #cbd2e0; }
    .gen-page .card { fill: var(--surface); stroke: var(--border); stroke-width: 1.5; }
    .gen-page .rows { fill: none; stroke: var(--navy-tint); stroke-width: 6; }
    .gen-page :is(.s1, .s2, .s3, .s4, .s5) { animation: gen-wave 1.6s ease-in-out infinite; }
    .gen-page .s2 { animation-delay: .12s; }
    .gen-page .s3 { animation-delay: .24s; }
    .gen-page .s4 { animation-delay: .36s; }
    .gen-page .s5 { animation-delay: .48s; }
    @keyframes gen-wave { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
    @keyframes gen-progress { from { transform: translateX(0); width: 40px; } 50% { width: 170px; } to { transform: translateX(358px); width: 40px; } }
    .screen iframe { display: block; height: 100%; margin-inline: auto; border: 1px solid var(--border); background: #fff; }
    figure.stage { position: relative; overflow: hidden; border-radius: 10px; aspect-ratio: 16 / 11; }
    figure.hero { aspect-ratio: 21 / 9; }
    figure.video { aspect-ratio: 16 / 9; }
    .stage img, .stage video:not(.avatar) { width: 100%; height: 100%; object-fit: cover; }
    .stage .avatar { width: 40px; height: 40px; }
    figcaption { position: absolute; inset: auto 0 0; display: grid; padding: 30px 16px 14px; color: #fff; pointer-events: none; background: linear-gradient(transparent, rgb(11 20 38 / 85%)); }
    .review, .band { padding: 18px; border-radius: 10px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
    .review { display: grid; gap: 12px; }
    .band { display: flex; flex-wrap: wrap; justify-content: space-around; gap: 16px; text-align: center; }
    .band div { display: grid; }
    .band b { font-size: 1.8rem; }

    @media (max-width: 960px) { .layout { grid-template-columns: minmax(0, 1fr); } .rail { position: static; order: -1; } .pending-panel { display: none; } }
    @media (max-width: 640px) { .header-tools { width: 100%; } .search-box { width: auto; flex: 1 1 100%; } .header-tools button { flex: 1; } .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } .view-tools { width: 100%; justify-content: flex-end; } }
    @media (prefers-reduced-motion: reduce) { .card, dialog.site-preview { transition: none; } .spin { animation-duration: 2.4s; } .ghost i { animation: none; } .gen-page :is(.s1, .s2, .s3, .s4, .s5, .progress) { animation: none; } }
  `],
})
export class HomeSettingsComponent implements OnInit {
  private readonly api = inject(HomeContentService);
  readonly i18n = inject(I18nService);
  @ViewChild('dialog', { static: true }) private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('add') private addForm?: ElementRef<HTMLFormElement>;
  @ViewChild('addReview') private reviewForm?: ElementRef<HTMLFormElement>;
  @ViewChild('addStat') private statForm?: ElementRef<HTMLFormElement>;
  private readonly insertDialog = viewChild<ElementRef<HTMLDialogElement>>('insertDialog');
  /** Ouvre ou ferme la fenêtre d'ajout selon adding(). */
  private readonly syncInsertDialog = effect(() => {
    const dialog = this.insertDialog()?.nativeElement;
    const open = this.adding();
    if (!dialog || dialog.open === open) return;
    if (open) dialog.showModal();
    else dialog.close();
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dirtyIds = new Set<string>();
  readonly loaded = signal({ media: false, comments: false, stats: false });
  private draggedMediaId = '';
  private draggedRecord: { kind: 'stat'; id: string } | null = null;

  readonly sections = SECTIONS;
  readonly imageSections = SECTIONS.filter((key) => key !== 'video');
  readonly newSection = signal('hero');
  readonly adding = signal(false);
  readonly visibleMedia = computed(() => this.media().filter((m) => m.active).length);
  readonly fileNames = signal<Record<string, string>>({});
  /** Emplacement choisi dans une carte, pas encore enregistré. */
  private readonly chosen = signal<Record<string, string>>({});
  readonly reviewLimit = REVIEW_LIMIT;
  readonly statLimit = STAT_LIMIT;
  readonly approved = computed(() => this.comments().filter((c) => c.approved).length);
  readonly pendingReviews = computed(() => this.comments().filter((c) => !c.approved).slice(0, 5));
  readonly tab = signal<Tab>('media');
  readonly viewMode = signal<'grid' | 'list'>('grid');
  readonly mediaQuery = signal('');
  readonly reviewQuery = signal('');
  readonly reviewFilter = signal<'all' | 'approved' | 'pending'>('all');
  readonly media = signal<AdminMedia[]>([]);
  readonly comments = signal<AdminComment[]>([]);
  readonly stats = signal<AdminStat[]>([]);
  readonly pending = signal<Pending | null>(null);
  readonly busy = signal(false);
  readonly message = signal<Message | null>(null);
  private objectUrl = '';
  private fileUrls: string[] = [];
  readonly progress = signal<{ done: number; total: number } | null>(null);

  @ViewChild('previewDialog', { static: true }) private previewDialog!: ElementRef<HTMLDialogElement>;
  readonly status = signal<PublicationStatus | null>(null);
  readonly previewOpen = signal(false);
  readonly frameReady = signal(false);
  readonly width = signal('100%');
  readonly devices = [
    { label: 'homeAdmin.device.desktop', width: '100%' },
    { label: 'homeAdmin.device.tablet', width: '820px' },
    { label: 'homeAdmin.device.mobile', width: '390px' },
  ];

  readonly tabs = computed(() => [
    { id: 'media' as Tab, label: 'homeAdmin.tabs.media', count: this.media().length },
    { id: 'comments' as Tab, label: 'homeAdmin.tabs.reviews', count: `${this.approved()}/${REVIEW_LIMIT}` },
    { id: 'stats' as Tab, label: 'homeAdmin.tabs.stats', count: `${this.stats().length}/${STAT_LIMIT}` },
  ]);

  openInsert(): void {
    this.message.set(null);
    this.adding.set(true);
    this.fileNames.set({});
  }

  closeInsert(): void {
    if (this.busy()) return;
    this.adding.set(false);
    // ne pas effacer le message de réussite affiché après l'ajout
    if (this.message()?.error) this.message.set(null);
    this.fileNames.set({});
    this.insertDialog()?.nativeElement.querySelectorAll<HTMLInputElement>('input[type=file]').forEach((input) => (input.value = ''));
    this.fileUrls.forEach((url) => URL.revokeObjectURL(url));
    this.fileUrls = [];
  }

  dragStart(media: AdminMedia, event: DragEvent): void {
    this.draggedMediaId = media.id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', media.id);
    }
    (event.currentTarget as HTMLElement).classList.add('dragging');
  }

  dragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  dragEnd(): void {
    this.draggedMediaId = '';
    this.draggedRecord = null;
    document.querySelectorAll('.draggable-card.dragging').forEach((el) => el.classList.remove('dragging'));
  }

  dropOnMedia(target: AdminMedia, event: DragEvent): void {
    event.preventDefault();
    const id = this.draggedMediaId || event.dataTransfer?.getData('text/plain') || '';
    if (!id || id === target.id || this.busy()) return;
    const source = this.media().find((m) => m.id === id);
    if (!source || source.section !== target.section) return;
    const ordered = this.inSection(target.section);
    const fromIndex = ordered.findIndex((m) => m.id === id);
    const toIndex = ordered.findIndex((m) => m.id === target.id);
    if (fromIndex < 0 || toIndex < 0) return;
    const direction: -1 | 1 = fromIndex < toIndex ? 1 : -1;
    const steps = Math.abs(toIndex - fromIndex);
    this.apply(from(Array.from({ length: steps })).pipe(
      concatMap(() => this.api.moveMedia(id, direction)),
      last(),
    ));
    this.dragEnd();
  }

  dragStartStat(stat: AdminStat, event: DragEvent): void {
    this.draggedRecord = { kind: 'stat', id: stat.id };
    this.setDragData(event, stat.id);
  }

  private setDragData(event: DragEvent, id: string): void {
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
    }
    (event.currentTarget as HTMLElement)?.classList.add('dragging');
  }

  dropOnStat(target: AdminStat, event: DragEvent): void {
    event.preventDefault();
    const id = this.draggedRecord?.kind === 'stat' ? this.draggedRecord.id : event.dataTransfer?.getData('text/plain') || '';
    if (!id || id === target.id || this.busy()) return;
    const ordered = this.stats();
    const fromIndex = ordered.findIndex((item) => item.id === id);
    const toIndex = ordered.findIndex((item) => item.id === target.id);
    if (fromIndex < 0 || toIndex < 0) return;
    const direction: -1 | 1 = fromIndex < toIndex ? 1 : -1;
    this.apply(from(Array.from({ length: Math.abs(toIndex - fromIndex) })).pipe(
      concatMap(() => this.api.moveStat(id, direction)), last(),
    ));
    this.dragEnd();
  }

  dropOnSection(section: string, event: DragEvent): void {
    event.preventDefault();
    const id = this.draggedMediaId || event.dataTransfer?.getData('text/plain') || '';
    const media = this.media().find((m) => m.id === id);
    if (!media || media.section === section || this.busy()) return;
    if (this.isVideo(media) !== (section === 'video')) {
      this.message.set({ key: 'homeAdmin.error.videoPlacement', error: true });
      return;
    }
    if (media.active && this.full(section)) {
      this.message.set({ key: 'homeAdmin.error.mediaLimit', error: true });
      return;
    }
    const position = this.inSection(section).length + 1;
    this.busy.set(true);
    this.api.updateMedia(media.id, { section, position }).subscribe({
      next: () => { this.busy.set(false); this.message.set({ key: 'homeAdmin.message.ordered' }); this.selectSection(section); this.reload(); },
      error: () => { this.busy.set(false); this.message.set({ key: 'homeAdmin.error.order', error: true }); },
    });
    this.dragEnd();
  }

  createMediaDirect(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const files = data.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
    data.delete('file');
    const fail = (key: string) => this.message.set({ key, error: true });
    if (files.some((f) => f.size > 50 * 1024 * 1024)) return fail('homeAdmin.error.fileSize');
    const link = String(data.get('youtubeId') ?? '').trim();
    const id = youtubeId(link);
    const section = String(data.get('section'));
    if (link && !id) return fail('homeAdmin.error.youtube');
    if ((!files.length && !id) || (files.length && id)) return fail('homeAdmin.error.oneSource');
    if (files.length ? files.some((f) => f.type.startsWith('video/') !== (section === 'video')) : section !== 'video') return fail('homeAdmin.error.videoPlacement');
    const total = files.length || 1;
    if (this.visible(section) + total > (MEDIA_LIMITS[section] ?? Infinity)) return fail('homeAdmin.error.mediaLimit');
    if (id) data.set('youtubeId', id); else data.delete('youtubeId');
    let sent = 0;
    const sources: (File | null)[] = files.length ? files : [null];
    this.busy.set(true);
    this.progress.set(files.length ? { done: 0, total } : null);
    from(sources).pipe(concatMap((file) => {
      const body = new FormData();
      data.forEach((value, key) => body.append(key, value));
      if (file) body.set('file', file);
      return this.api.createMedia(body).pipe(tap(() => this.progress.set({ done: ++sent, total })));
    }), last()).subscribe({
      next: () => {
        this.busy.set(false); this.progress.set(null); form.reset(); this.fileNames.set({}); this.adding.set(false);
        this.message.set({ key: 'homeAdmin.message.saved' }); this.reload();
      },
      error: () => { this.busy.set(false); this.progress.set(null); fail('homeAdmin.error.action'); },
    });
  }

  createStatDirect(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const stat = { value: String(data.get('value') ?? '').trim(), labelKey: String(data.get('labelKey') ?? ''), position: Number(data.get('position')) };
    if (!stat.value || !stat.labelKey) { this.message.set({ key: 'homeAdmin.error.required', error: true }); return; }
    if (this.stats().length >= this.statLimit) { this.message.set({ key: 'homeAdmin.error.statLimit', error: true }); return; }
    this.busy.set(true);
    this.api.saveStat(stat).subscribe({
      next: () => { this.busy.set(false); form.reset(); this.adding.set(false); this.message.set({ key: 'homeAdmin.message.saved' }); this.reload(); },
      error: () => { this.busy.set(false); this.message.set({ key: 'homeAdmin.error.action', error: true }); },
    });
  }

  createReviewDirect(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? '').trim();
    const photo = data.get('photo') as File;
    if (photo?.size > 2 * 1024 * 1024) { this.message.set({ key: 'homeAdmin.error.photoSize', error: true }); return; }
    if (this.approved() >= this.reviewLimit) { this.message.set({ key: 'homeAdmin.error.reviewLimit', error: true }); return; }
    const comment = { name: field('name'), service: field('service'), country: field('country'), flag: field('flag'), text: field('text'), rating: Number(field('rating')) };
    this.busy.set(true);
    const created = this.api.addComment(comment).pipe(map((c) => c.id));
    (photo?.size ? created.pipe(switchMap((id) => this.api.setAvatar(id, photo))) : created).subscribe({
      next: () => { this.busy.set(false); form.reset(); this.fileNames.set({}); this.adding.set(false); this.message.set({ key: 'homeAdmin.message.saved' }); this.reload(); },
      error: () => { this.busy.set(false); this.message.set({ key: 'homeAdmin.error.action', error: true }); },
    });
  }

  private hasUnsaved(): boolean {
    return !!this.host.nativeElement.querySelector('.card.changed');
  }

  /** Demande confirmation avant d'abandonner des cartes modifiées. Utilisable aussi par une garde canDeactivate. */
  canLeave(): boolean {
    if (this.hasUnsaved() && !window.confirm(this.label('homeAdmin.unsaved.confirm', 'Des modifications ne sont pas enregistrées. Les abandonner ?'))) return false;
    this.dirtyIds.clear();
    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsaved()) event.preventDefault();
  }

  selectTab(tab: Tab): void {
    if (tab === this.tab() || !this.canLeave()) return;
    this.adding.set(false);
    this.fileNames.set({});
    this.tab.set(tab);
  }

  selectSection(section: string): void {
    if (section === this.newSection() || !this.canLeave()) return;
    const input = this.addForm?.nativeElement.querySelector<HTMLInputElement>('input[type=file]');
    if (input) input.value = '';
    this.fileNames.set({});
    this.newSection.set(section);
  }

  /** Places libres dans l'emplacement ; null = pas de limite. */
  slots(section: string): number | null {
    const limit = MEDIA_LIMITS[section];
    return limit === undefined ? null : Math.max(0, limit - this.visible(section));
  }

  /** Garde seulement les premiers fichiers qui tiennent dans l'emplacement. */
  private trimToSlots(input: HTMLInputElement): void {
    const free = this.slots(this.newSection());
    const total = input.files?.length ?? 0;
    if (free === null || total <= free) return;
    const kept = new DataTransfer();
    Array.from(input.files!).slice(0, free).forEach((file) => kept.items.add(file));
    input.files = kept.files;
    this.message.set({ key: 'homeAdmin.media.trimmed', params: { kept: free, total } });
  }

  picked(field: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (field === 'media') this.trimToSlots(input);
    const files = input.files;
    const name = files && files.length > 1 ? this.t('homeAdmin.file.count', { count: files.length }) : files?.[0]?.name ?? '';
    this.fileNames.update((f) => ({ ...f, [field]: name }));
  }

  /** Remplace le message du navigateur (dans sa langue) par celui de l'application. */
  invalid(event: Event): void {
    (event.target as HTMLInputElement).setCustomValidity(this.t('homeAdmin.error.required'));
  }

  valid(event: Event): void {
    (event.target as HTMLInputElement).setCustomValidity('');
  }

  markChanged(event: Event): void {
    const form = event.currentTarget as HTMLFormElement;
    form.classList.add('changed');
    if (form.dataset['id']) this.dirtyIds.add(form.dataset['id']);
  }

  /** Les confirmations s'effacent seules ; les erreurs restent jusqu'à leur fermeture. */
  private readonly autoDismiss = effect((onCleanup) => {
    const message = this.message();
    if (!message || message.error) return;
    const timer = setTimeout(() => this.message.set(null), 4000);
    onCleanup(() => clearTimeout(timer));
  });

  ngOnInit(): void {
    this.reload();
  }

  private reload(): void {
    const done = (list: 'media' | 'comments' | 'stats') => this.loaded.update((l) => ({ ...l, [list]: true }));
    const error = (e: HttpErrorResponse) =>
      this.message.set({ key: 'homeAdmin.error.load', params: { status: e.status, url: e.url ?? '' }, error: true });
    const failed = (list: 'media' | 'comments' | 'stats') => (e: HttpErrorResponse) => { done(list); error(e); };
    this.api.listMedia().subscribe({ next: (v) => { this.media.set(v); this.chosen.set({}); done('media'); }, error: failed('media') });
    this.api.listComments().subscribe({ next: (v) => { this.comments.set(v); done('comments'); }, error: failed('comments') });
    this.api.preview().subscribe({ next: (v) => { this.stats.set(v.stats); done('stats'); }, error: failed('stats') });
    this.api.status().subscribe({ next: (v) => this.status.set(v), error });
  }

  inSection(section: string): AdminMedia[] {
    return this.media().filter((m) => m.section === section).sort((a, b) => a.position - b.position);
  }

  filteredMedia(section: string): AdminMedia[] {
    const query = this.mediaQuery().trim().toLocaleLowerCase();
    return this.inSection(section).filter((m) =>
      !query || this.dirtyIds.has(m.id) || [m.title, m.caption, m.mimeType, m.youtubeId].some((v) => String(v ?? '').toLocaleLowerCase().includes(query)),
    );
  }

  isFirstMedia(media: AdminMedia): boolean {
    return this.inSection(media.section)[0]?.id === media.id;
  }

  isLastMedia(media: AdminMedia): boolean {
    const items = this.inSection(media.section);
    return items[items.length - 1]?.id === media.id;
  }

  filteredComments(): AdminComment[] {
    const query = this.reviewQuery().trim().toLocaleLowerCase();
    return this.comments().filter((comment) => {
      const matchesQuery = !query || [comment.name, comment.service, comment.country, comment.text]
        .some((value) => String(value ?? '').toLocaleLowerCase().includes(query));
      const matchesStatus = this.reviewFilter() === 'all' ||
        (this.reviewFilter() === 'approved' ? comment.approved : !comment.approved);
      return matchesQuery && matchesStatus;
    });
  }

  private visible(section: string): number {
    return this.inSection(section).filter((m) => m.active).length;
  }

  usage(section: string): string {
    const limit = MEDIA_LIMITS[section];
    return limit ? `${this.visible(section)}/${limit}` : String(this.visible(section));
  }

  full(section: string): boolean {
    return this.visible(section) >= (MEDIA_LIMITS[section] ?? Infinity);
  }

  isVideo(m: AdminMedia): boolean {
    return !!m.youtubeId || !!m.mimeType?.startsWith('video/');
  }

  targetOf(m: AdminMedia): string {
    return this.chosen()[m.id] ?? m.section;
  }

  chooseSection(id: string, section: string): void {
    this.chosen.update((c) => ({ ...c, [id]: section }));
  }

  mediaOrders(m: AdminMedia) {
    const section = this.targetOf(m);
    const others = this.inSection(section).filter((x) => x.id !== m.id);
    return this.orders(others, MEDIA_LIMITS[section], section === m.section ? m.position : undefined);
  }

  statOrders(stat?: AdminStat) {
    return this.orders(this.stats().filter((x) => x.id !== stat?.id), STAT_LIMIT, stat?.position);
  }

  /** Places 1 à n ; celles des autres sont désactivées. Sans place actuelle, la première libre est choisie. */
  private orders(others: { position: number }[], limit: number | undefined, current?: number) {
    const taken = new Set(others.map((o) => o.position));
    const max = Math.max(limit ?? others.length + 1, others.length + 1, current ?? 0);
    const values = Array.from({ length: max }, (_, i) => i + 1);
    const selected = current ?? values.find((v) => !taken.has(v));
    return values.map((value) => ({ value, taken: taken.has(value), selected: value === selected }));
  }

  t(key: string, params?: Record<string, string | number>): string {
    return translate(this.i18n, key, params);
  }

  /** Texte de secours tant que la clé n'existe pas dans home-translations. */
  label(key: string, fallback: string): string {
    const text = this.t(key);
    return text === key ? fallback : text;
  }

  sectionName(section: string): string {
    return this.t(`homeAdmin.section.${section}`);
  }

  labelOptions(current?: string) {
    const used = new Set(this.stats().map((s) => s.labelKey));
    // une ancienne clé absente de la liste reste proposée pour ne pas la perdre
    const keys = [...STAT_LABEL_KEYS];
    if (current && !keys.includes(current)) keys.push(current);
    return keys.map((key) => ({ key, text: this.t(key), used: key !== current && used.has(key) }));
  }

  moveMedia(id: string, direction: -1 | 1): void {
    this.apply(this.api.moveMedia(id, direction));
  }

  moveStat(id: string, direction: -1 | 1): void {
    this.apply(this.api.moveStat(id, direction));
  }

  /** Changement d'ordre : sans fenêtre de confirmation, il reste en brouillon. */
  private apply(request: Observable<unknown>): void {
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.message.set({ key: 'homeAdmin.message.ordered' });
        this.reload();
      },
      error: () => {
        this.busy.set(false);
        this.message.set({ key: 'homeAdmin.error.order', error: true });
      },
    });
  }

  /** Masque l'en-tête du site avant de rendre l'aperçu visible (iframe de même origine). */
  onFrameLoad(event: Event): void {
    const page = (event.target as HTMLIFrameElement).contentDocument;
    if (page) {
      const style = page.createElement('style');
      style.textContent = 'app-site-header { display: none !important; }';
      page.head.appendChild(style);
    }
    this.frameReady.set(true);
  }

  openPreview(): void {
    this.message.set(null);
    this.frameReady.set(false);
    this.previewOpen.set(true);
    this.previewDialog.nativeElement.showModal();
  }

  publish(): void {
    this.busy.set(true);
    this.message.set(null);
    this.api.publish().subscribe({
      next: (status) => {
        this.busy.set(false);
        this.status.set(status);
        this.previewDialog.nativeElement.close();
        this.message.set({ key: 'homeAdmin.message.published' });
      },
      error: () => {
        this.busy.set(false);
        this.message.set({ key: 'homeAdmin.error.publish', error: true });
      },
    });
  }

  /** Publication sans passer par l'aperçu : confirmée, car elle change la page en ligne. */
  confirmPublish(): void {
    this.open({
      title: 'homeAdmin.dialog.publish', text: 'homeAdmin.dialog.publishText', action: 'homeAdmin.draft.publish',
      success: 'homeAdmin.message.published', request: () => this.api.publish(),
    });
  }

  thumb(m: AdminMedia): string {
    return m.youtubeId ? youtube(m.youtubeId) : m.url ?? '';
  }

  private open(pending: Pending): void {
    this.message.set(null);
    this.pending.set(pending);
    this.dialog.nativeElement.showModal();
  }

  closed(): void {
    // envoi interrompu après quelques fichiers : la liste doit les montrer
    const sent = this.progress();
    if (sent && sent.done > 0 && sent.done < sent.total) this.reload();
    this.progress.set(null);
    this.fileUrls.forEach((url) => URL.revokeObjectURL(url));
    this.fileUrls = [];
    this.pending.set(null);
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';
  }

  confirm(p: Pending): void {
    this.busy.set(true);
    this.message.set(null);
    p.request().subscribe({
      next: () => {
        this.busy.set(false);
        p.done?.();
        this.dialog.nativeElement.close();
        this.message.set({ key: p.success ?? 'homeAdmin.message.saved' });
        this.reload();
      },
      error: (e) => {
        this.busy.set(false);
        // l'API renvoie une clé de traduction ; un message sans traduction devient un message générique
        const key = [e.error?.message].flat().find((k) => !!k && this.t(k) !== k);
        this.message.set({ key: key ?? 'homeAdmin.error.action', error: true });
      },
    });
  }

  private mediaView(m: AdminMedia): NonNullable<Pending['media']> {
    const video = !!m.url && !!m.mimeType?.startsWith('video/');
    return { section: m.section, src: this.thumb(m), video, title: m.title, caption: m.caption, hidden: !m.active };
  }

  previewNew(event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const files = data.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
    data.delete('file');
    const fail = (key: string) => this.message.set({ key, error: true });
    if (files.some((f) => f.size > 50 * 1024 * 1024)) return fail('homeAdmin.error.fileSize');
    const link = String(data.get('youtubeId') ?? '').trim();
    const id = youtubeId(link);
    const section = String(data.get('section'));
    if (link && !id) return fail('homeAdmin.error.youtube');
    if (!files.length === !id) return fail('homeAdmin.error.oneSource');
    if (files.length ? files.some((f) => f.type.startsWith('video/') !== (section === 'video')) : section !== 'video')
      return fail('homeAdmin.error.videoPlacement');
    const total = files.length || 1;
    if (this.visible(section) + total > (MEDIA_LIMITS[section] ?? Infinity)) return fail('homeAdmin.error.mediaLimit');
    if (id) data.set('youtubeId', id);
    else data.delete('youtubeId');

    this.fileUrls = files.map((f) => URL.createObjectURL(f));
    const sources: (File | null)[] = files.length ? files : [null];
    // un nouvel essai reprend au premier fichier non envoyé, sans créer de doublon
    let sent = 0;
    this.open({
      title: 'homeAdmin.dialog.newMedia',
      action: 'homeAdmin.action.addDraft',
      files: files.length > 1
        ? files.map((f, i) => ({ src: this.fileUrls[i], video: f.type.startsWith('video/'), name: f.name }))
        : undefined,
      media: files.length > 1 ? undefined : {
        section, src: this.fileUrls[0] ?? youtube(id), video: !!files[0]?.type.startsWith('video/'),
        title: String(data.get('title')), caption: String(data.get('caption')), hidden: false,
      },
      request: () =>
        from(sources.slice(sent)).pipe(
          concatMap((file) => {
            const body = new FormData();
            data.forEach((value, key) => body.append(key, value));
            if (file) body.set('file', file);
            return this.api.createMedia(body);
          }),
          tap(() => this.progress.set({ done: ++sent, total })),
          last(),
        ),
      done: () => {
        this.addForm?.nativeElement.reset();
        this.fileNames.set({});
      },
    });
    this.progress.set(files.length ? { done: 0, total } : null);
  }

  previewEdit(m: AdminMedia, event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const changes = {
      title: String(data.get('title')), caption: String(data.get('caption')), position: Number(data.get('position')),
      section: String(data.get('section') ?? m.section),
    };
    const form = event.target as HTMLFormElement;
    this.open({
      done: () => { form.classList.remove('changed'); this.dirtyIds.delete(m.id); },
      title: 'homeAdmin.dialog.editMedia', action: 'homeAdmin.action.save',
      media: this.mediaView({ ...m, ...changes }),
      request: () => this.api.updateMedia(m.id, changes),
    });
  }

  previewToggle(m: AdminMedia): void {
    this.open({
      title: m.active ? 'homeAdmin.dialog.hideMedia' : 'homeAdmin.dialog.showMedia', action: 'homeAdmin.action.confirm',
      media: this.mediaView({ ...m, active: !m.active }),
      request: () => this.api.updateMedia(m.id, { active: !m.active }),
    });
  }

  previewDelete(m: AdminMedia): void {
    this.open({
      title: 'homeAdmin.dialog.deleteMedia', action: 'homeAdmin.action.delete', danger: true,
      media: this.mediaView(m), request: () => this.api.deleteMedia(m.id),
    });
  }

  previewNewReview(event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const field = (key: string) => String(data.get(key) ?? '').trim();
    const photo = data.get('photo') as File;
    if (photo.size > 2 * 1024 * 1024) return void this.message.set({ key: 'homeAdmin.error.photoSize', error: true });
    const comment = {
      name: field('name'), service: field('service'), country: field('country'), flag: field('flag'),
      text: field('text'), rating: Number(field('rating')),
    };
    this.objectUrl = photo.size ? URL.createObjectURL(photo) : '';
    // si l'envoi de la photo échoue, un nouvel essai ne doit pas créer l'avis en double
    let createdId = '';
    this.open({
      title: 'homeAdmin.dialog.newReview', action: 'homeAdmin.action.addDraft',
      review: { ...comment, id: '', avatar: this.objectUrl, approved: true },
      request: () => {
        const created = createdId
          ? of(createdId)
          : this.api.addComment(comment).pipe(map((c) => c.id), tap((id) => (createdId = id)));
        return photo.size ? created.pipe(switchMap((id) => this.api.setAvatar(id, photo))) : created;
      },
      done: () => {
        this.reviewForm?.nativeElement.reset();
        this.fileNames.set({});
      },
    });
  }

  previewModerate(c: AdminComment): void {
    this.open({
      title: c.approved ? 'homeAdmin.dialog.removeReview' : 'homeAdmin.dialog.approveReview',
      action: c.approved ? 'homeAdmin.action.remove' : 'homeAdmin.action.approve',
      review: c, request: () => this.api.moderate(c.id, !c.approved),
    });
  }

  previewDeleteComment(c: AdminComment): void {
    this.open({
      title: 'homeAdmin.dialog.deleteReview', action: 'homeAdmin.action.delete', danger: true,
      review: c, request: () => this.api.deleteComment(c.id),
    });
  }

  previewAvatar(c: AdminComment, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.objectUrl = URL.createObjectURL(file);
    this.open({
      title: 'homeAdmin.dialog.newPhoto', action: 'homeAdmin.action.save',
      review: { ...c, avatar: this.objectUrl }, request: () => this.api.setAvatar(c.id, file),
    });
  }

  previewStat(event: Event, id?: string): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const stat = {
      value: String(data.get('value')), labelKey: String(data.get('labelKey')), position: Number(data.get('position')),
    };
    const others = this.stats().filter((s) => s.id !== id);
    this.open({
      title: 'homeAdmin.dialog.stats', action: 'homeAdmin.action.save',
      stats: [...others, stat].sort((a, b) => a.position - b.position),
      request: () => this.api.saveStat(stat, id),
      done: () => (id ? form.classList.remove('changed') : form.reset()),
    });
  }

  previewDeleteStat(stat: AdminStat): void {
    this.open({
      title: 'homeAdmin.dialog.deleteStat', titleParams: { value: stat.value }, action: 'homeAdmin.action.delete', danger: true,
      stats: this.stats().filter((s) => s.id !== stat.id),
      request: () => this.api.deleteStat(stat.id),
    });
  }
}