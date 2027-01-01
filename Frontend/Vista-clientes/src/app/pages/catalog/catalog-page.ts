import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CatalogService } from '../../core/services/catalog.service';
import { CartService } from '../../core/services/cart.service';
import { SeoService } from '../../core/services/seo.service';
import { CategoryDto } from '../../core/models/category';
import { PagedResult } from '../../core/models/paged-result';
import { ProductListDto } from '../../core/models/product';
import { IconComponent } from '../../shared/icon/icon';
import { ProductCardComponent } from '../../shared/components/product-card/product-card';
import { RevealDirective } from '../../shared/directives/reveal.directive';

const PAGE_SIZE = 16;
const SORT_OPTIONS = [
  { value: 'newest', label: 'Más recientes' },
  { value: 'price_asc', label: 'Precio: menor a mayor' },
  { value: 'price_desc', label: 'Precio: mayor a menor' },
  { value: 'name_asc', label: 'Nombre: A–Z' },
  { value: 'name_desc', label: 'Nombre: Z–A' }
] as const;

const PRICE_RANGES = [
  { value: '', label: 'Todos los precios', min: null, max: null },
  { value: '0-25000', label: 'Hasta RD$25,000', min: null, max: 25000 },
  { value: '25000-75000', label: 'RD$25,000 – RD$75,000', min: 25000, max: 75000 },
  { value: '75000-', label: 'Más de RD$75,000', min: 75000, max: null }
] as const;

function flatten(categories: CategoryDto[], result: CategoryDto[] = []): CategoryDto[] {
  for (const category of categories) {
    result.push(category);
    if (category.children.length > 0) {
      flatten(category.children, result);
    }
  }
  return result;
}

function priceRangeKey(min: number | null, max: number | null): string {
  if (min == null && max == null) return '';
  return `${min ?? ''}-${max ?? ''}`;
}

