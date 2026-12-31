import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { environment } from '../../../environments/environment';
import { CatalogService } from '../../core/services/catalog.service';
import { CategoryDto } from '../../core/models/category';
import { parseSocialLinks, SocialLink } from '../../core/utils/social';
import { IconComponent, IconName } from '../icon/icon';
import { RevealDirective } from '../../shared/directives/reveal.directive';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [IconComponent, RouterLink, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site-footer.html',
  styleUrls: ['./site-footer.scss']
})
export class SiteFooterComponent {
  private readonly catalog = inject(CatalogService);

  readonly adminUrl = environment.adminUrl;
  readonly categories = signal<CategoryDto[]>([]);

  readonly businessName = computed(
    () => this.catalog.settings()?.business_name?.trim() || ''
  );
  readonly contactEmail = computed(() => this.catalog.settings()?.contact_email?.trim() || '');
  readonly contactPhone = computed(() => this.catalog.settings()?.contact_phone?.trim() || '');
  readonly copyright = computed(() => {
    const settings = this.catalog.settings();
    const custom = settings?.copyright_text?.trim();
    if (custom) return custom;

    const name = this.businessName();
    const year = new Date().getFullYear();
    return name
      ? `© ${year} ${name}. Todos los derechos reservados.`
      : `© ${year}. Todos los derechos reservados.`;
  });
  readonly socials = computed<SocialLink[]>(() =>
    parseSocialLinks(this.catalog.settings()?.social_links ?? null)
  );

  private static readonly SOCIAL_ICONS = new Set(['facebook', 'instagram', 'youtube', 'whatsapp', 'tiktok', 'x']);

  protected iconFor(name: string): IconName {
    const key = name.toLowerCase();
    return (SiteFooterComponent.SOCIAL_ICONS.has(key) ? key : 'link') as IconName;
  }

  constructor() {
    this.catalog
      .getCategories()
      .pipe(takeUntilDestroyed())
      .subscribe((cats) => this.categories.set(cats.slice(0, 6)));
  }
}