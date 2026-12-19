import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { startWith } from 'rxjs';

import { QuoteCurrency, QuoteCustomerType, QuoteLine, QuoteLineSetting, QuoteOptions } from '../../../core/models/quote';
import { CatalogService } from '../../../core/services/catalog.service';
import { CartService, CartLine } from '../../../core/services/cart.service';
import { QuotePdfService } from '../../../core/services/quote-pdf.service';
import { QuoteService } from '../../../core/services/quote.service';
import { DEFAULT_TAX_RATE, computeQuoteTotals } from '../../../core/utils/quote-calc';
import { amountInWords, formatMoney } from '../../../core/utils/quote-format';
import { buildWhatsAppLink, resolveWhatsAppNumber } from '../../../core/utils/whatsapp';
import { IconComponent } from '../../icon/icon';

const DEFAULT_VALIDITY = '15 días a partir de la fecha de emisión';

interface QuoteFormValue {
  customerType: QuoteCustomerType;
  customerName: string;
  customerDocument: string;
  customerContact: string;
  customerAddress: string;
  customerPhone: string;
  customerEmail: string;
  reference: string;
  validity: string;
  currency: QuoteCurrency;
  exchangeRate: number;
  seller: string;
  paymentTerms: string;
  deliveryTime: string;
  deliveryPlace: string;
  warranty: string;
  returnPolicy: string;
  bankInfo: string;
  notes: string;
}

