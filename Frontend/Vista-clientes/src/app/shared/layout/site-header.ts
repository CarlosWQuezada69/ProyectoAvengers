import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IconComponent } from '../icon/icon';
import { AssetUrlPipe } from '../../core/pipes/asset-url.pipe';
import { CartService } from '../../core/services/cart.service';
import { CatalogService } from '../../core/services/catalog.service';
import { CategoryDto } from '../../core/models/category';

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [IconComponent, RouterLink, RouterLinkActive, AssetUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site-header.html',
  styleUrls: ['./site-header.scss']
})
export class SiteHeaderComponent {
  private readonly router = inject(Router);
  private readonly cart = inject(CartService);
  private readonly catalog = inject(CatalogService);
  private readonly destroyRef = inject(DestroyRef);

  private collectionsCloseTimer: number | null = null;

  readonly categories = signal<CategoryDto[]>([]);
  readonly currentUrl = signal(this.router.url);

  readonly logoUrl = computed(() => this.catalog.settings()?.logo_url?.trim() || null);
  readonly businessName = computed(
    () => this.catalog.settings()?.business_name?.trim() || 'THE AVENGERS JOYERIA'
  );

  readonly menuOpen = signal(false);
  readonly collectionsOpen = signal(false);
  readonly mobileCollectionsOpen = signal(false);
  readonly scrolled = signal(false);

  readonly cartCount = this.cart.count;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearCollectionsTimer());

    this.catalog
      .getCategories()
      .pipe(takeUntilDestroyed())
      .subscribe((cats) => this.categories.set(cats));

    this.router.events.pipe(takeUntilDestroyed()).subscribe(() => {
      this.currentUrl.set(this.router.url);
      this.menuOpen.set(false);
      this.collectionsOpen.set(false);
    });
  }

  @HostListener('window:scroll')
  protected onScroll(): void {
    this.scrolled.set((window.scrollY ?? 0) > 8);
  }

  /** Cierra el dropdown de colecciones si se hace clic fuera de él. */
  @HostListener('document:click', ['$event'])
  protected onClickOutside(event: MouseEvent): void {
    const el = event.target as HTMLElement;
    if (this.collectionsOpen() && !el.closest('.site-header__collections')) {
      this.collectionsOpen.set(false);
    }
  }

  protected goToCategory(category: CategoryDto): void {
    this.collectionsOpen.set(false);
    this.mobileCollectionsOpen.set(false);
    this.menuOpen.set(false);
    this.router.navigate(['/productos'], { queryParams: { cat: category.id } });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected toggleCollections(): void {
    this.clearCollectionsTimer();
    this.collectionsOpen.update((open) => !open);
  }

  /** Abre al instante al entrar con el cursor. */
  protected onCollectionsEnter(): void {
    this.clearCollectionsTimer();
    this.collectionsOpen.set(true);
  }

  /** Cierra con una pequeña espera para poder cruzar del botón al panel. */
  protected onCollectionsLeave(): void {
    this.clearCollectionsTimer();
    this.collectionsCloseTimer = window.setTimeout(() => {
      this.collectionsCloseTimer = null;
      this.collectionsOpen.set(false);
    }, 180);
  }

  /** Cierra el dropdown al tabular fuera del bloque de colecciones. */
  protected onCollectionsFocusOut(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (!next || !host.contains(next)) {
      this.onCollectionsLeave();
    }
  }

  private clearCollectionsTimer(): void {
    if (this.collectionsCloseTimer !== null) {
      window.clearTimeout(this.collectionsCloseTimer);
      this.collectionsCloseTimer = null;
    }
  }

  protected toggleMobileCollections(): void {
    this.mobileCollectionsOpen.update((open) => !open);
  }

  protected openCart(): void {
    this.cart.open();
  }
}