import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';

import { CatalogService } from '../../core/services/catalog.service';
import { CartService } from '../../core/services/cart.service';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { ProductListDto } from '../../core/models/product';
import { SliderItemDto } from '../../core/models/slider';
import { IconComponent } from '../../shared/icon/icon';
import { ProductCardComponent } from '../../shared/components/product-card/product-card';
import { ProductImageFallbackComponent } from '../../shared/components/product-image-fallback/product-image-fallback';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { SeoService } from '../../core/services/seo.service';

const DEFAULT_SLIDE_DESCRIPTION =
  'Piezas seleccionadas a mano, con certificado de calidad, envío asegurado y garantía de por vida.';

interface HeroSlide {
  id: string;
  kicker: string;
  titleLine1: string;
  titleLine2: string;
  description: string;
  ctaLabel: string;
  imageUrl: string | null;
  productRef: { name: string };
  linkUrl: string | null;
}

const FALLBACK_SLIDES: HeroSlide[] = [
  {
    id: 'fallback-1',
    kicker: 'Oro 18 quilates:',
    titleLine1: 'Anillos de Oro',
    titleLine2: '18 Quilates',
    description: DEFAULT_SLIDE_DESCRIPTION,
    ctaLabel: 'Ver colección',
    imageUrl: null,
    productRef: { name: 'Anillo de Oro 18 Quilates' },
    linkUrl: '/productos'
  },
  {
    id: 'fallback-2',
    kicker: 'Plata 925 esterlina:',
    titleLine1: 'Cadenas y Colgantes',
    titleLine2: 'de Plata',
    description: DEFAULT_SLIDE_DESCRIPTION,
    ctaLabel: 'Ver colección',
    imageUrl: null,
    productRef: { name: 'Cadena de Plata 925' },
    linkUrl: '/productos'
  },
  {
    id: 'fallback-3',
    kicker: 'Certificado de calidad:',
    titleLine1: 'Diamantes',
    titleLine2: 'Eternos',
    description: DEFAULT_SLIDE_DESCRIPTION,
    ctaLabel: 'Ver colección',
    imageUrl: null,
    productRef: { name: 'Anillo de Diamante' },
    linkUrl: '/productos'
  }
];

const FALLBACK_PRODUCTS: ProductListDto[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    sku: 'FALLBACK-CA-001',
    name: 'Colgante Capitán América',
    slug: 'colgante-capitan-america',
    price: 149.99,
    compareAtPrice: null,
    stock: 12,
    categoryName: 'Colecciones',
    isActive: true,
    isFeatured: true,
    taxRate: 0.18,
    primaryImageUrl: null,
    createdAt: new Date().toISOString()
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    sku: 'FALLBACK-AR-002',
    name: 'Anillo Arc Reactor Iron Man',
    slug: 'anillo-arc-reactor-iron-man',
    price: 149.99,
    compareAtPrice: 179.99,
    stock: 8,
    categoryName: 'Colecciones',
    isActive: true,
    isFeatured: true,
    taxRate: 0.18,
    primaryImageUrl: null,
    createdAt: new Date().toISOString()
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    sku: 'FALLBACK-MT-003',
    name: 'Brazalete Martillo Thor',
    slug: 'brazalete-martillo-thor',
    price: 149.99,
    compareAtPrice: null,
    stock: 20,
    categoryName: 'Colecciones',
    isActive: true,
    isFeatured: true,
    taxRate: 0.18,
    primaryImageUrl: null,
    createdAt: new Date().toISOString()
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    sku: 'FALLBACK-GI-004',
    name: 'Colgante Gemas del Infinito',
    slug: 'colgante-gemas-del-infinito',
    price: 149.99,
    compareAtPrice: 189.99,
    stock: 5,
    categoryName: 'Colecciones',
    isActive: true,
    isFeatured: true,
    taxRate: 0.18,
    primaryImageUrl: null,
    createdAt: new Date().toISOString()
  }
];

function toSlide(item: SliderItemDto): HeroSlide {
  const words = item.title.trim().split(/\s+/);
  const line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
  const line2 = words.slice(Math.ceil(words.length / 2)).join(' ');

  return {
    id: item.id,
    kicker: item.subtitle?.trim() || 'Edición limitada:',
    titleLine1: line1 || 'Joyería',
    titleLine2: line2 || 'de Autor',
    description: item.description?.trim() || DEFAULT_SLIDE_DESCRIPTION,
    ctaLabel: item.ctaLabel?.trim() || 'Ver colección',
    imageUrl: item.imageUrl,
    productRef: { name: item.title },
    linkUrl: item.linkUrl
  };
}

