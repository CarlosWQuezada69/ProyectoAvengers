import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProductsService } from '../../../core/services/products.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { IconComponent } from '../../../shared/components/icon/icon';
import { RowMenuComponent } from '../../../shared/components/row-menu/row-menu';
import { HasPermissionDirective } from '../../../shared/directives/has-permission.directive';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ToastService } from '../../../shared/services/toast.service';
import { AssetUrlPipe } from '../../../core/pipes/asset-url.pipe';
import type { Product } from '../../../core/models/product';
import { RevealDirective } from '../../../shared/directives/reveal.directive';

@Component({
  selector: 'app-product-list',
  imports: [CurrencyPipe, RouterLink, FormsModule, ButtonComponent, BadgeComponent, IconComponent, RowMenuComponent, HasPermissionDirective, AssetUrlPipe, RevealDirective],
  templateUrl: './product-list.html',
  styleUrl: './product-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductListComponent implements OnInit {
  private productsService = inject(ProductsService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);

  protected products = signal<Product[]>([]);
  protected loading = signal(true);
  protected loadError = signal(false);
  protected search = '';
  protected page = 1;
  protected pageSize = 20;
  protected totalCount = 0;
  protected totalPages = signal(0);
  protected sortBy = 'createdAt';
  protected sortDir: 'asc' | 'desc' = 'desc';

  ngOnInit(): void {
    this.loadProducts();
  }

  protected loadProducts(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.productsService.list({
      search: this.search || undefined,
      page: this.page,
      pageSize: this.pageSize,
      sortBy: this.sortBy,
      sortDir: this.sortDir,
    })      .subscribe({
        next: res => {
          this.products.set(res.data);
          this.totalCount = res.totalCount;
          this.totalPages.set(res.totalPages);
          this.loading.set(false);
          if (res.data.length === 0) {
            this.toast.info(this.search
              ? 'No se encontraron productos para tu búsqueda'
              : 'Aún no hay productos registrados');
          }
        },
        error: () => {
          this.products.set([]);
          this.totalCount = 0;
          this.totalPages.set(0);
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
  }

  protected onSearch(): void {
    this.page = 1;
    this.loadProducts();
  }

  protected onPage(p: number): void {
    if (p >= 1 && p <= this.totalPages()) {
      this.page = p;
      this.loadProducts();
    }
  }

  protected async deleteProduct(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar este producto? Esta acción no se puede deshacer.');
    if (!confirmed) return;
    this.productsService.delete(id).subscribe({
      next: () => {
        this.toast.success('Producto eliminado');
        this.loadProducts();
      },
      error: () => this.toast.error('No se pudo eliminar el producto'),
    });
  }

  protected onSort(field: string): void {
    if (this.sortBy === field) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortBy = field;
      this.sortDir = 'asc';
    }
    this.loadProducts();
  }
}