@Component({
  selector: 'app-catalog-page',
  standalone: true,
  imports: [IconComponent, ProductCardComponent, RevealDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-page.html',
  styleUrls: ['./catalog-page.scss']
})
export class CatalogPageComponent {
  private readonly catalog = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);

  readonly sortOptions = SORT_OPTIONS;
  readonly priceRanges = PRICE_RANGES;

  readonly search = signal<string>('');
  readonly categoryId = signal<string>('');
  readonly sort = signal<string>('newest');
  readonly onlyAvailable = signal(false);
  readonly minPrice = signal<number | null>(null);
  readonly maxPrice = signal<number | null>(null);
  readonly page = signal(1);

  readonly filtersOpen = signal(false);
  readonly sheetCategory = signal('');
  readonly sheetPrice = signal('');
  readonly sheetSort = signal('newest');
  readonly sheetAvailable = signal(false);

  readonly categories = signal<CategoryDto[]>([]);
  readonly flatCategories = computed(() => flatten(this.categories()));
  readonly selectedCategory = computed(
    () => this.flatCategories().find((item) => item.id === this.categoryId()) ?? null
  );

  readonly result = signal<PagedResult<ProductListDto> | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly totalPages = computed(() => this.result()?.totalPages ?? 1);
  readonly totalCount = computed(() => this.result()?.totalCount ?? 0);
  readonly rangeStart = computed(() =>
    this.result() ? (this.result()!.page - 1) * this.result()!.pageSize + 1 : 0
  );
  readonly rangeEnd = computed(() =>
    this.result() ? Math.min(this.result()!.page * this.result()!.pageSize, this.result()!.totalCount) : 0
  );
  readonly pages = computed(() => this.buildPages(this.page(), this.totalPages()));

  readonly priceRangeValue = computed(() => priceRangeKey(this.minPrice(), this.maxPrice()));

  readonly activeFilterCount = computed(() => {
    let count = 0;
    if (this.categoryId()) count += 1;
    if (this.minPrice() != null || this.maxPrice() != null) count += 1;
    if (this.onlyAvailable()) count += 1;
    if (this.sort() !== 'newest') count += 1;
    return count;
  });

  readonly hasActiveFilters = computed(
    () => this.activeFilterCount() > 0 || this.search().trim().length > 0
  );

  private requestedPageRequest = 0;

  constructor() {
    this.seo.setPage({ title: 'Colecciones', path: '/productos' });
    this.catalog.getCategories().subscribe((cats) => {
      this.categories.set(cats);
      this.updateSeo();
    });

    this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
      const nextSearch = (params['q'] as string | undefined) ?? '';
      const nextCategory = (params['cat'] as string | undefined) ?? '';
      const nextSort = (params['sort'] as string | undefined) ?? 'newest';
      const nextAvailable = params['available'] === 'true';
      const nextPage = Number(params['page'] ?? 1);
      const nextMin = params['minPrice'] != null ? Number(params['minPrice']) : null;
      const nextMax = params['maxPrice'] != null ? Number(params['maxPrice']) : null;

      if (nextSearch !== this.search()) this.search.set(nextSearch);
      if (nextCategory !== this.categoryId()) this.categoryId.set(nextCategory);
      if (nextSort !== this.sort()) this.sort.set(nextSort);
      if (nextAvailable !== this.onlyAvailable()) this.onlyAvailable.set(nextAvailable);
      if (nextMin !== null && Number.isFinite(nextMin) ? nextMin !== this.minPrice() : this.minPrice() !== null) {
        this.minPrice.set(nextMin !== null && Number.isFinite(nextMin) ? nextMin : null);
      }
      if (nextMax !== null && Number.isFinite(nextMax) ? nextMax !== this.maxPrice() : this.maxPrice() !== null) {
        this.maxPrice.set(nextMax !== null && Number.isFinite(nextMax) ? nextMax : null);
      }
      if (nextPage !== this.page()) this.page.set(nextPage);

      this.updateSeo();
      this.load();
    });
  }

  private updateSeo(): void {
    const category = this.flatCategories().find((item) => item.id === this.categoryId()) ?? null;
    const canonicalParams = new URLSearchParams();
    if (category) canonicalParams.set('cat', category.id);
    if (this.page() > 1) canonicalParams.set('page', String(this.page()));
    const query = canonicalParams.toString();

    const searchTerm = this.search().trim();
    const hasInteractiveFilters =
      !!searchTerm ||
      this.minPrice() != null ||
      this.maxPrice() != null ||
      this.onlyAvailable() ||
      this.sort() !== 'newest';

    this.seo.setPage({
      title: category ? category.name : 'Colecciones',
      description:
        category?.description?.trim() ||
        'Explora todas las piezas de joyería de edición limitada: anillos, cadenas, pulseras, pendientes y más.',
      path: query ? `/productos?${query}` : '/productos',
      robots: hasInteractiveFilters ? 'noindex, follow' : null
    });
  }

  protected onSearch(event?: Event): void {
    event?.preventDefault();
    this.applyQuery({ page: 1 });
  }

  protected onCategoryChange(categoryId: string): void {
    this.applyQuery({ cat: categoryId || undefined, page: 1 });
  }

  protected onPriceChange(raw: string): void {
    const range = PRICE_RANGES.find((item) => item.value === raw);
    this.applyQuery({
      minPrice: range?.min ?? undefined,
      maxPrice: range?.max ?? undefined,
      page: 1
    });
  }

  protected onSortChange(sort: string): void {
    this.applyQuery({ sort: sort === 'newest' ? undefined : sort, page: 1 });
  }

  protected onAvailabilityChange(checked: boolean): void {
    this.applyQuery({ available: checked ? 'true' : undefined, page: 1 });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.filtersOpen()) this.closeFilters();
  }

  protected openFilters(): void {
    this.sheetCategory.set(this.categoryId());
    this.sheetPrice.set(this.priceRangeValue());
    this.sheetSort.set(this.sort());
    this.sheetAvailable.set(this.onlyAvailable());
    this.filtersOpen.set(true);
  }

  protected closeFilters(): void {
    this.filtersOpen.set(false);
  }

  protected applyFilters(): void {
    const range = PRICE_RANGES.find((item) => item.value === this.sheetPrice());
    const category = this.sheetCategory();
    this.filtersOpen.set(false);
    this.applyQuery({
      cat: category || undefined,
      sort: this.sheetSort() === 'newest' ? undefined : this.sheetSort(),
      minPrice: range?.min ?? undefined,
      maxPrice: range?.max ?? undefined,
      available: this.sheetAvailable() ? 'true' : undefined,
      page: 1
    });
  }

  protected clearSheet(): void {
    this.sheetCategory.set('');
    this.sheetPrice.set('');
    this.sheetSort.set('newest');
    this.sheetAvailable.set(false);
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.applyQuery({ page });
  }

  protected addToCart(product: ProductListDto): void {
    this.cart.add(product);
  }

  /** Retraso escalonado por columna (2 en móvil, 3 en tablet, 4 en escritorio). */
  protected revealDelayFor(index: number): number {
    const width = typeof window === 'undefined' ? 1440 : window.innerWidth;
    const columns = width <= 640 ? 2 : width <= 1024 ? 3 : 4;
    return (index % columns) * 45;
  }

  protected resetFilters(): void {
    this.filtersOpen.set(false);
    this.loading.set(true);
    this.router.navigate(['/productos'], { queryParams: {} });
  }

  protected retry(): void {
    this.load();
  }

  private applyQuery(patch: Record<string, string | number | undefined>): void {
    const base = {
      q: this.search() || undefined,
      cat: this.categoryId() || undefined,
      sort: this.sort() === 'newest' ? undefined : this.sort(),
      minPrice: this.minPrice() ?? undefined,
      maxPrice: this.maxPrice() ?? undefined,
      available: this.onlyAvailable() ? 'true' : undefined,
      page: 1
    };

    // Feedback inmediato antes de que responda la consulta.
    this.loading.set(true);

    this.router.navigate(['/productos'], {
      queryParams: { ...base, ...patch },
      queryParamsHandling: 'merge'
    });
  }

  private load(): void {
    const reqId = ++this.requestedPageRequest;
    this.loading.set(true);
    this.loadError.set(false);

    this.catalog
      .getProducts({
        search: this.search() || null,
        categoryId: this.categoryId() || null,
        minPrice: this.minPrice(),
        maxPrice: this.maxPrice(),
        onlyAvailable: this.onlyAvailable() ? true : null,
        sort: this.sort() === 'newest' ? null : this.sort(),
        page: this.page(),
        pageSize: PAGE_SIZE
      })
      .subscribe({
        next: (result) => {
          if (reqId !== this.requestedPageRequest) return;
          this.result.set(result);
          this.loading.set(false);
        },
        error: () => {
          if (reqId !== this.requestedPageRequest) return;
          this.result.set(null);
          this.loadError.set(true);
          this.loading.set(false);
        }
      });
  }

  private buildPages(current: number, total: number): number[] {
    if (total <= 1) return [];
    const delta = 2;
    const start = Math.max(current - delta, 1);
    const end = Math.min(current + delta, total);
    const pages: number[] = [];
    for (let i = start; i <= end; i += 1) pages.push(i);
    if (start > 1) pages.unshift(1);
    if (end < total) pages.push(total);
    return pages;
  }
}
