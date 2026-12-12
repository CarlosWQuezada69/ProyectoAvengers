import { Injectable, signal } from '@angular/core';

import { QuoteConditionFields } from '../models/quote';

const DEFAULTS_KEY = 'avengers-quote-defaults';

@Injectable({ providedIn: 'root' })
export class QuoteService {
  readonly isOpen = signal(false);

  open(): void {
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  /** Número secuencial local (por año). No incrementa hasta confirmar la generación. */
  peekNumber(date = new Date()): string {
    const year = date.getFullYear();
    return `COT-${year}-${String(this.readSequence(year) + 1).padStart(4, '0')}`;
  }

  consumeNumber(number: string, date = new Date()): void {
    const match = /^COT-(\d{4})-(\d+)$/.exec(number);
    const year = match ? Number(match[1]) : date.getFullYear();
    const sequence = match ? Number(match[2]) : this.readSequence(year) + 1;

    try {
      localStorage.setItem(this.sequenceKey(year), String(sequence));
    } catch {
      // Sin almacenamiento: la numeración seguirá desde 1 en esta sesión.
    }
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

  private readSequence(year: number): number {
    try {
      const raw = localStorage.getItem(this.sequenceKey(year));
      const value = Number(raw);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  private sequenceKey(year: number): string {
    return `avengers-quote-seq-${year}`;
  }
}
