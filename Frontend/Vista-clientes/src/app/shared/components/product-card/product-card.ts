import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProductListDto } from '../../../core/models/product';
import { formatDiscountPercent, formatPrice } from '../../../core/utils/format';
import { formatTaxRate, resolveTaxRate } from '../../../core/utils/quote-calc';
import { IconComponent } from '../../icon/icon';
import { ProductImageFallbackComponent } from '../product-image-fallback/product-image-fallback';

const ADDED_FEEDBACK_MS = 1200;
const LOW_STOCK_THRESHOLD = 5;

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [RouterLink, IconComponent, ProductImageFallbackComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-card.html',
  styleUrls: ['./product-card.scss']
})
export class ProductCardComponent {
  private readonly destroyRef = inject(DestroyRef);
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  readonly product = input.required<ProductListDto>();

  readonly addRequested = output<ProductListDto>();

  readonly added = signal(false);

  readonly displayPrice = computed(() => formatPrice(this.product().price));
  readonly displayCompareAt = computed(() =>
    this.product().compareAtPrice ? formatPrice(this.product().compareAtPrice!) : null
  );
  readonly hasDiscount = computed(
    () => this.product().compareAtPrice != null && this.product().compareAtPrice! > this.product().price
  );
  readonly discountPercent = computed(() =>
    formatDiscountPercent(this.product().price, this.product().compareAtPrice)
  );
  readonly outOfStock = computed(() => this.product().stock <= 0);
  readonly lowStock = computed(
    () => this.product().stock > 0 && this.product().stock <= LOW_STOCK_THRESHOLD
  );
  readonly stockLevel = computed<'in' | 'low' | 'out'>(() => {
    if (this.outOfStock()) return 'out';
    if (this.lowStock()) return 'low';
    return 'in';
  });
  readonly stockLabel = computed(() => {
    if (this.outOfStock()) return 'Agotado';
    if (this.lowStock()) return 'Pocas unidades';
    return 'En stock';
  });
  readonly taxNote = computed(() => {
    const rate = resolveTaxRate(this.product());
    return rate > 0 ? `ITBIS incluido (${formatTaxRate(rate)})` : 'Exento de ITBIS';
  });
  readonly transitionName = computed(() => {
    const slug = this.product().slug.replace(/[^a-zA-Z0-9_-]/g, '-');
    return `product-img-${slug}`;
  });

  readonly ctaLabel = computed(() => {
    if (this.outOfStock()) return 'Agotado';
    if (this.added()) return 'Agregado ✓';
    return 'Agregar a cotización';
  });

  readonly ctaAriaLabel = computed(() => {
    if (this.outOfStock()) return `${this.product().name}: agotado`;
    if (this.added()) return `${this.product().name}: agregado a la cotización`;
    return `Agregar ${this.product().name} a la cotización`;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    });
  }

  protected onAdd(): void {
    if (this.outOfStock()) return;

    this.addRequested.emit(this.product());
    this.added.set(true);

    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => {
      this.added.set(false);
      this.feedbackTimer = null;
    }, ADDED_FEEDBACK_MS);
  }
}
