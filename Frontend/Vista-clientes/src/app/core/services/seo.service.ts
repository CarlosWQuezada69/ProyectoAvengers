import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

import { PublicSettings } from '../models/settings';
import { toAssetUrl } from '../utils/asset-url';

const DEFAULT_TITLE = 'Joyería de edición limitada';
const DEFAULT_DESCRIPTION =
  'Joyería de edición limitada inspirada en los héroes más poderosos de la Tierra. Colecciones numeradas, acabados premium y envíos cuidados.';
const DEFAULT_KEYWORDS = 'joyería, edición limitada, colecciones';

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly document = inject(DOCUMENT);

  /** Aplica el branding y SEO configurados desde el panel administrativo. */
  apply(settings: PublicSettings | null): void {
    const business = settings?.business_name?.trim() || '';
    const configuredTitle = settings?.seo_title?.trim() || '';
    const title = this.resolveTitle(business, configuredTitle);
    const description = settings?.seo_description?.trim() || DEFAULT_DESCRIPTION;
    const keywords =
      settings?.seo_keywords?.trim() ||
      (business ? `${business}, ${DEFAULT_KEYWORDS}` : DEFAULT_KEYWORDS);

    this.setMeta('title', title);
    this.document.title = title;

    const finalDescription = description + (business ? ` — ${business}` : '');
    this.setMeta('description', finalDescription);
    this.setMeta('keywords', keywords);
    this.setMeta('og:title', title);
    this.setProperty('og:description', finalDescription);
    this.setMeta('twitter:title', title);
    this.setMeta('twitter:description', finalDescription);
    this.applyFavicon(settings?.logo_url);
  }

  /** Mantiene el nombre del negocio configurado al inicio del título, sin perder el sufijo SEO. */
  private resolveTitle(business: string, configuredTitle: string): string {
    if (!configuredTitle) {
      return business ? `${business} | Ediciones limitadas` : DEFAULT_TITLE;
    }
    if (!business) return configuredTitle;

    const separator = configuredTitle.match(/\s*[·|]\s*/);
    if (separator && separator.index !== undefined) {
      const suffix = configuredTitle.slice(separator.index + separator[0].length).trim();
      if (suffix) return `${business} · ${suffix}`;
    }
    return `${business} | Ediciones limitadas`;
  }

  private applyFavicon(logoUrl: string | undefined): void {
    let link = this.document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'icon';
      this.document.head.appendChild(link);
    }

    const dynamicUrl = toAssetUrl(logoUrl);
    if (dynamicUrl) {
      link.setAttribute('href', dynamicUrl);
      link.removeAttribute('type');
    } else {
      link.setAttribute('href', '/favicon.ico');
      link.setAttribute('type', 'image/x-icon');
    }
  }

  private queryMeta(name: string): HTMLMetaElement | null {
    return this.document.querySelector<HTMLMetaElement>(`meta[name="${name}"], meta[property="${name}"]`);
  }

  private setMeta(name: string, content: string): void {
    const existing = this.queryMeta(name);
    if (existing) {
      existing.setAttribute('content', content);
      return;
    }
    const meta = this.document.createElement('meta');
    if (name.startsWith('og:') || name.startsWith('twitter:')) {
      meta.setAttribute('property', name);
    } else {
      meta.setAttribute('name', name);
    }
    meta.setAttribute('content', content);
    this.document.head.appendChild(meta);
  }

  private setProperty(property: string, content: string): void {
    const existing = this.document.querySelector<HTMLMetaElement>(
      `meta[property="${property}"]`
    );
    if (existing) {
      existing.setAttribute('content', content);
      return;
    }
    const meta = this.document.createElement('meta');
    meta.setAttribute('property', property);
    meta.setAttribute('content', content);
    this.document.head.appendChild(meta);
  }
}
