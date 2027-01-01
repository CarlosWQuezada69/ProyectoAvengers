import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CatalogService } from '../../core/services/catalog.service';
import { CartService } from '../../core/services/cart.service';
import { ProductActionBarService } from '../../core/services/product-action-bar.service';
import { SeoService } from '../../core/services/seo.service';
import { ProductDto, ProductListDto } from '../../core/models/product';
import { IconComponent, ICON_NAMES, type IconName } from '../../shared/icon/icon';
import { parseTrustBadges, type TrustBadgeKey } from '../../core/utils/trust-badges';
import { toAssetUrl } from '../../core/utils/asset-url';
import { ProductImageFallbackComponent } from '../../shared/components/product-image-fallback/product-image-fallback';
import { formatPrice } from '../../core/utils/format';
import { formatTaxRate, resolveTaxRate } from '../../core/utils/quote-calc';
import {
  buildWhatsAppLink,
  resolveWhatsAppNumber
} from '../../core/utils/whatsapp';
import { RevealDirective } from '../../shared/directives/reveal.directive';

@Component({
  selector: 'app-product-detail-page',
  standalone: true,
  imports: [IconComponent, RouterLink, ProductImageFallbackComponent, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-detail-page.html',
  styleUrls: ['./product-detail-page.scss']
})
export class ProductDetailPageComponent {
  private readonly catalog = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly mobileBar = inject(ProductActionBarService);
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly mobileBarOwner = Symbol('product-detail-mobile-bar');
  private readonly handleMobileAdd = (): void => this.addToCart();
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  readonly product = signal<ProductDto | null>(null);
  readonly loading = signal(true);

  readonly selectedImageIndex = signal(0);
  readonly quantity = signal(1);
  readonly added = signal(false);

  readonly price = computed(() => (this.product() ? formatPrice(this.product()!.price) : ''));
  readonly compareAt = computed(() =>
    this.product()?.compareAtPrice ? formatPrice(this.product()!.compareAtPrice!) : null
  );
  readonly hasDiscount = computed(
    () => (this.product()?.compareAtPrice ?? 0) > (this.product()?.price ?? 0)
  );
  readonly discountPercent = computed(() => {
    const product = this.product();
    if (!product?.compareAtPrice || product.compareAtPrice <= product.price) return 0;
    return Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100);
  });
  readonly inStock = computed(() => (this.product()?.stock ?? 0) > 0);
  readonly lowStock = computed(() => (this.product()?.stock ?? 0) > 0 && this.product()!.stock <= 5);
  readonly stockLabel = computed(() => {
    const stock = this.product()?.stock ?? 0;
    if (stock <= 0) return 'Agotado';
    if (stock <= 5) return 'Pocas unidades';
    return 'En stock';
  });
  readonly stockLevel = computed<'in' | 'low' | 'out'>(() => {
    const stock = this.product()?.stock ?? 0;
    if (stock <= 0) return 'out';
    if (stock <= 5) return 'low';
    return 'in';
  });
  readonly maxQuantity = computed(() => Math.max(this.product()?.stock ?? 1, 1));
  readonly taxRate = computed(() => resolveTaxRate(this.product()));
  readonly taxLabel = computed(() => formatTaxRate(this.taxRate()));
  readonly taxNote = computed(() =>
    this.taxRate() > 0 ? `ITBIS incluido (${this.taxLabel()})` : 'Exento de ITBIS'
  );
  readonly transitionName = computed(() => {
    const slug = this.product()?.slug ?? '';
    return `product-img-${slug.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  });

  /** Enlace a WhatsApp con el producto y su precio ya escritos en el mensaje. */
  readonly whatsappHref = computed(() => {
    const product = this.product();
    if (!product) return null;

    const phone = resolveWhatsAppNumber(this.catalog.settings());
    if (!phone) return null;

    const productUrl = `${window.location.origin}/productos/${product.slug}`;
    const message = [
      `Hola, me interesa esta pieza: ${product.name}`,
      `Precio: ${formatPrice(product.price)}`,
      productUrl
    ].join('\n');

    return buildWhatsAppLink(phone, message) || null;
  });

  protected readonly gallery = computed(() => ({
    image: this.product()?.images[this.selectedImageIndex()] ?? null,
    count: this.product()?.images.length ?? 0
  }));

  /** Sellos de confianza visibles: activos globalmente y permitidos en el producto. */
  readonly trustBadges = computed(() => {
    const product = this.product();
    if (!product) return [];

    const productFlags: Record<TrustBadgeKey, boolean> = {
      shipping: product.showSecureShipping,
      limited: product.showLimitedEdition,
      materials: product.showNobleMaterials
    };
    return parseTrustBadges(this.catalog.settings()?.product_trust_badges)
      .filter(badge => badge.enabled && productFlags[badge.key] && !!badge.title)
      .map(badge => {
        const rawIcon = badge.icon.trim();
        const isImageIcon = /^(https?:\/\/|\/uploads\/|data:image\/)/i.test(rawIcon);
        const isSvgIcon = !isImageIcon && ICON_NAMES.has(rawIcon);
        return {
          ...badge,
          iconName: (isSvgIcon ? rawIcon : null) as IconName | null,
          iconEmoji: !isImageIcon && !isSvgIcon ? (rawIcon || '✨') : '',
          iconUrl: isImageIcon ? toAssetUrl(rawIcon) : null
        };
      });
  });

  constructor() {
    effect(() => {
      if (this.product()) {
        this.mobileBar.show(
          this.mobileBarOwner,
          {
            added: this.added,
            inStock: this.inStock,
            whatsappHref: this.whatsappHref
          },
          this.handleMobileAdd
        );
      } else {
        this.mobileBar.hide(this.mobileBarOwner);
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
      this.mobileBar.hide(this.mobileBarOwner);
    });

    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const slug = params.get('slug');
      if (slug) this.load(slug);
    });
  }

  private load(slug: string): void {
    this.added.set(false);
    this.loading.set(true);
    this.product.set(null);
    this.quantity.set(1);
    this.selectedImageIndex.set(0);

    this.catalog.getProduct(slug).subscribe({
      next: (product) => {
        this.product.set(product);
        this.loading.set(false);
        this.applySeo(product);
        this.catalog.trackView(product.id).subscribe();
      },
      error: () => {
        this.product.set(null);
        this.loading.set(false);
        this.seo.setPage({
          title: 'Producto no encontrado',
          description: 'La pieza que buscas no está disponible o fue retirada del catálogo.',
          robots: 'noindex, follow'
        });
      }
    });
  }

  private applySeo(product: ProductDto): void {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const productPath = `/productos/${product.slug}`;
    const productUrl = `${origin}${productPath}`;
    const primaryImage =
      product.images.find((image) => image.isPrimary)?.url ?? product.images[0]?.url ?? null;
    const absoluteImage = primaryImage
      ? new URL(primaryImage, `${origin}/`).toString()
      : null;

    const productLd = this.buildProductJsonLd(product, productUrl, absoluteImage);
    const crumbs = [
      { name: 'Inicio', item: `${origin}/` },
      { name: 'Colecciones', item: `${origin}/productos` }
    ];
    if (product.categoryName) {
      crumbs.push({
        name: product.categoryName,
        item: product.categoryId
          ? `${origin}/productos?cat=${product.categoryId}`
          : `${origin}/productos`
      });
    }
    crumbs.push({ name: product.name, item: productUrl });

    const breadcrumbLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: crumb.item
      }))
    };

    this.seo.setPage({
      title: product.name,
      description:
        product.description?.trim() ||
        `${product.name}: pieza de joyería de edición limitada con acabados premium.`,
      image: primaryImage,
      path: productPath,
      type: 'product',
      jsonLd: [productLd, breadcrumbLd]
    });
  }

  private buildProductJsonLd(
    product: ProductDto,
    productUrl: string,
    absoluteImage: string | null
  ): Record<string, unknown> {
    let data: Record<string, unknown> | null = null;
    if (product.structuredData) {
      try {
        data = JSON.parse(product.structuredData) as Record<string, unknown>;
      } catch {
        data = null;
      }
    }

    if (!data) {
      data = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description: product.description,
        sku: product.sku
      };
    }

    data['url'] = productUrl;
    if (absoluteImage) data['image'] = absoluteImage;
    if (product.categoryName) data['category'] = product.categoryName;
    if (product.sku) data['sku'] = product.sku;

    const offers =
      data['offers'] && typeof data['offers'] === 'object'
        ? (data['offers'] as Record<string, unknown>)
        : {};
    offers['@type'] = 'Offer';
    offers['url'] = productUrl;
    offers['price'] = product.price;
    offers['priceCurrency'] = (offers['priceCurrency'] as string) || 'DOP';
    offers['availability'] =
      product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
    data['offers'] = offers;

    return data;
  }

  protected addToCart(): void {
    const product = this.product();
    if (!product || product.stock <= 0) return;

    this.cart.add(
      {
        id: product.id,
        sku: product.sku,
        name: product.name,
        slug: product.slug,
        price: product.price,
        compareAtPrice: product.compareAtPrice,
        stock: product.stock,
        categoryName: product.categoryName,
        isActive: product.isActive,
        isFeatured: product.isFeatured,
        taxRate: resolveTaxRate(product),
        primaryImageUrl: product.images.find((i) => i.isPrimary)?.url ?? product.images[0]?.url ?? null,
        createdAt: product.createdAt
      } satisfies ProductListDto,
      this.quantity()
    );
    this.added.set(true);
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => {
      this.added.set(false);
      this.feedbackTimer = null;
    }, 1400);
  }

  protected changeQuantity(delta: number): void {
    this.quantity.update((q) => Math.min(Math.max(q + delta, 1), this.maxQuantity()));
  }

  protected selectImage(index: number): void {
    this.selectedImageIndex.set(index);
  }

  protected restrictionLabel(type: string): string {
    switch (type) {
      case 'AGE_MIN':
        return 'Requiere ser mayor de edad';
      case 'PURCHASE_LIMIT_USER':
        return 'Compra limitada por cliente';
      case 'PURCHASE_LIMIT_ORDER':
        return 'Cantidad máxima por pedido';
      case 'AVAILABILITY_WINDOW':
        return 'Disponible solo por tiempo limitado';
      case 'GEOGRAPHIC':
        return 'Venta con restricciones geográficas';
      case 'LIMITED_STOCK':
        return 'Edición limitada — stock reducido';
      default:
        return 'Aplican condiciones especiales';
    }
  }
}