const AUTOPLAY_MS = 8000;

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [IconComponent, ProductCardComponent, ProductImageFallbackComponent, RouterLink, DecimalPipe, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrls: ['./home-page.scss']
})
export class HomePageComponent {
  private readonly catalog = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly router = inject(Router);
  private readonly a11y = inject(AccessibilityService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seo = inject(SeoService);

  readonly slides = signal<HeroSlide[]>(FALLBACK_SLIDES);
  readonly current = signal(0);
  readonly paused = signal(false);

  readonly featured = signal<ProductListDto[]>(FALLBACK_PRODUCTS);
  readonly loading = signal(true);

  readonly currentSlide = computed(() => this.slides()[this.current()] ?? this.slides()[0]);

  private get reduceMotion(): boolean {
    return this.a11y.reduceMotion();
  }

  private timerHandle: number | null = null;
  private remaining = AUTOPLAY_MS;
  private startedAt = 0;
  private motionInitialized = false;

  constructor() {
    this.seo.setPage({ path: '/', type: 'website' });
    this.destroyRef.onDestroy(() => this.clearTimer());

    if (!this.reduceMotion) {
      this.scheduleAdvance(AUTOPLAY_MS);
    }

    // Respeta el cambio de preferencia de movimiento sin recargar la página.
    effect(() => {
      const reduce = this.reduceMotion;
      if (!this.motionInitialized) {
        this.motionInitialized = true;
        return;
      }
      if (reduce) {
        this.clearTimer();
        this.paused.set(false);
      } else {
        this.scheduleAdvance(AUTOPLAY_MS);
      }
    });

    this.catalog.getSlider().subscribe((items) => {
      if (items.length > 0) {
        this.slides.set(items.map(toSlide));
        this.current.set(0);
        this.resetAutoplay();
      }
      this.loading.set(false);
    });

    this.catalog.getFeaturedProducts(8).subscribe((products) => {
      if (products.length > 0) {
        this.featured.set(products.slice(0, 8));
      }
      this.loading.set(false);
    });
  }

  /** Pausa el autoplay y el progreso visual mientras el hero tiene foco o el cursor encima. */
  protected pause(): void {
    if (this.paused() || this.reduceMotion) return;

    this.paused.set(true);
    if (this.timerHandle !== null) {
      window.clearTimeout(this.timerHandle);
      this.timerHandle = null;
      this.remaining = Math.max(400, this.remaining - (Date.now() - this.startedAt));
    }
  }

  protected resume(): void {
    if (!this.paused() || this.reduceMotion) return;

    this.paused.set(false);
    this.scheduleAdvance(this.remaining > 0 ? this.remaining : AUTOPLAY_MS);
  }

  protected onFocusOut(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (!next || !host.contains(next)) {
      this.resume();
    }
  }

  protected next(): void {
    this.step(1);
    this.resetAutoplay();
  }

  protected prev(): void {
    this.step(-1);
    this.resetAutoplay();
  }

  protected goTo(slide: HeroSlide): void {
    const index = this.slides().findIndex((s) => s.id === slide.id);
    if (index < 0 || index === this.current()) return;

    this.current.set(index);
    this.resetAutoplay();
  }

  protected ctaHref(slide: HeroSlide): string {
    return slide.linkUrl?.trim() || '/productos';
  }

  protected isExternal(url: string | null): boolean {
    return !!url && /^https?:\/\//i.test(url.trim());
  }

  /** Navega en la SPA para enlaces internos y deja que el navegador abra los externos. */
  protected onNavigate(event: MouseEvent, slide: HeroSlide): void {
    const url = this.ctaHref(slide);
    if (this.isExternal(url)) return;

    event.preventDefault();
    void this.router.navigateByUrl(url);
  }

  protected addToCart(product: ProductListDto): void {
    this.cart.add(product);
  }

  private step(delta: number): void {
    const total = this.slides().length;
    if (total === 0) return;

    this.current.update((index) => (index + delta + total) % total);
  }

  private resetAutoplay(): void {
    if (this.reduceMotion) return;

    if (this.paused()) {
      this.remaining = AUTOPLAY_MS;
      return;
    }

    this.scheduleAdvance(AUTOPLAY_MS);
  }

  private scheduleAdvance(delay: number): void {
    this.clearTimer();
    this.remaining = delay;
    this.startedAt = Date.now();

    this.timerHandle = window.setTimeout(() => {
      this.timerHandle = null;

      // No avanza en pestañas ocultas; retoma al volver.
      if (typeof document !== 'undefined' && document.hidden) {
        this.scheduleAdvance(AUTOPLAY_MS);
        return;
      }

      this.step(1);
      this.scheduleAdvance(AUTOPLAY_MS);
    }, delay);
  }

  private clearTimer(): void {
    if (this.timerHandle !== null) {
      window.clearTimeout(this.timerHandle);
      this.timerHandle = null;
    }
  }
}