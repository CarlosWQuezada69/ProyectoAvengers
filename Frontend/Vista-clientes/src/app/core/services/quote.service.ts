import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { QuoteConditionFields } from '../models/quote';

const DEFAULTS_KEY = 'avengers-quote-defaults';

export interface QuoteRecordResponse {
  id: string;
  number: string;
  sequence: number;
  issuedAt: string;
}

@Injectable({ providedIn: 'root' })
export class QuoteService {
  private readonly http = inject(HttpClient);

  readonly isOpen = signal(false);

  open(): void {
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  /**
   * Registra la cotización en el servidor y obtiene un UUID y un número secuencial
   * único (COT-AAAA-####). No se guarda ninguna secuencia en el navegador.
   */
  createQuote(): Observable<QuoteRecordResponse> {
    return this.http.post<QuoteRecordResponse>(`${environment.apiUrl}/quotes`, { currency: 'DOP' });
  }

  saveDefaults(defaults: QuoteConditionFields): void {
    try {
      localStorage.setItem(DEFAULTS_KEY, JSON.stringify(defaults));
    } catch {
      // Sin almacenamiento: solo aplica a la sesión actual.
    }
  }

  loadDefaults(): Partial<QuoteConditionFields> {
    try {
      const raw = localStorage.getItem(DEFAULTS_KEY);
      return raw ? (JSON.parse(raw) as Partial<QuoteConditionFields>) : {};
    } catch {
      return {};
    }
  }
}