@Component({
  selector: 'app-quote-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quote-dialog.html',
  styleUrls: ['./quote-dialog.scss']
})
export class QuoteDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly quote = inject(QuoteService);
  private readonly cart = inject(CartService);
  private readonly catalog = inject(CatalogService);
  private readonly pdf = inject(QuotePdfService);
  private readonly dialogRef = viewChild<ElementRef<HTMLElement>>('dialog');

  readonly isOpen = this.quote.isOpen;
  readonly submitting = signal(false);
  readonly success = signal(false);
  readonly error = signal<string | null>(null);
  readonly cartLines = signal<CartLine[]>([]);
  readonly lineSettings = signal<QuoteLineSetting[]>([]);
  readonly showClientExtras = signal(false);

  readonly businessName = computed(
    () => this.catalog.settings()?.business_name?.trim() || 'THE AVENGERS JOYERIA'
  );

  readonly issuerDetails = computed(() => {
    const settings = this.catalog.settings();
    return [
      settings?.rnc?.trim() ? `RNC ${settings.rnc.trim()}` : null,
      settings?.address?.trim(),
      settings?.contact_whatsapp?.trim() || settings?.contact_phone?.trim(),
      settings?.contact_email?.trim()
    ].filter((value): value is string => Boolean(value));
  });

  readonly form = this.fb.nonNullable.group({
    customerType: ['final' as QuoteCustomerType],
    customerName: [''],
    customerDocument: [''],
    customerContact: [''],
    customerAddress: [''],
    customerPhone: [''],
    customerEmail: [''],
    reference: [''],
    validity: [DEFAULT_VALIDITY],
    currency: ['DOP' as QuoteCurrency],
    exchangeRate: [0],
    seller: [''],
    paymentTerms: [''],
    deliveryTime: [''],
    deliveryPlace: [''],
    warranty: [''],
    returnPolicy: [''],
    bankInfo: [''],
    notes: ['']
  });

  private readonly formState = toSignal(this.form.valueChanges.pipe(startWith(null)), {
    initialValue: null
  });

  readonly formValue = computed<QuoteFormValue>(() => {
    this.formState();
    return this.form.getRawValue() as QuoteFormValue;
  });

  readonly totals = computed(() => {
    const value = this.formValue();
    const settings = this.lineSettings();
    const lines: QuoteLine[] = this.cartLines().map((line, index) => ({
      ...line,
      ...(settings[index] ?? { discountPercent: 0, taxRate: DEFAULT_TAX_RATE })
    }));

    return computeQuoteTotals(
      lines,
      value.customerType,
      value.currency,
      value.currency === 'USD' ? Number(value.exchangeRate) : null
    );
  });

  readonly displayLines = computed(() => {
    const lines = this.cartLines();
    const settings = this.lineSettings();
    const computed = this.totals().lines;

    return lines.map((line, index) => ({
      line,
      setting: settings[index] ?? { discountPercent: 0, taxRate: DEFAULT_TAX_RATE },
      computed: computed[index]
    }));
  });

  readonly totalWords = computed(() =>
    amountInWords(this.totals().total, this.formValue().currency)
  );

  readonly taxIncluded = computed(() => this.formValue().customerType === 'final');

  readonly canDownload = computed(() => {
    const value = this.formValue();
    if (this.submitting() || this.success() || this.cartLines().length === 0) return false;
    if (value.currency === 'USD') return Number(value.exchangeRate) > 0;
    return true;
  });

  readonly whatsappHref = computed(() => {
    const phone = resolveWhatsAppNumber(this.catalog.settings());
    const lines = this.cartLines();
    if (!phone || lines.length === 0) return null;

    const currency = this.formValue().currency;
    const parts = lines.map(
      (line) =>
        `• ${line.product.name} x${line.quantity} — ${formatMoney(line.product.price * line.quantity, currency)}`
    );
    const message = [
      'Hola, me gustaría una cotización de los siguientes artículos:',
      '',
      ...parts,
      '',
      `Total: ${formatMoney(this.totals().total, currency)}`
    ].join('\n');

    return buildWhatsAppLink(phone, message) || null;
  });

  readonly customerTypeHint = computed(() => {
    switch (this.formValue().customerType) {
      case 'final':
        return 'Consumidor final: solo necesitas el nombre y un medio de contacto. El RNC, la dirección y la persona de contacto son opcionales; el ITBIS ya está incluido (Ley 358-05).';
      default:
        return 'Empresa: el ITBIS se discrimina por producto.';
    }
  });

  constructor() {
    this.form.controls.customerType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((type) => {
        if (type !== 'final') return;
        this.form.patchValue(
          { customerDocument: '', customerContact: '', customerAddress: '' },
          { emitEvent: false }
        );
        this.showClientExtras.set(false);
      });

    effect(() => {
      if (!this.isOpen()) return;

      const lines = untracked(() => this.cart.items()).map((line) => ({ ...line }));
      const defaults = untracked(() => this.quote.loadDefaults());

      this.cartLines.set(lines);
      this.lineSettings.set(
        lines.map(() => ({ discountPercent: 0, taxRate: DEFAULT_TAX_RATE }))
      );
      this.error.set(null);
      this.success.set(false);
      this.showClientExtras.set(false);

      this.form.reset({
        customerType: 'final',
        customerName: '',
        customerDocument: '',
        customerContact: '',
        customerAddress: '',
        customerPhone: '',
        customerEmail: '',
        reference: '',
        validity: defaults.validity?.trim() || DEFAULT_VALIDITY,
        currency: 'DOP',
        exchangeRate: 0,
        seller: defaults.seller ?? '',
        paymentTerms: defaults.paymentTerms ?? '',
        deliveryTime: defaults.deliveryTime ?? '',
        deliveryPlace: defaults.deliveryPlace ?? '',
        warranty: defaults.warranty ?? '',
        returnPolicy: defaults.returnPolicy ?? '',
        bankInfo: defaults.bankInfo ?? '',
        notes: defaults.notes ?? ''
      });

      queueMicrotask(() => this.dialogRef()?.nativeElement.focus());
    });

    effect(() => {
      const open = this.isOpen();
      document.body.classList.toggle('quote-dialog-open', open);
    });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.isOpen()) this.close();
  }

  protected toggleClientExtras(): void {
    this.showClientExtras.update((value) => !value);
  }

  protected setDiscount(index: number, raw: string): void {
    const value = Number(raw);
    const discountPercent = Number.isFinite(value)
      ? Math.min(Math.max(value, 0), 100)
      : 0;

    this.lineSettings.update((current) =>
      current.map((setting, i) => (i === index ? { ...setting, discountPercent } : setting))
    );
  }

  protected setTaxRate(index: number, raw: string): void {
    const value = Number(raw);
    const taxRate = Number.isFinite(value) ? value : 0;

    this.lineSettings.update((current) =>
      current.map((setting, i) => (i === index ? { ...setting, taxRate } : setting))
    );
  }

  protected money(value: number): string {
    return formatMoney(value, this.formValue().currency);
  }

  protected close(): void {
    if (this.submitting() && !this.success()) return;
    this.quote.close();
  }

  protected async generate(): Promise<void> {
    if (!this.canDownload()) return;

    this.submitting.set(true);
    this.error.set(null);

    try {
      const value = this.form.getRawValue() as QuoteFormValue;
      const issuedAt = new Date();
      const number = this.quote.peekNumber(issuedAt);
      const settings = this.lineSettings();
      const lines: QuoteLine[] = this.cartLines().map((line, index) => ({
        ...line,
        ...(settings[index] ?? { discountPercent: 0, taxRate: DEFAULT_TAX_RATE })
      }));

      const options: QuoteOptions = {
        number,
        issuedAt,
        validity: value.validity,
        seller: value.seller,
        paymentTerms: value.paymentTerms,
        deliveryTime: value.deliveryTime,
        deliveryPlace: value.deliveryPlace,
        warranty: value.warranty,
        returnPolicy: value.returnPolicy,
        bankInfo: value.bankInfo,
        notes: value.notes,
        currency: value.currency,
        exchangeRate: value.currency === 'USD' ? Number(value.exchangeRate) : null,
        reference: value.reference,
        customerType: value.customerType,
        customer: {
          name: value.customerName,
          document: value.customerDocument,
          contact: value.customerContact,
          address: value.customerAddress,
          phone: value.customerPhone,
          email: value.customerEmail
        },
        lines
      };

      await this.pdf.generate(options);

      this.quote.consumeNumber(number, issuedAt);
      this.quote.saveDefaults({
        validity: value.validity,
        seller: value.seller,
        paymentTerms: value.paymentTerms,
        deliveryTime: value.deliveryTime,
        deliveryPlace: value.deliveryPlace,
        warranty: value.warranty,
        returnPolicy: value.returnPolicy,
        bankInfo: value.bankInfo,
        notes: value.notes
      });
      this.success.set(true);
      await new Promise((resolve) => setTimeout(resolve, 700));
      this.quote.close();
    } catch (error) {
      console.error('[quote] No se pudo generar el PDF', error);
      this.error.set('No se pudo generar el PDF. Verifica tu conexión e intenta nuevamente.');
    } finally {
      this.submitting.set(false);
      this.success.set(false);
    }
  }
}
