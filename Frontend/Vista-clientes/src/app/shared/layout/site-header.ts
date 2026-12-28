import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IconComponent } from '../icon/icon';
import { AssetUrlPipe } from '../../core/pipes/asset-url.pipe';
import { CartService } from '../../core/services/cart.service';
import { CatalogService } from '../../core/services/catalog.service';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { CategoryDto } from '../../core/models/category';

interface MenuOrigin {
  x: string;
  y: string;
}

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
  private readonly a11y = inject(AccessibilityService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private collectionsCloseTimer: number | null = null;
  private badgePulseTimer: number | null = null;
  private menuFocusTimer: number | null = null;
  private logoBounceTimer: number | null = null;

  readonly logoBounce = signal(false);

  readonly categories = signal<CategoryDto[]>([]);
  readonly currentUrl = signal(this.router.url);

  readonly logoUrl = computed(() => this.catalog.settings()?.logo_url?.trim() || null);
  readonly businessName = computed(
    () => this.catalog.settings()?.business_name?.trim() || ''
  );
  readonly brandLines = computed(() => {
    const name = this.businessName();
    if (!name) return { top: '', bottom: '' };
    const words = name.toUpperCase().split(/\s+/).filter(Boolean);
    if (words.length === 1) return { top: words[0], bottom: '' };
    return {
      top: words.slice(0, -1).join(' '),
      bottom: words[words.length - 1],
    };
  });

  readonly menuOpen = signal(false);
  readonly collectionsOpen = signal(false);
  readonly mobileCollectionsOpen = signal(false);
  readonly scrolled = signal(false);
  readonly menuOrigin = signal<MenuOrigin>({ x: 'calc(100% - 44px)', y: '32px' });
  readonly dropdownOrigin = signal<MenuOrigin>({ x: '50%', y: '-8px' });

  readonly cartCount = this.cart.count;
  readonly badgePulse = signal(false);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearCollectionsTimer();
      if (this.badgePulseTimer !== null) window.clearTimeout(this.badgePulseTimer);
      if (this.menuFocusTimer !== null) window.clearTimeout(this.menuFocusTimer);
      if (this.logoBounceTimer !== null) window.clearTimeout(this.logoBounceTimer);
      document.body.classList.remove('nav-menu-open');
    });

    effect(() => {
      const count = this.cartCount();
      if (count <= 0) return;
      this.badgePulse.set(false);
      queueMicrotask(() => {
        this.badgePulse.set(true);
        if (this.badgePulseTimer !== null) window.clearTimeout(this.badgePulseTimer);
        this.badgePulseTimer = window.setTimeout(() => {
          this.badgePulse.set(false);
          this.badgePulseTimer = null;
        }, 320);
      });
    });

    this.catalog
      .getCategories()
      .pipe(takeUntilDestroyed())
      .subscribe((cats) => this.categories.set(cats));

    this.router.events.pipe(takeUntilDestroyed()).subscribe(() => {
      this.currentUrl.set(this.router.url);
      this.collectionsOpen.set(false);
      this.closeMenu(false);
    });
  }

  protected onLogoClick(): void {
    if (this.logoBounceTimer !== null) {
      window.clearTimeout(this.logoBounceTimer);
      return;
    }
    this.logoBounce.set(true);
    this.logoBounceTimer = window.setTimeout(() => {
      this.logoBounce.set(false);
      this.logoBounceTimer = null;
    }, 680);
  }

  // Histéresis: el header solo se encoge/expande al cruzar umbrales separados.
  // Así el cambio de altura del header (que desplaza el documento) no realimenta
  // el scroll anchoring y no provoca un rebote/parpadeo continuo cerca del tope.
  private static readonly SCROLL_SHRINK_AT = 28;
  private static readonly SCROLL_EXPAND_AT = 4;

  @HostListener('window:scroll')
  protected onScroll(): void {
    const y = window.scrollY ?? 0;
    const scrolled = this.scrolled();
    if (!scrolled && y > SiteHeaderComponent.SCROLL_SHRINK_AT) {
      this.scrolled.set(true);
    } else if (scrolled && y < SiteHeaderComponent.SCROLL_EXPAND_AT) {
      this.scrolled.set(false);
    }
  }

  /** Cierra el dropdown de colecciones si se hace clic fuera de él. */
  @HostListener('document:click', ['$event'])
  protected onClickOutside(event: MouseEvent): void {
    const el = event.target as HTMLElement | null;
    if (this.collectionsOpen() && !el?.closest('.site-header__collections')) {
      this.collectionsOpen.set(false);
    }
  }

  /** Escape cierra el menú móvil o el desplegable y devuelve el foco al botón. */
  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.a11y.panelOpen()) return;

    if (this.collectionsOpen()) {
      this.collectionsOpen.set(false);
      this.collectionsTriggerElement()?.focus();
      return;
    }

    if (this.menuOpen()) {
      this.closeMenu(true);
    }
  }

  @HostListener('window:resize')
  protected onResize(): void {
    if (window.innerWidth > 900 && this.menuOpen()) {
      this.closeMenu(false);
    }
  }

  protected goToCategory(category: CategoryDto): void {
    this.collectionsOpen.set(false);
    this.mobileCollectionsOpen.set(false);
    this.closeMenu(false);
    void this.router.navigate(['/productos'], { queryParams: { cat: category.id } });
  }

  protected toggleMenu(event?: Event): void {
    if (this.menuOpen()) {
      this.closeMenu(true);
      return;
    }

    const trigger = this.menuTriggerElement();
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      this.menuOrigin.set({
        x: `${Math.round(rect.left + rect.width / 2)}px`,
        y: `${Math.round(rect.top + rect.height / 2)}px`
      });
    }

    this.collectionsOpen.set(false);
    this.menuOpen.set(true);
    this.syncBodyLock();

    if (this.menuFocusTimer !== null) window.clearTimeout(this.menuFocusTimer);
    this.menuFocusTimer = window.setTimeout(() => {
      this.menuFocusTimer = null;
      this.host.nativeElement
        .querySelector<HTMLElement>('.mobile-menu__close')
        ?.focus({ preventScroll: true });
    }, 60);
  }

  protected closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;

    this.menuOpen.set(false);
    this.mobileCollectionsOpen.set(false);
    this.syncBodyLock();

    if (this.menuFocusTimer !== null) {
      window.clearTimeout(this.menuFocusTimer);
      this.menuFocusTimer = null;
    }

    if (restoreFocus) {
      window.requestAnimationFrame(() => this.menuTriggerElement()?.focus({ preventScroll: true }));
    }
  }

  protected toggleCollections(event?: Event): void {
    this.clearCollectionsTimer();
    const next = !this.collectionsOpen();
    if (next) {
      this.collectionsOpen.set(true);
      this.positionDropdown(this.collectionsTriggerElement(event));
    } else {
      this.collectionsOpen.set(false);
    }
  }

  /** Cierra el dropdown al tabular fuera del bloque de colecciones. */
  protected onCollectionsFocusOut(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (!next || !host.contains(next)) {
      this.clearCollectionsTimer();
      this.collectionsCloseTimer = window.setTimeout(() => {
        this.collectionsCloseTimer = null;
        this.collectionsOpen.set(false);
      }, 120);
    }
  }

  protected toggleMobileCollections(): void {
    this.mobileCollectionsOpen.update((open) => !open);
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;

    const panel = event.currentTarget as HTMLElement;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
    ).filter((element) => !element.closest('[inert]') && element.offsetParent !== null);

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected openCart(): void {
    this.collectionsOpen.set(false);
    this.closeMenu(false);
    this.cart.open();
  }

  protected openAccessibility(event: Event): void {
    const trigger = event.currentTarget as HTMLElement | null;
    this.collectionsOpen.set(false);
    this.closeMenu(false);
    this.a11y.openPanel(trigger);
  }

  protected openAccessibilityFromMenu(): void {
    const trigger = this.menuTriggerElement();
    this.closeMenu(false);
    this.a11y.openPanel(trigger);
  }

  private menuTriggerElement(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>('.site-header__menu-btn');
  }

  private collectionsTriggerElement(event?: Event): HTMLElement | null {
    return (
      (event?.currentTarget as HTMLElement | null) ??
      this.host.nativeElement.querySelector<HTMLElement>('.site-header__collections-btn')
    );
  }

  /**
   * Calcula el origen del desplegable justo en el botón que lo abrió para que
   * la animación nazca visualmente desde ese punto.
   */
  private positionDropdown(trigger: HTMLElement | null): void {
    if (!trigger) return;

    const wrapper = trigger.closest('.site-header__collections') as HTMLElement | null;
    if (!wrapper) return;

    // Geometría conocida del panel (position: absolute; left: 50%; translateX(-50%);
    // top: calc(100% + 12px)), así el origen queda listo antes de que se pinte.
    const triggerRect = trigger.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    const panelWidth = Math.min(450, window.innerWidth - 48);
    const panelLeft = wrapperRect.left + wrapperRect.width / 2 - panelWidth / 2;
    const panelTop = wrapperRect.bottom + 12;

    this.dropdownOrigin.set({
      x: `${Math.round(triggerRect.left + triggerRect.width / 2 - panelLeft)}px`,
      y: `${Math.round(triggerRect.top + triggerRect.height / 2 - panelTop)}px`
    });
  }

  private syncBodyLock(): void {
    document.body.classList.toggle('nav-menu-open', this.menuOpen());
  }

  private clearCollectionsTimer(): void {
    if (this.collectionsCloseTimer !== null) {
      window.clearTimeout(this.collectionsCloseTimer);
      this.collectionsCloseTimer = null;
    }
  }
}
