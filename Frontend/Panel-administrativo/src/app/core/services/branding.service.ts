import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { take } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class BrandingService {
  private http = inject(HttpClient);

  readonly logoUrl = signal('');
  readonly businessName = signal('The Avengers Joyeria');

  constructor() {
    this.refresh();
  }

  refresh(attempt = 0): void {
    this.http.get<Record<string, string>>(
      `${environment.apiUrl}/settings/public?t=${Date.now()}`
    ).pipe(take(1)).subscribe({
      next: settings => {
        this.logoUrl.set(settings['logo_url'] ? this.toAbsolute(settings['logo_url']) : '');
        if (settings['business_name']?.trim()) {
          this.businessName.set(settings['business_name'].trim());
        }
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

  private toAbsolute(url: string): string {
    if (!url || /^https?:\/\//.test(url)) return url;
    return `${environment.apiUrl.replace('/api/v1', '')}${url}`;
  }
}
