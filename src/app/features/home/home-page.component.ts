import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  PLATFORM_ID,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { translate } from '../../core/data/home-translations';
import { FEATURED_SERVICES } from '../../core/data/service-catalog';
import { I18nService } from '../../core/services/i18n.service';
import { ServiceGridComponent } from '../../shared/components/service-grid.component';
import { SafeUrlPipe } from '../../shared/pipes/safe-url.pipe';
import { HomeContent, HomeContentService } from '../../core/services/home.service';
import { DEFAULT_IMG, ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';

interface GalleryItem {
  src: string;
  alt: string;
  tag: string;
}

interface VideoItem {
  id: string;
  title: string;
  caption: string;
  thumb: string;
  /** Fichier local (mp4/webm) : lecture automatique en boucle, sans YouTube. */
  src?: string;
}

interface Review {
  id: string;
  name: string;
  country: string;
  flag: string;
  service: string;
  rating: number;
  text: string;
  avatar: string;
}

interface Stat {
  value: string;
  labelKey: string;
}

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [RouterLink, ServiceGridComponent, SafeUrlPipe, ImgFallbackDirective],
  template: `
    <!-- ── Hero ─────────────────────────────────────────────── -->
    <section class="home-hero">
      <div class="hero-inner page-shell">
        <div class="hero-bg" aria-hidden="true">
          <img appImgFallback
            class="hero-bg-img"
            [src]="heroImage()"
            alt=""
            fetchpriority="high"
            decoding="async"
          />
          <span class="hero-bg-overlay"></span>
        </div>
        <div class="hero-copy">
          <p class="eyebrow">
            <span class="eyebrow-rule"></span>{{ i18n.t('hero.eyebrow') }}
          </p>
          <h1>
            {{ i18n.t('hero.title') }}<br /><em>{{
              i18n.t('hero.emphasis')
            }}</em>
          </h1>
          <p class="hero-description">{{ i18n.t('hero.description') }}</p>
          <div class="hero-actions">
            <a class="button button-primary" routerLink="/services"
              >{{ i18n.t('hero.primary') }} <span aria-hidden="true">↗</span></a
            >
            <a class="button button-text" routerLink="/contact"
              >{{ i18n.t('hero.secondary') }}
              <span aria-hidden="true">↗</span></a
            >
          </div>
          <p class="hero-note">
            <span aria-hidden="true">✳</span>{{ i18n.t('hero.note') }}
          </p>
        </div>
        <div
          class="hero-art"
          role="img"
          [attr.aria-label]="i18n.t('hero.emphasis')"
        >
          <div class="hero-art-orbit orbit-one"></div>
          <div class="hero-art-orbit orbit-two"></div>
          <div class="hero-sun">
            <img appImgFallback
              src="assets/logo.jpg"
              alt="ATHIR CONNECT"
              class="hero-sun-logo"
            />
          </div>
          <div class="hero-art-caption">
            <span>01</span><span>—</span><span>{{ t('home.hero.beyond') }}</span>
          </div>
          <div class="hero-level-card">
            <span class="level-card-label">{{ t('home.hero.languages') }}</span>
            <strong>A1 <i>—</i> B2</strong>
            <span class="level-card-line"><span></span></span>
            <span class="level-card-copy">DE ·</span>
          </div>
          <span class="hero-stamp">ATHIR<br />CONNECT</span>
        </div>
      </div>
      <div class="hero-bottom page-shell">
        <span>{{ i18n.t('home.intro.eyebrow') }}</span>
        <span class="hero-bottom-line"></span>
        <span>{{ i18n.t('hero.note') }}</span>
      </div>
    </section>

    <!-- ── Intro band ─────────────────────────────────────────── -->
    <section class="intro-band page-shell section-pad reveal">
      <p class="eyebrow">{{ i18n.t('home.intro.eyebrow') }}</p>
      <div class="intro-band-content">
        <h2>{{ i18n.t('home.intro.title') }}</h2>
        <p>{{ i18n.t('home.intro.body') }}</p>
      </div>
    </section>

    <!-- ── Services ───────────────────────────────────────────── -->
    <section class="services-section section-pad reveal">
      <div class="page-shell">
        <div class="section-heading">
          <div>
            <p class="eyebrow">{{ i18n.t('home.services.eyebrow') }}</p>
            <h2>{{ i18n.t('home.services.title') }}</h2>
          </div>
          <p>{{ i18n.t('home.services.body') }}</p>
        </div>
        <app-service-grid [services]="featuredServices" />
        <a class="section-text-link" routerLink="/services"
          >{{ i18n.t('home.services.cta') }}
          <span aria-hidden="true">↗</span></a
        >
      </div>
    </section>

    <!-- ── Gallery Slider ─────────────────────────────────────── -->
    <section class="gallery-section section-pad reveal" [hidden]="!row1().length && !row2().length">
      <div class="page-shell gallery-header">
        <div>
          <p class="eyebrow">
            <span class="eyebrow-rule"></span
            >{{ i18n.t('home.gallery.eyebrow') }}
          </p>
          <h2 class="gallery-title">{{ i18n.t('home.gallery.title') }}</h2>
        </div>
        <p class="gallery-lead">{{ i18n.t('home.gallery.lead') }}</p>
      </div>

      <!-- Row 1 — left to right -->
      <div
        class="slider-track-wrap"
        [attr.aria-label]="i18n.t('home.gallery.eyebrow')"
        role="region"
      >
        <div class="slider-track track-ltr">
          @for (item of sliderRow1Double(); track $index) {
            <figure class="slider-cell" aria-hidden="true">
              <img appImgFallback
                [src]="item.src"
                [alt]="item.alt"
                loading="lazy"
                decoding="async"
              />
              <figcaption>
                <span class="gallery-tag">{{ item.tag }}</span>
              </figcaption>
            </figure>
          }
        </div>
      </div>

      <!-- Row 2 — right to left -->
      <div class="slider-track-wrap" aria-hidden="true">
        <div class="slider-track track-rtl">
          @for (item of sliderRow2Double(); track $index) {
            <figure class="slider-cell">
              <img appImgFallback
                [src]="item.src"
                [alt]="item.alt"
                loading="lazy"
                decoding="async"
              />
              <figcaption>
                <span class="gallery-tag">{{ item.tag }}</span>
              </figcaption>
            </figure>
          }
        </div>
      </div>
    </section>

    <!-- ── Video wall : plein écran, sans marge entre les vidéos ── -->
    <section class="video-section reveal" [hidden]="!videoItems().length">
      <div class="page-shell video-head">
        <div class="video-header">
          <p class="eyebrow">
            <span class="eyebrow-rule"></span>{{ i18n.t('home.video.eyebrow') }}
          </p>
          <h2>{{ i18n.t('home.video.title') }}</h2>
          <p class="video-lead">{{ i18n.t('home.video.lead') }}</p>
        </div>
      </div>

      <div class="video-wall" #videoWall>
        @for (video of videoItems(); track video.id; let i = $index) {
          <article class="video-panel" [class.is-focus]="activeVideo() === video.id">
            @if (video.src && !brokenVideos().has(video.id)) {
              <!-- Fichier local : aperçu muet en boucle, puis lecture agrandie comme YouTube -->
              <video
                #player
                class="video-media"
                [src]="video.src"
                [poster]="video.thumb"
                [autoplay]="!reduceMotion"
                [muted]="true"
                [controls]="activeVideo() === video.id"
                loop
                playsinline
                preload="metadata"
                [attr.aria-label]="video.title"
                (error)="markBroken(video.id)"
              ></video>
              @if (activeVideo() === video.id) {
                <button class="video-stop" type="button" [attr.aria-label]="t('home.video.close')" (click)="stopVideo()">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
                </button>
              } @else {
                <button class="video-hit" type="button" [attr.aria-label]="t('home.video.play', { title: video.title })" (click)="playVideo(video.id, player)">
                  <span class="video-play-ring">
                    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
                      <circle cx="24" cy="24" r="23" stroke="currentColor" stroke-width="1.5" />
                      <path d="M20 16l14 8-14 8V16z" fill="currentColor" />
                    </svg>
                  </span>
                </button>
              }
            } @else if (video.src) {
              <img class="video-media" [src]="defaultImg" alt="" />
            } @else if (activeVideo() === video.id) {
              <!-- Lecture avec son et commandes -->
              <iframe
                class="video-frame"
                [src]="focusUrl(video.id) | safeUrl"
                [title]="video.title"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
              ></iframe>
              <button
                class="video-stop"
                type="button"
                [attr.aria-label]="t('home.video.close')"
                (click)="stopVideo()"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
              </button>
            } @else {
              <img
                class="video-media video-poster"
                [src]="video.thumb"
                alt=""
                loading="lazy"
                decoding="async"
                (load)="fixThumb($event, video.id)"
                (error)="fixThumb($event, video.id)"
              />
              @if (wallVisible()) {
                <!-- Aperçu muet en boucle, mis en place dès que la section est visible -->
                <div class="video-preview" aria-hidden="true">
                  <iframe
                    [src]="previewUrl(video.id) | safeUrl"
                    tabindex="-1"
                    title=""
                    allow="autoplay; encrypted-media"
                  ></iframe>
                </div>
              }
              <button
                class="video-hit"
                type="button"
                [attr.aria-label]="t('home.video.play', { title: video.title })"
                (click)="playVideo(video.id)"
              >
                <span class="video-play-ring">
                  <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
                    <circle cx="24" cy="24" r="23" stroke="currentColor" stroke-width="1.5" />
                    <path d="M20 16l14 8-14 8V16z" fill="currentColor" />
                  </svg>
                </span>
              </button>
            }
            <div class="video-meta">
              <span class="video-index">0{{ i + 1 }}</span>
              <h3>{{ video.title }}</h3>
              <p>{{ video.caption }}</p>
            </div>
          </article>
        }
      </div>
    </section>

    <!-- ── Stats band ──────────────────────────────────────────── -->
    <div class="stats-band reveal" [hidden]="!stats().length">
      <div class="stats-band-inner page-shell">
        <div class="stats-brand-col">
          <img appImgFallback
            src="assets/logo.jpg"
            alt="ATHIR CONNECT"
            class="stats-logo"
            loading="lazy"
          />
          <div class="stats-brand-text">
            <strong>ATHIR CONNECT</strong>
            <span>{{ i18n.t('brand.tagline') }}</span>
          </div>
        </div>
        <div class="stats-divider" aria-hidden="true"></div>
        <div class="stats-numbers">
          @for (stat of stats(); track $index) {
            <div class="stat-item">
              <span class="stat-value">{{ stat.value }}</span>
              <span class="stat-label">{{ t(stat.labelKey) }}</span>
            </div>
          }
        </div>
      </div>
    </div>

    <!-- ── Reviews ───────────────────────────────────────────────── -->
    <section class="reviews-section reveal" [hidden]="!reviews().length">
      <div class="page-shell reviews-inner">
        <div class="reviews-header">
          <div class="reviews-heading">
            <p class="eyebrow reviews-eyebrow">
              <span class="eyebrow-rule"></span
              >{{ i18n.t('home.reviews.eyebrow') }}
            </p>
            <h2 class="reviews-title">{{ i18n.t('home.reviews.title') }}</h2>
            <p class="reviews-lead">{{ i18n.t('home.reviews.lead') }}</p>
          </div>
          @if (reviewTotal()) {
          <div class="reviews-aggregate">
            <span class="agg-score">{{ reviewAverage() }}</span>
            <div class="agg-meta">
              <div class="agg-stars">
                @for (s of starsArray(5); track $index) {
                  <span class="star filled">&#9733;</span>
                }
              </div>
              <span class="agg-count">{{ t('home.reviews.count', { count: reviewTotal() }) }}</span>
            </div>
          </div>
          }
        </div>

        @if (reviews().length) {
        <div class="reviews-main">
          <!-- Avis sélectionné -->
          <div class="review-featured-wrap" aria-live="polite">
            @for (featured of [selectedReview()]; track featured.id) {
              <article class="review-featured">
                <header class="review-head">
                  <div class="review-avatar-wrap">
                    <img appImgFallback
                      class="review-avatar"
                      [src]="featured.avatar"
                      [alt]="featured.name"
                      loading="lazy"
                      decoding="async"
                    />
                    <span class="review-flag">{{ featured.flag }}</span>
                  </div>
                  <div class="review-author-info">
                    <strong>{{ featured.name }}</strong>
                    <span class="review-country">{{ featured.country }}</span>
                  </div>
                  <div
                    class="review-stars"
                    [attr.aria-label]="t('home.reviews.stars', { rating: featured.rating })"
                  >
                    @for (s of starsArray(featured.rating); track $index) {
                      <span class="star" [class.filled]="s">&#9733;</span>
                    }
                  </div>
                </header>
                <blockquote class="review-text">
                  <p>{{ featured.text }}</p>
                </blockquote>
                <footer class="review-foot">
                  <span class="review-service-badge">{{ featured.service }}</span>
                  <span class="review-counter"
                    >{{ selectedIndex() + 1 }} / {{ reviews().length }}</span
                  >
                </footer>
              </article>
            }
          </div>

          <!-- Sélecteur compact : tous les avis, un clic pour afficher -->
          <div class="review-tabs" role="group" [attr.aria-label]="t('home.reviews.choose')">
            @for (review of reviews(); track review.id; let i = $index) {
              <button
                type="button"
                class="review-tab"
                [class.is-active]="i === selectedIndex()"
                [attr.aria-current]="i === selectedIndex() ? 'true' : null"
                [attr.aria-label]="t('home.reviews.show', { name: review.name })"
                (click)="selectReview(i)"
              >
                <span class="review-avatar-wrap">
                  <img appImgFallback
                    class="review-avatar"
                    [src]="review.avatar"
                    [alt]="''"
                    loading="lazy"
                    decoding="async"
                  />
                  <span class="review-flag">{{ review.flag }}</span>
                </span>
                <span class="review-tab-info">
                  <strong>{{ review.name }}</strong>
                  <span>{{ review.service }}</span>
                </span>
                <span class="review-tab-rating"
                  >{{ review.rating }}<i aria-hidden="true">&#9733;</i></span
                >
              </button>
            }
          </div>
        </div>
        }

      </div>
    </section>

    <!-- ── Steps ──────────────────────────────────────────────── -->
    <section class="steps-section section-pad reveal">
      <div class="page-shell">
        <div class="steps-heading">
          <p class="eyebrow">{{ i18n.t('home.steps.eyebrow') }}</p>
          <h2>{{ i18n.t('home.steps.title') }}</h2>
          <p>{{ i18n.t('home.steps.body') }}</p>
        </div>
        <div class="steps-grid">
          @for (step of steps; track step; let i = $index) {
            <article class="step-item">
              <span class="step-number">0{{ i + 1 }}</span>
              <span class="step-rule"></span>
              <h3>{{ i18n.t('home.step' + (i + 1) + '.title') }}</h3>
              <p>{{ i18n.t('home.step' + (i + 1) + '.body') }}</p>
            </article>
          }
        </div>
      </div>
    </section>

    <!-- ── Promise ────────────────────────────────────────────── -->
    <section class="promise-section reveal">
      <div class="page-shell promise-inner">
        <div class="promise-mark" aria-hidden="true">A<span>.</span></div>
        <div>
          <p class="eyebrow">{{ i18n.t('home.promise.eyebrow') }}</p>
          <h2>{{ i18n.t('home.promise.title') }}</h2>
          <p>{{ i18n.t('home.promise.body') }}</p>
        </div>
        <a
          class="circle-link"
          routerLink="/about"
          [attr.aria-label]="i18n.t('nav.about')"
          ><span aria-hidden="true">↗</span></a
        >
      </div>
    </section>

    <!-- ── CTA ────────────────────────────────────────────────── -->
    <section class="home-cta-section page-shell reveal">
      <div class="home-cta-copy">
        <p class="eyebrow">{{ i18n.t('contact.heading.eyebrow') }}</p>
        <h2>{{ i18n.t('home.cta.title') }}</h2>
        <p>{{ i18n.t('home.cta.body') }}</p>
      </div>
      <a class="button button-light" routerLink="/contact"
        >{{ i18n.t('home.cta.button') }} <span aria-hidden="true">↗</span></a
      >
    </section>
  `,
  styles: [
    `
      /* le fond du hero (100vw) ne doit pas créer de défilement horizontal */
      [hidden] {
        display: none !important;
      }
      :host {
        display: block;
        overflow-x: clip;
      }

      /* ── Hero background image (blur + fondu vers le fond de page) ── */
      .hero-inner {
        position: relative;
        isolation: isolate;
      }
      .hero-bg {
        position: absolute;
        inset-block: 0;
        left: 50%;
        width: 100vw;
        transform: translateX(-50%);
        z-index: -1;
        overflow: hidden;
        background: var(--paper);
        /* dégradé de fin : l'image se fond dans le fond de la page */
        -webkit-mask-image: linear-gradient(
          to bottom,
          #000 0%,
          #000 45%,
          rgb(0 0 0 / 55%) 75%,
          transparent 100%
        );
        mask-image: linear-gradient(
          to bottom,
          #000 0%,
          #000 45%,
          rgb(0 0 0 / 55%) 75%,
          transparent 100%
        );
      }
      .hero-bg-img {
        position: absolute;
        inset: -28px; /* cache les bords adoucis par le flou */
        width: calc(100% + 56px);
        height: calc(100% + 56px);
        max-width: none;
        object-fit: cover;
        filter: blur(7px) saturate(0.9);
      }
      .hero-bg-overlay {
        position: absolute;
        inset: 0;
        /* voile clair pour garder le texte lisible */
        background: linear-gradient(
          to bottom,
          rgb(248 246 239 / 62%) 0%,
          rgb(248 246 239 / 74%) 100%
        );
      }

      /* ── Gallery slider ──────────────────────────────────────── */
      .gallery-section {
        background: var(--surface-soft);
        overflow: hidden;
      }
      .gallery-header {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px 6%;
        align-items: end;
        margin-bottom: var(--space-block);
      }
      .gallery-title {
        margin-top: 10px;
      }
      .gallery-lead {
        color: var(--ink-muted);
        line-height: 1.7;
      }

      .slider-track-wrap {
        overflow: hidden;
        margin-bottom: 8px;
        /* pause on hover */
        &:hover .slider-track {
          animation-play-state: paused;
        }
      }

      .slider-track {
        display: flex;
        gap: 8px;
        width: max-content;
        will-change: transform;
      }

      /* LTR: scroll left */
      .track-ltr {
        animation: slide-ltr 40s linear infinite;
      }
      /* RTL: scroll right */
      .track-rtl {
        animation: slide-rtl 36s linear infinite;
      }

      .slider-cell {
        position: relative;
        width: 320px;
        height: 220px;
        flex-shrink: 0;
        overflow: hidden;
        margin: 0;
        background: var(--line);

        img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
          transition: transform 0.5s ease;
        }

        figcaption {
          position: absolute;
          inset-inline-start: 0;
          inset-block-end: 0;
          width: 100%;
          padding: 28px 14px 12px;
          background: linear-gradient(
            to top,
            rgb(25 64 60 / 75%) 0%,
            transparent 100%
          );
          opacity: 0;
          transition: opacity 0.3s ease;
        }

        &:hover img {
          transform: scale(1.05);
        }
        &:hover figcaption {
          opacity: 1;
        }
      }

      .gallery-tag {
        display: inline-block;
        padding: 4px 10px;
        background: var(--brand-coral);
        color: #fff9ef;
        font-size: 0.62rem;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }

      @keyframes slide-ltr {
        0% {
          transform: translateX(0);
        }
        100% {
          transform: translateX(-50%);
        }
      }
      @keyframes slide-rtl {
        0% {
          transform: translateX(-50%);
        }
        100% {
          transform: translateX(0);
        }
      }

      /* ── Video wall (plein écran, sans espace entre les vidéos) ── */
      .video-section {
        background: var(--paper);
        border-top: 1px solid var(--line);
      }
      .video-head {
        padding-block: clamp(48px, 7vw, 96px) clamp(28px, 4vw, 48px);
      }
      .video-header {
        max-width: 680px;
        h2 {
          margin: 8px 0 12px;
        }
      }
      .video-lead {
        color: var(--ink-muted);
        line-height: 1.7;
      }

      .video-wall {
        display: flex;
        gap: 0px;
        width: min(100% - 0px);
        margin-inline: auto;
        margin-bottom: clamp(48px, 6vw, 88px);
        height: clamp(300px, 52svh, 520px);
        background: transparent;
      }

      .video-panel {
        position: relative;
        overflow: hidden;
        isolation: isolate;
        flex: 1 1 0;
        min-width: 0;
        transition: flex-grow 0.6s cubic-bezier(0.22, 0.61, 0.36, 1);
        background: linear-gradient(160deg, var(--brand-teal), #0b1f1d);

        /* dégradé de lisibilité : bas pour le texte, léger voile en haut */
        &::after {
          content: '';
          position: absolute;
          inset: 0;
          z-index: 1;
          pointer-events: none;
          background:
            linear-gradient(
              to top,
              rgb(9 26 24 / 82%) 0%,
              rgb(9 26 24 / 28%) 42%,
              transparent 70%
            ),
            linear-gradient(to bottom, rgb(9 26 24 / 35%), transparent 22%);
        }
        &.is-focus::after {
          display: none;
        }
      }

      .video-media,
      .video-preview {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        transition: opacity 0.4s ease;
      }
      /* la vidéo en lecture s'élargit, les autres se réduisent */
      .video-wall:has(.is-focus) .video-panel {
        flex-grow: 0.6;
      }
      .video-wall:has(.is-focus) .video-panel.is-focus {
        flex-grow: 2.6;
      }
      /* au survol du mur, les autres vidéos s'atténuent */
      .video-wall:hover .video-panel:not(:hover):not(.is-focus) {
        .video-media,
        .video-preview {
          opacity: 0.55;
        }
      }
      /* fichier local en lecture : image entière, commandes accessibles */
      .video-panel.is-focus video.video-media {
        z-index: 2;
        object-fit: contain;
        background: #000;
      }

      /* Aperçu YouTube « cover » : l'iframe remplit le panneau en rognant */
      .video-preview {
        container-type: size;
        overflow: hidden;
        pointer-events: none;
        iframe {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 100%;
          height: 100%;
          width: max(100cqw, 177.78cqh);
          height: max(100cqh, 56.25cqw);
          border: 0;
          transform: translate(-50%, -50%);
          animation: video-in 0.7s ease 1.2s both;
        }
      }
      @keyframes video-in {
        from {
          opacity: 0;
        }
      }

      .video-hit {
        position: absolute;
        inset: 0;
        z-index: 2;
        display: grid;
        place-items: center;
        padding: 0;
        border: 0;
        background: transparent;
        cursor: pointer;
      }
      .video-play-ring {
        display: grid;
        place-items: center;
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background: rgb(25 64 60 / 55%);
        backdrop-filter: blur(6px);
        color: #fff9ef;
        opacity: 0.9;
        transition:
          background 0.25s ease,
          transform 0.25s ease,
          opacity 0.25s ease;
        svg {
          width: 48px;
          height: 48px;
        }
      }
      .video-hit:hover .video-play-ring,
      .video-hit:focus-visible .video-play-ring {
        opacity: 1;
        background: var(--brand-coral);
      }

      .video-frame {
        position: absolute;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100%;
        border: 0;
        background: #000;
      }
      .video-stop {
        position: absolute;
        inset-block-start: 12px;
        inset-inline-end: 12px;
        z-index: 3;
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border: 0;
        border-radius: 50%;
        background: rgb(9 26 24 / 72%);
        color: #fff9ef;
        cursor: pointer;
        transition: background 0.2s ease;
        svg {
          width: 12px;
          height: 12px;
        }
        &:hover {
          background: var(--brand-coral);
        }
      }

      .video-meta {
        position: absolute;
        inset-inline: 0;
        inset-block-end: 0;
        z-index: 3;
        padding: 56px clamp(18px, 2.4vw, 32px) clamp(20px, 2.6vw, 34px);
        color: #fff9ef;
        pointer-events: none;
      }
      .video-panel.is-focus .video-meta {
        display: none;
      }
      .video-index {
        color: var(--brand-coral);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.2em;
      }
      .video-meta h3 {
        margin: 10px 0 6px;
        color: #fff9ef;
        font-size: clamp(1rem, 1.5vw, 1.35rem);
        line-height: 1.25;
      }
      .video-meta p {
        max-width: 36ch;
        margin: 0;
        color: rgb(255 249 239 / 78%);
        font-size: 0.85rem;
        line-height: 1.6;
      }

      /* ── Responsive ──────────────────────────────────────────── */
      @media (max-width: 1024px) {
        .gallery-header {
          grid-template-columns: 1fr;
        }
      }
      @media (min-width: 761px) and (max-width: 1024px) {
        .video-wall {
          height: clamp(260px, 40svh, 400px);
        }
      }
      @media (max-width: 760px) {
        .slider-cell {
          width: 240px;
          height: 170px;
        }
        .video-wall {
          flex-direction: column;
          width: calc(100% - 32px);
          height: auto;
          gap: 4px;
        }
        .video-panel,
        .video-wall:has(.is-focus) .video-panel {
          flex: none;
          aspect-ratio: 16 / 10;
        }
        .video-play-ring {
          width: 54px;
          height: 54px;
        }
      }
      @media (max-width: 480px) {
        .slider-cell {
          width: 190px;
          height: 140px;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .slider-track,
        .video-preview iframe {
          animation: none !important;
        }
        .video-media,
        .video-preview {
          transition: none;
        }
      }

      /* ── Stats band ────────────────────────────────────────── */
      .stats-band {
        background: var(--brand-teal);
        padding-block: clamp(24px, 3.5vw, 40px);
        border-top: 3px solid var(--brand-coral);
      }
      .stats-band-inner {
        display: grid;
        grid-template-columns: auto 1px 1fr;
        gap: 0 clamp(24px, 4vw, 56px);
        align-items: center;
      }
      .stats-brand-col {
        display: flex;
        align-items: center;
        gap: 16px;
      }
      .stats-logo {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        object-fit: cover;
        border: 2px solid var(--brand-coral);
        flex-shrink: 0;
      }
      .stats-brand-text {
        display: grid;
        gap: 4px;
        strong {
          color: #e9e7d9;
          font-size: 0.82rem;
          font-weight: 700;
          letter-spacing: 0.12em;
        }
        span {
          color: rgb(233 231 217 / 55%);
          font:
            italic 0.72rem Georgia,
            serif;
        }
      }
      .stats-divider {
        width: 1px;
        height: 48px;
        background: rgb(233 231 217 / 18%);
      }
      .stats-numbers {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); /* jusqu'à 5 sur une ligne */
        gap: 0;
      }
      .stat-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 8px 12px;
        text-align: center;
        position: relative;
        &::after {
          content: '';
          position: absolute;
          inset-inline-end: 0;
          top: 20%;
          height: 60%;
          width: 1px;
          background: rgb(233 231 217 / 14%);
        }
        &:last-child::after {
          display: none;
        }
      }
      .stat-value {
        font: 400 clamp(1.8rem, 3.2vw, 2.7rem)/1 var(--font-display);
        color: #e9e7d9;
        letter-spacing: -0.03em;
      }
      .stat-label {
        color: rgb(233 231 217 / 58%);
        font-size: 0.7rem;
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        max-width: 110px;
        line-height: 1.4;
      }

      /* ── Reviews (layout compact : avis en vedette + sélecteur) ── */
      .reviews-section {
        position: relative;
        padding-block: clamp(28px, 3.6vw, 44px);
        background: var(--paper);
        border-bottom: 1px solid var(--line-soft);
      }
      .reviews-inner {
        position: relative;
        display: grid;
        gap: clamp(14px, 2vw, 20px);
      }
      .reviews-header {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px 24px;
        flex-wrap: wrap;
      }
      .reviews-eyebrow {
        margin-bottom: 6px;
      }
      .reviews-title {
        font-size: clamp(1.35rem, 2.2vw, 1.85rem);
        margin: 0 0 6px;
        line-height: 1.12;
      }
      .reviews-lead {
        max-width: 56ch;
        margin: 0;
        color: var(--ink-muted);
        font-size: 0.82rem;
        line-height: 1.55;
      }
      .reviews-aggregate {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 12px;
        background: var(--surface);
        border: 1px solid var(--line);
        border-inline-start: 3px solid #e8a030;
      }
      .agg-score {
        font: 400 1.5rem/1 var(--font-display);
        color: var(--brand-teal);
      }
      .agg-meta {
        display: grid;
        gap: 1px;
      }
      .agg-stars {
        display: flex;
        gap: 1px;
        font-size: 0.7rem;
      }
      .agg-count {
        color: var(--ink-muted);
        font-size: 0.7rem;
      }

      .reviews-main {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
        gap: 12px;
        align-items: stretch;
      }
      .review-featured-wrap {
        display: grid;
        min-width: 0;
      }

      /* Avis en vedette */
      .review-featured {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: clamp(14px, 1.8vw, 20px);
        background: linear-gradient(
          135deg,
          var(--brand-teal) 0%,
          var(--brand-teal-mid) 100%
        );
        border: 1px solid var(--brand-teal);
        border-inline-start: 3px solid var(--brand-coral);
        box-shadow: var(--shadow-soft);
        overflow: hidden;
        animation: review-swap 0.3s ease both;
        &::after {
          content: '“';
          position: absolute;
          inset-block-end: -22px;
          inset-inline-end: 14px;
          font: 400 6.5rem/1 var(--font-display);
          color: rgb(233 231 217 / 7%);
          pointer-events: none;
        }
      }
      @keyframes review-swap {
        from {
          opacity: 0;
          transform: translateY(6px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      .review-head {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .review-avatar-wrap {
        position: relative;
        flex-shrink: 0;
      }
      .review-avatar {
        display: block;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        object-fit: cover;
      }
      .review-featured .review-avatar {
        box-shadow:
          0 0 0 2px var(--brand-teal),
          0 0 0 3px var(--brand-coral-lt);
      }
      .review-flag {
        position: absolute;
        inset-block-end: -3px;
        inset-inline-end: -3px;
        display: grid;
        place-items: center;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--surface);
        box-shadow: 0 1px 3px rgb(25 64 60 / 25%);
        font-size: 0.6rem;
        line-height: 1;
      }
      .review-author-info {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 1px;
        strong {
          color: #e9e7d9;
          font-size: 0.9rem;
          font-weight: 700;
        }
      }
      .review-country {
        color: rgb(233 231 217 / 65%);
        font-size: 0.72rem;
      }
      .review-stars {
        display: flex;
        gap: 1px;
      }
      .star {
        font-size: 0.78rem;
        color: rgb(233 231 217 / 25%);
        &.filled {
          color: #e8a030;
        }
      }
      .agg-stars .star {
        font-size: inherit;
      }
      .review-text {
        flex: 1;
        margin: 0;
        position: relative;
        z-index: 1;
        p {
          max-width: 62ch;
          margin: 0;
          color: #e9e7d9;
          font-size: 0.92rem;
          line-height: 1.65;
        }
      }
      .review-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 8px;
        border-top: 1px solid rgb(233 231 217 / 16%);
        position: relative;
        z-index: 1;
      }
      .review-service-badge {
        padding: 2px 9px;
        background: rgb(233 231 217 / 10%);
        border: 1px solid rgb(233 231 217 / 22%);
        color: var(--brand-coral-lt);
        font-size: 0.72rem;
        font-weight: 600;
        white-space: nowrap;
      }
      .review-counter {
        color: rgb(233 231 217 / 55%);
        font-size: 0.72rem;
        font-variant-numeric: tabular-nums;
      }

      /* Sélecteur compact */
      .review-tabs {
        display: grid;
        grid-auto-rows: 1fr;
        gap: 6px;
        min-width: 0;
      }
      .review-tab {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
        padding: 6px 10px;
        font: inherit;
        text-align: start;
        color: inherit;
        background: var(--surface);
        border: 1px solid var(--line);
        border-inline-start: 3px solid transparent;
        cursor: pointer;
        transition:
          background 0.2s ease,
          border-color 0.2s ease;
        .review-avatar {
          width: 30px;
          height: 30px;
          box-shadow: 0 0 0 1px var(--line);
        }
        .review-flag {
          width: 14px;
          height: 14px;
          font-size: 0.52rem;
        }
        &:hover {
          border-color: var(--brand-teal);
        }
        &:focus-visible {
          outline: 2px solid var(--brand-coral);
          outline-offset: 2px;
        }
        &.is-active {
          background: var(--surface-soft);
          border-color: var(--brand-teal);
          border-inline-start-color: var(--brand-coral);
          cursor: default;
        }
      }
      .review-tab-info {
        display: grid;
        gap: 1px;
        min-width: 0;
        strong {
          color: var(--brand-teal);
          font-size: 0.8rem;
          font-weight: 700;
        }
        span {
          color: var(--ink-muted);
          font-size: 0.7rem;
        }
        strong,
        span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
      .review-tab-rating {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        color: var(--ink-muted);
        font-size: 0.74rem;
        font-weight: 700;
        i {
          color: #e8a030;
          font-style: normal;
        }
      }

      @media (max-width: 1024px) {
        .stats-band-inner {
          grid-template-columns: 1fr;
          gap: 24px;
        }
        .stats-divider {
          display: none;
        }
        .stats-brand-col {
          justify-content: center;
        }
      }
      @media (max-width: 900px) {
        .stats-numbers {
          grid-template-columns: repeat(2, 1fr);
        }
        .reviews-main {
          grid-template-columns: 1fr;
        }
        .review-tabs {
          display: flex;
          overflow-x: auto;
          scroll-snap-type: x proximity;
          padding-bottom: 4px;
        }
        .review-tab {
          flex: 0 0 min(230px, 72%);
          scroll-snap-align: start;
        }
      }
      @media (max-width: 600px) {
        .review-head {
          flex-wrap: wrap;
        }
        .review-stars {
          order: 3;
          flex-basis: 100%;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .review-featured {
          animation: none;
        }
      }
    `,
  ],
})
export class HomePageComponent implements AfterViewInit, OnDestroy {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly observers: IntersectionObserver[] = [];
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly featuredServices = FEATURED_SERVICES;
  readonly steps = [1, 2, 3];
  readonly activeVideo = signal<string | null>(null);
  /** Passe à true quand le mur de vidéos entre dans l'écran (déclenche les aperçus). */
  readonly wallVisible = signal(false);
  readonly reduceMotion =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  @ViewChild('videoWall') private videoWall?: ElementRef<HTMLElement>;

