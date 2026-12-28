import { Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

import { AccessibilityService } from './core/services/accessibility.service';
import { CatalogService } from './core/services/catalog.service';
import { ConsentService } from './core/services/consent.service';
import { SeoService } from './core/services/seo.service';
import { SiteHeaderComponent } from './shared/layout/site-header';
import { SiteFooterComponent } from './shared/layout/site-footer';
import { CartDrawerComponent } from './shared/layout/cart-drawer';
import { ProductMobileBarComponent } from './shared/components/product-mobile-bar/product-mobile-bar';
import { QuoteDialogComponent } from './shared/components/quote-dialog/quote-dialog';
import { WhatsAppFloatComponent } from './shared/components/whatsapp-float/whatsapp-float';
import { AccessibilityPanelComponent } from './shared/components/accessibility-panel/accessibility-panel';
import { CookieBannerComponent } from './shared/components/cookie-banner/cookie-banner';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    SiteHeaderComponent,
    SiteFooterComponent,
    ProductMobileBarComponent,
    CartDrawerComponent,
    QuoteDialogComponent,
    WhatsAppFloatComponent,
    AccessibilityPanelComponent,
    CookieBannerComponent
  ],
  templateUrl: './app.html',
  styleUrls: ['./app.scss']
})
export class App {
  private readonly catalog = inject(CatalogService);
  private readonly seo = inject(SeoService);
  private readonly router = inject(Router);
  private readonly a11y = inject(AccessibilityService);
  protected readonly consent = inject(ConsentService);
  private readonly destroyRef = inject(DestroyRef);

  /** Fallback de transición de página cuando el navegador no soporta View Transitions. */
  readonly routeEntering = signal(false);

