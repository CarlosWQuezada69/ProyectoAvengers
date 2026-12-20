import {
  QuoteCurrency,
  QuoteCustomerType,
  QuoteLine,
  QuoteLineTotal,
  QuoteTotals
} from '../models/quote';

export const DEFAULT_TAX_RATE = 0.18;

/** Toma el ITBIS de la ficha del producto; carritos antiguos sin el campo usan 18 %. */
export function resolveTaxRate(product: { taxRate?: number | null } | null | undefined): number {
  const rate = product?.taxRate;
  return rate === 0 || rate === 0.16 || rate === 0.18 ? rate : DEFAULT_TAX_RATE;
}

export function formatTaxRate(rate: number): string {
  return rate > 0 ? `${Math.round(rate * 100)}%` : 'Exento';
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function convertPrice(price: number, currency: QuoteCurrency, exchangeRate: number | null): number {
  if (currency === 'DOP') return price;
  const rate = Number(exchangeRate);
  return rate > 0 ? price / rate : 0;
}

export function computeQuoteTotals(
  lines: QuoteLine[],
  customerType: QuoteCustomerType,
  currency: QuoteCurrency,
  exchangeRate: number | null
): QuoteTotals {
  const computed: QuoteLineTotal[] = [];
  let subtotal = 0;
  let discountTotal = 0;
  let taxableBase = 0;
  let exemptBase = 0;
  let taxTotal = 0;

  for (const line of lines) {
    const taxIncluded = customerType === 'final';
    const rate = resolveTaxRate(line.product);
    const unitPrice = round2(convertPrice(line.product.price, currency, exchangeRate));
    const gross = round2(unitPrice * line.quantity);
    const discount = round2(gross * (Math.min(Math.max(line.discountPercent || 0, 0), 100) / 100));
    const net = round2(gross - discount);

    let base: number;
    let tax: number;

    if (taxIncluded) {
      base = rate > 0 ? round2(net / (1 + rate)) : net;
      tax = round2(net - base);
    } else {
      base = net;
      tax = round2(net * rate);
    }

    const total = round2(base + tax);

    computed.push({ unitPrice, gross, discount, net, base, tax, total });

    subtotal = round2(subtotal + gross);
    discountTotal = round2(discountTotal + discount);
    taxableBase = round2(taxableBase + (rate > 0 ? base : 0));
    exemptBase = round2(exemptBase + (rate > 0 ? 0 : base));
    taxTotal = round2(taxTotal + tax);
  }

  return {
    lines: computed,
    subtotal,
    discountTotal,
    taxableBase,
    exemptBase,
    taxTotal,
    total: round2(taxableBase + exemptBase + taxTotal)
  };
}
