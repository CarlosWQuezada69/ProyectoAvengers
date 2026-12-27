import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

import { PublicSettings } from '../models/settings';
import { toAssetUrl } from '../utils/asset-url';
import { parseSocialLinks } from '../utils/social';

const DEFAULT_TITLE = 'Joyería de edición limitada';
const DEFAULT_DESCRIPTION =
  'Joyería de edición limitada inspirada en los héroes más poderosos de la Tierra. Colecciones numeradas, acabados premium y envíos cuidados.';
const DEFAULT_KEYWORDS = 'joyería, edición limitada, colecciones';
const MAX_DESCRIPTION_LENGTH = 160;

export type PageSeoType = 'website' | 'product' | 'article';

export interface PageSeo {
  /** Título propio de la página; si se omite se usa el título SEO global. */
  title?: string | null;
  description?: string | null;
  image?: string | null;
  /** Ruta canónica (puede incluir query string): /productos/mi-anillo */
  path?: string | null;
  type?: PageSeoType;
  /** Ej. "noindex, follow" para búsquedas internas o páginas de error. */
  robots?: string | null;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly document = inject(DOCUMENT);
  private settings: PublicSettings | null = null;
  private page: PageSeo | null = null;

  /** Aplica el branding y SEO configurados desde el panel administrativo. */
  apply(settings: PublicSettings | null): void {
    this.settings = settings;
    this.applyFavicon(settings?.logo_url);
    this.applyStoreJsonLd();
    this.render();
  }

  /** Metadatos propios de la página actual. Se reinician al navegar. */
  setPage(page: PageSeo): void {
    this.page = page;
    this.render();
  }

  /** Limpia los metadatos de la página anterior antes de activar la nueva ruta. */
  resetPage(): void {
    this.page = null;
    this.removeJsonLd('seo-jsonld-page');
    this.render();
  }

  private get origin(): string {
    return this.document.location?.origin ?? '';
  }

  private render(): void {
    const settings = this.settings;
    const page = this.page;
    const business = settings?.business_name?.trim() || '';

    const configuredTitle = settings?.seo_title?.trim() || '';
    const globalTitle = this.resolveTitle(business, configuredTitle);
    const title = page?.title?.trim()
      ? this.resolvePageTitle(page.title.trim(), business)
      : globalTitle;

    const globalDescription = settings?.seo_description?.trim() || DEFAULT_DESCRIPTION;
    const fallbackDescription = globalDescription + (business ? ` — ${business}` : '');
    const description = page?.description?.trim()
      ? this.truncate(page.description)
      : fallbackDescription;
    const keywords =
      settings?.seo_keywords?.trim() ||
      (business ? `${business}, ${DEFAULT_KEYWORDS}` : DEFAULT_KEYWORDS);

    this.document.title = title;
    this.setMeta('description', description);
    this.setMeta('keywords', keywords);
    this.setMeta('og:title', title);
    this.setMeta('og:description', description);
    this.setMeta('og:type', page?.type ?? 'website');
    this.setMeta('og:locale', 'es_DO');
    this.setMeta('twitter:card', 'summary_large_image');
    this.setMeta('twitter:title', title);
    this.setMeta('twitter:description', description);
    if (business) {
      this.setMeta('og:site_name', business);
    }

    const image =
      this.absoluteAsset(page?.image) ??
      this.absoluteAsset(settings?.seo_image) ??
      this.absoluteAsset(settings?.logo_url);
    if (image) {
      this.setMeta('og:image', image);
      this.setMeta('twitter:image', image);
    } else {
      this.removeMeta('og:image');
      this.removeMeta('twitter:image');
    }

    const canonical = page?.path ? this.toAbsoluteUrl(page.path) : null;
    if (canonical) {
      this.setCanonical(canonical);
      this.setMeta('og:url', canonical);
    } else {
      this.removeCanonical();
      this.removeMeta('og:url');
    }

    if (page?.robots) {
      this.setMeta('robots', page.robots);
    } else {
      this.removeMeta('robots');
    }

    if (page?.jsonLd) {
      this.setJsonLd('seo-jsonld-page', page.jsonLd);
    } else {
      this.removeJsonLd('seo-jsonld-page');
    }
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

  private resolvePageTitle(pageTitle: string, business: string): string {
    if (!business) return pageTitle;
    if (pageTitle.toLocaleLowerCase('es').includes(business.toLocaleLowerCase('es'))) {
      return pageTitle;
    }
    return `${pageTitle} | ${business}`;
  }

  private truncate(value: string): string {
    const normalized = value.replace(/\s+/g, ' ').trim();
    if (normalized.length <= MAX_DESCRIPTION_LENGTH) return normalized;
    return `${normalized.slice(0, MAX_DESCRIPTION_LENGTH - 1).trimEnd()}…`;
  }

  private toAbsoluteUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${this.origin}${normalized}`;
  }

  private absoluteAsset(value: string | null | undefined): string | null {
    const resolved = toAssetUrl(value);
    if (!resolved) return null;
    if (/^https?:\/\//i.test(resolved) || resolved.startsWith('data:')) return resolved;
    if (resolved.startsWith('//')) return `https:${resolved}`;
    return this.toAbsoluteUrl(resolved);
  }

  private applyStoreJsonLd(): void {
    const settings = this.settings;
    const business = settings?.business_name?.trim() || '';
    if (!business) {
      this.removeJsonLd('seo-jsonld-store');
      return;
    }

    const logo = this.absoluteAsset(settings?.logo_url);
    const sameAs = parseSocialLinks(settings?.social_links ?? null).map((link) => link.url);
    const data: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: business,
      url: `${this.origin}/`
    };
    if (logo) data['logo'] = logo;
    if (settings?.seo_description?.trim()) data['description'] = settings.seo_description.trim();
    if (settings?.contact_email?.trim()) data['email'] = settings.contact_email.trim();
    if (settings?.contact_phone?.trim()) data['telephone'] = settings.contact_phone.trim();
    if (settings?.address?.trim()) {
      data['address'] = {
        '@type': 'PostalAddress',
        streetAddress: settings.address.trim(),
        addressCountry: 'DO'
      };
    }
    if (sameAs.length) data['sameAs'] = sameAs;

    this.setJsonLd('seo-jsonld-store', data);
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
    return this.document.querySelector<HTMLMetaElement>(
      `meta[name="${name}"], meta[property="${name}"]`
    );
  }

  private setMeta(name: string, content: string): void {
    const existing = this.queryMeta(name);
    if (existing) {
      existing.setAttribute('content', content);
      return;
    }
    const meta = this.document.createElement('meta');
    meta.setAttribute(name.startsWith('og:') ? 'property' : 'name', name);
    meta.setAttribute('content', content);
    this.document.head.appendChild(meta);
  }

  private removeMeta(name: string): void {
    this.document
      .querySelectorAll(`meta[name="${name}"], meta[property="${name}"]`)
      .forEach((meta) => meta.remove());
  }

  private setCanonical(href: string): void {
    let link = this.document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'canonical';
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }

  private removeCanonical(): void {
    this.document.querySelectorAll('link[rel="canonical"]').forEach((link) => link.remove());
  }

  private setJsonLd(id: string, data: Record<string, unknown> | Array<Record<string, unknown>>): void {
    let script = this.document.getElementById(id) as HTMLScriptElement | null;
    if (!script) {
      script = this.document.createElement('script');
      script.id = id;
      script.type = 'application/ld+json';
      this.document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
  }

  private removeJsonLd(id: string): void {
    this.document.getElementById(id)?.remove();
  }
}