  private routeTimer: number | null = null;
  private readonly pressTimers = new WeakMap<HTMLElement, number>();
  private edgeAnimations: Animation[] = [];
  private wasAtTop = true;
  private wasAtBottom = false;
  private suppressEdgeBounceUntil = 0;
  /** Margen para rearmar el rebote de borde tras salir del tope/final. */
  private static readonly EDGE_REARM_MARGIN = 24;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.routeTimer !== null) window.clearTimeout(this.routeTimer);
    });

    this.resetScrollBaseline();

    // Precarga la configuración pública del sitio (branding, contacto, copyright) y aplica SEO
    this.refreshSettings();

    // Desactiva el scroll suave durante la navegación para que la restauración
    // de posición del router (arriba o posición previa) sea inmediata y la
    // galería del producto no quede recortada mientras la página se desplaza.
    this.router.events
      .pipe(
        filter((event): event is NavigationStart => event instanceof NavigationStart),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.seo.resetPage();
        if (typeof document !== 'undefined') {
          document.documentElement.classList.add('route-scroll-reset');
        }
      });

    // Re-sincroniza en cada navegación para reflejar cambios hechos en el panel admin
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        this.refreshSettings();
        this.sendPageView(event.url);
        if (typeof document !== 'undefined') {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              document.documentElement.classList.remove('route-scroll-reset');
            });
          });
        }
        // La navegación restaura el scroll arriba; no debe disparar el rebote de borde.
        this.suppressEdgeBounceUntil = performance.now() + 320;
        window.setTimeout(() => this.resetScrollBaseline(), 0);
        this.playRouteTransition();
      });
  }

  private resetScrollBaseline(): void {
    if (typeof window === 'undefined') return;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const y = window.scrollY;
    this.wasAtTop = y <= 1;
    this.wasAtBottom = maxScroll > 8 && y >= maxScroll - 2;
  }

  /** Rebote sutil de cualquier botón o control pulsado. */
  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (this.a11y.reduceMotion()) return;

    const origin = event.target as Element | null;
    const control = origin?.closest<HTMLElement>(
      'button:not(:disabled), a.btn, .btn, .site-header__action, .site-header__menu-btn, .site-header__nav-link, .qty__btn, .gallery__thumb'
    );
    if (!control || control.classList.contains('no-press-bounce')) return;
    if (control.closest('.site-header__logo')) return;

    const previous = this.pressTimers.get(control);
    if (previous !== undefined) window.clearTimeout(previous);

    control.classList.remove('is-press-bouncing');
    void control.offsetWidth;
    control.classList.add('is-press-bouncing');

    const timer = window.setTimeout(() => {
      control.classList.remove('is-press-bouncing');
      this.pressTimers.delete(control);
    }, 460);
    this.pressTimers.set(control, timer);
  }

  /** Rebote al llegar al final de la página o al volver al inicio. */
  @HostListener('window:scroll')
  protected onWindowScroll(): void {
    const doc = document.documentElement;
    const maxScroll = doc.scrollHeight - window.innerHeight;
    if (maxScroll <= 8) return;

    const y = window.scrollY;
    const atTop = y <= 1;
    const atBottom = y >= maxScroll - 2;

    if (performance.now() < this.suppressEdgeBounceUntil) {
      this.wasAtTop = atTop;
      this.wasAtBottom = atBottom;
      return;
    }

    const margin = App.EDGE_REARM_MARGIN;

    if (atTop && !this.wasAtTop) {
      this.wasAtTop = true;
      this.playEdgeBounce('top');
    } else if (!atTop && y > margin) {
      this.wasAtTop = false;
    }

    if (atBottom && !this.wasAtBottom) {
      this.wasAtBottom = true;
      this.playEdgeBounce('bottom');
    } else if (!atBottom && y < maxScroll - margin) {
      this.wasAtBottom = false;
    }
  }

  private playEdgeBounce(edge: 'top' | 'bottom'): void {
    if (this.a11y.reduceMotion()) return;

    const header = document.querySelector<HTMLElement>('.site-header');
    const main = document.querySelector<HTMLElement>('.app-main');
    const footer = document.querySelector<HTMLElement>('.site-footer');
    if (!main) return;

    this.edgeAnimations.forEach((animation) => animation.cancel());
    this.edgeAnimations = [];

    const framesFor = (distance: number): Keyframe[] => [
      { transform: 'translateY(0)', offset: 0 },
      { transform: `translateY(${distance}px)`, offset: 0.28 },
      { transform: `translateY(${-distance * 0.35}px)`, offset: 0.6 },
      { transform: `translateY(${distance * 0.14}px)`, offset: 0.82 },
      { transform: 'translateY(0)', offset: 1 },
    ];
    const timing: KeyframeAnimationOptions = {
      duration: 620,
      easing: 'ease-out',
    };

    if (edge === 'top') {
      if (header) this.edgeAnimations.push(header.animate(framesFor(7), timing));
      this.edgeAnimations.push(main.animate(framesFor(5), timing));
    } else {
      this.edgeAnimations.push(main.animate(framesFor(-5), timing));
      if (footer) this.edgeAnimations.push(footer.animate(framesFor(-9), timing));
    }
  }

  private playRouteTransition(): void {
    if (typeof document === 'undefined' || 'startViewTransition' in document) return;

    this.routeEntering.set(false);
    window.requestAnimationFrame(() => {
      this.routeEntering.set(true);
      if (this.routeTimer !== null) window.clearTimeout(this.routeTimer);
      this.routeTimer = window.setTimeout(() => {
        this.routeEntering.set(false);
        this.routeTimer = null;
      }, 480);
    });
  }

  private refreshSettings(): void {
    this.catalog.loadSettings().subscribe((settings) => this.seo.apply(settings));
  }

  private sendPageView(url: string): void {
    const path = url.split('#')[0].split('?')[0];
    const segments = path.split('/').filter(Boolean);

    // Solo se envían claves de la lista blanca del backend; rutas desconocidas o legales no generan métricas.
    const page = this.resolveTrackedPage(segments);
    if (page) {
      this.catalog.trackPageView(page).subscribe();
    }
  }

  private resolveTrackedPage(segments: string[]): string | null {
    if (segments.length === 0) return 'home';
    if (segments[0] === 'productos') return segments.length > 1 ? 'product' : 'catalog';
    if (segments[0] === 'acerca' || segments[0] === 'acerca-de') return 'about';
    if (segments[0] === 'aviso-legal' || segments[0] === 'privacidad' || segments[0] === 'cookies') {
      return null;
    }
    return 'not-found';
  }
}
