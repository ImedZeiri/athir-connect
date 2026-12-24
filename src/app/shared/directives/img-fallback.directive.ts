import { AfterViewInit, Directive, ElementRef, HostListener, inject, Input } from '@angular/core';

export const DEFAULT_IMG = 'assets/img/default.svg';

/** Remplace l'image par défaut si le chargement échoue (URL S3 expirée, fichier supprimé…). */
@Directive({ selector: 'img[appImgFallback]', standalone: true })
export class ImgFallbackDirective implements AfterViewInit {
  private readonly img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  @Input() appImgFallback = '';

  ngAfterViewInit(): void {
    // erreur survenue avant l'écoute (SSR / hydratation)
    if (this.img.complete && this.img.getAttribute('src') && !this.img.naturalWidth) this.onError();
  }

  @HostListener('error')
  onError(): void {
    const fallback = this.appImgFallback || DEFAULT_IMG;
    if (this.img.getAttribute('src') !== fallback) this.img.src = fallback;
  }
}
