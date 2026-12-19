import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { CartService, CartLine } from '../../core/services/cart.service';
import { CatalogService } from '../../core/services/catalog.service';
import { QuoteService } from '../../core/services/quote.service';
import { buildWhatsAppLink, resolveWhatsAppNumber } from '../../core/utils/whatsapp';
import { formatPrice } from '../../core/utils/format';
import { IconComponent } from '../icon/icon';
import { ProductImageFallbackComponent } from '../components/product-image-fallback/product-image-fallback';

@Component({
  selector: 'app-cart-drawer',
  standalone: true,
  imports: [IconComponent, RouterLink, ProductImageFallbackComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cart-drawer.html',
  styleUrls: ['./cart-drawer.scss']
})
export class CartDrawerComponent {
  private readonly cart = inject(CartService);
  private readonly catalog = inject(CatalogService);
  private readonly quote = inject(QuoteService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private previousFocus: HTMLElement | null = null;
  private focusFrame: number | null = null;

  readonly isOpen = this.cart.isOpen;
  readonly lines = this.cart.items;
  readonly subtotal = computed(() => formatPrice(this.cart.subtotal()));
  readonly isEmpty = computed(() => this.cart.count() === 0);
  readonly whatsappAvailable = computed(
    () => !!resolveWhatsAppNumber(this.catalog.settings())
  );

  protected readonly formatPrice = formatPrice;

  constructor() {
    this.destroyRef.onDestroy(() => {
      document.body.classList.remove('cart-drawer-open');
      if (this.focusFrame !== null) window.cancelAnimationFrame(this.focusFrame);
    });

    effect(() => {
      const open = this.isOpen();
      document.body.classList.toggle('cart-drawer-open', open);

      if (this.focusFrame !== null) window.cancelAnimationFrame(this.focusFrame);

      if (open) {
        const active = document.activeElement;
        if (active instanceof HTMLElement && !this.host.nativeElement.contains(active)) {
          this.previousFocus = active;
        }
        this.focusFrame = window.requestAnimationFrame(() => {
          this.focusFrame = null;
          this.host.nativeElement
            .querySelector<HTMLElement>('.cart-drawer__continue')
            ?.focus({ preventScroll: true });
        });
      } else {
        const target = this.previousFocus;
        this.previousFocus = null;
        if (target?.isConnected) {
          this.focusFrame = window.requestAnimationFrame(() => {
            this.focusFrame = null;
            target.focus({ preventScroll: true });
          });
        }
      }
    });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.isOpen()) this.close();
  }

  protected onDrawerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;

    const panel = this.host.nativeElement.querySelector<HTMLElement>('.cart-drawer');
    if (!panel) return;

    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea')
    ).filter((element) => element.offsetParent !== null);

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected updateQuantity(productId: string, quantity: number): void {
    if (quantity <= 0) {
      this.cart.remove(productId);
      return;
    }
    this.cart.setQuantity(productId, quantity);
  }

  protected remove(productId: string): void {
    this.cart.remove(productId);
  }

  protected clear(): void {
    this.cart.clear();
  }

  protected close(): void {
    this.cart.close();
  }

  protected linePrice(line: { product: { price: number }; quantity: number }): string {
    return formatPrice(line.product.price * line.quantity);
  }

  protected requestQuote(): void {
    const phone = resolveWhatsAppNumber(this.catalog.settings());
    if (!phone) return;

    const message = this.buildQuoteMessage(this.lines(), this.cart.subtotal());
    const link = buildWhatsAppLink(phone, message);
    window.open(link, '_blank', 'noopener');
  }

  protected openQuote(): void {
    this.cart.close();
    this.quote.open();
  }

  private buildQuoteMessage(lines: CartLine[], subtotal: number): string {
    const parts = lines.map(
      (line) =>
        `• ${line.product.name} x${line.quantity} — ${formatPrice(line.product.price * line.quantity)}`
    );
    return [
      'Hola, me gustaría una cotización de los siguientes artículos:',
      '',
      ...parts,
      '',
      `Subtotal: ${formatPrice(subtotal)}`
    ]
      .join('\n')
      .trim();
  }
}