  /* ── Hero background image (remplacez l'URL par votre photo) ─── */
  readonly heroImage = signal(DEFAULT_IMG);

  private readonly content = inject(HomeContentService);
  readonly defaultImg = DEFAULT_IMG;
  readonly brokenVideos = signal<ReadonlySet<string>>(new Set());
  /** /?apercu=1 : affiche le brouillon au lieu de la version publiée. */
  readonly preview = inject(ActivatedRoute).snapshot.queryParamMap.get('apercu') === '1';

  constructor(readonly i18n: I18nService) {
    if (this.isBrowser) {
      // en cas d'échec de l'API, les sections concernées restent masquées
      (this.preview ? this.content.preview() : this.content.load()).pipe(takeUntilDestroyed()).subscribe({
        next: (data) => this.apply(data),
        error: (e) => console.error('Contenu accueil indisponible', e),
      });
    }
  }

  /** La page affiche uniquement ce que renvoie l’API. */
  private apply({ media, stats, reviews }: HomeContent): void {
    const of = (section: string) => media.filter((m) => m.section === section);
    const gallery = (section: string) =>
      of(section).map((m) => ({ src: m.url ?? DEFAULT_IMG, alt: m.title, tag: m.caption }));

    const hero = of('hero')[0]?.url;
    this.heroImage.set(hero ?? DEFAULT_IMG);
    this.row1.set(gallery('gallery1'));
    this.row2.set(gallery('gallery2'));
    this.videoItems.set(
        of('video').map((m) => ({
          id: m.youtubeId ?? m.id,
          title: m.title,
          caption: m.caption,
          thumb: m.youtubeId ? `https://img.youtube.com/vi/${m.youtubeId}/maxresdefault.jpg` : DEFAULT_IMG,
          src: m.url ?? undefined,
        })),
    );
    this.stats.set(stats);
    this.reviews.set(reviews.items);
    this.reviewAverage.set(reviews.average);
    this.reviewTotal.set(reviews.total);
    this.selectedIndex.set(0);
  }

