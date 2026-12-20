import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { take } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class BrandingService {
  private http = inject(HttpClient);
  private document = inject(DOCUMENT);

  readonly logoUrl = signal('');
  readonly businessName = signal('');

  constructor() {
    this.refresh();
  }

  refresh(attempt = 0): void {
    this.http.get<Record<string, string>>(
      `${environment.apiUrl}/settings/public?t=${Date.now()}`
    ).pipe(take(1)).subscribe({
      next: settings => {
        const logo = settings['logo_url'] ? this.toAbsolute(settings['logo_url']) : '';
        const name = settings['business_name']?.trim() ?? '';

        this.logoUrl.set(logo);
        this.businessName.set(name);
        this.applyDocumentBranding(logo, name);
      },
      error: () => {
        // Si el API aún no está listo (arranque en frío), reintenta sin dejar
        // el nombre por defecto de forma permanente.
        if (attempt < 3) {
          setTimeout(() => this.refresh(attempt + 1), 1000 * (attempt + 1));
        }
      },
    });
  }

  private applyDocumentBranding(logoUrl: string, businessName: string): void {
    this.document.title = businessName
      ? `${businessName} · Panel administrativo`
      : 'Panel administrativo';

    let icon = this.document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!icon) {
      icon = this.document.createElement('link');
      icon.rel = 'icon';
      this.document.head.appendChild(icon);
    }

    if (logoUrl) {
      icon.setAttribute('href', logoUrl);
      icon.removeAttribute('type');
    } else {
      icon.setAttribute('href', '/favicon.ico');
      icon.setAttribute('type', 'image/x-icon');
    }
  }

  private toAbsolute(url: string): string {
    if (!url || /^https?:\/\//.test(url)) return url;
    return `${environment.apiUrl.replace('/api/v1', '')}${url}`;
  }
}