  markBroken(id: string): void {
    this.brokenVideos.update((set) => new Set(set).add(id));
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    if (typeof IntersectionObserver === 'undefined') {
      if (!this.reduceMotion) this.wallVisible.set(true);
      // sans observateur, les sections resteraient masquées
      this.revealElements().forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const wall = this.videoWall?.nativeElement;
    if (wall && !this.reduceMotion) {
      const wallObs = new IntersectionObserver(
        ([entry], o) => {
          if (entry.isIntersecting) {
            this.wallVisible.set(true);
            o.disconnect();
          }
        },
        { threshold: 0.2 },
      );
      wallObs.observe(wall);
      this.observers.push(wallObs);
    }
    const obs = new IntersectionObserver(
      (entries) => entries.forEach(e => {
        if (e.isIntersecting) {
          (e.target as HTMLElement).classList.add('is-visible');
          obs.unobserve(e.target);
        }
      }),
      { threshold: 0.1 }
    );
    this.revealElements().forEach((el) => obs.observe(el));
    this.observers.push(obs);
  }

  ngOnDestroy(): void {
    this.observers.forEach((o) => o.disconnect());
  }

  /** Uniquement les sections de cette page. */
  private revealElements(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.reveal'));
  }

  /* ── Gallery rows — each array is duplicated for seamless loop ── */
  readonly row1 = signal<GalleryItem[]>([]);
  readonly row2 = signal<GalleryItem[]>([]);

  /* Duplicate each row so the seamless loop works */
  readonly sliderRow1Double = computed(() => [...this.row1(), ...this.row1()]);
  readonly sliderRow2Double = computed(() => [...this.row2(), ...this.row2()]);

  /* ── Videos ─────────────────────────────────────────────────── */
  readonly videoItems = signal<VideoItem[]>([]);

  /** Aperçu muet, en boucle, sans commandes. */
  previewUrl(id: string): string {
    return (
      `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}` +
      '&controls=0&modestbranding=1&playsinline=1&rel=0&disablekb=1&iv_load_policy=3'
    );
  }

  /** Lecture complète : son + commandes. */
  focusUrl(id: string): string {
    return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  }

  /** `player` : uniquement pour un fichier local (YouTube passe par son iframe). */
  playVideo(id: string, player?: HTMLVideoElement): void {
    this.resetPlayers();
    this.activeVideo.set(id);
    if (!player) return;
    // lancé dans le clic : le navigateur autorise alors le son
    player.muted = false;
    player.currentTime = 0;
    void player.play();
  }

  stopVideo(): void {
    this.resetPlayers();
    this.activeVideo.set(null);
  }

  /** Les fichiers locaux redeviennent des aperçus muets. */
  private resetPlayers(): void {
    this.videoWall?.nativeElement.querySelectorAll('video').forEach((v) => {
      v.muted = true;
      if (this.reduceMotion) v.pause();
      else void v.play().catch(() => undefined);
    });
  }

  /** maxresdefault n'existe pas toujours : repli sur hqdefault. */
  fixThumb(event: Event, id: string): void {
    const img = event.target as HTMLImageElement;
    const fallback = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
    const broken = event.type === 'error' || img.naturalWidth <= 120;
    if (!broken) return;
    if (img.getAttribute('src') !== fallback && img.getAttribute('src') !== DEFAULT_IMG) img.src = fallback;
    else if (event.type === 'error') img.src = DEFAULT_IMG;
  }

  t(key: string, params?: Record<string, string | number>): string {
    return translate(this.i18n, key, params);
  }

  starsArray(rating: number): boolean[] {
    return Array.from({ length: 5 }, (_, i) => i < rating);
  }

  readonly stats = signal<Stat[]>([]);

  readonly reviews = signal<Review[]>([]);
  readonly reviewAverage = signal(0);
  readonly reviewTotal = signal(0);

  /* ── Avis sélectionné (affiché en grand à côté du sélecteur) ───── */
  readonly selectedIndex = signal(0);

  readonly selectedReview = computed(() => this.reviews()[this.selectedIndex()]);

  selectReview(index: number): void {
    this.selectedIndex.set(index);
  }
}