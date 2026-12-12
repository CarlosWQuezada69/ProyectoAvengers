import { ProductListDto } from './product';

export type QuoteCurrency = 'DOP' | 'USD';
export type QuoteCustomerType = 'final' | 'business' | 'agent';

export interface QuoteLineSetting {
  discountPercent: number;
  taxRate: number;
}

export interface QuoteLine extends QuoteLineSetting {
  product: ProductListDto;
  quantity: number;
}

export interface QuoteCustomer {
  name: string;
  document: string;
  contact: string;
  address: string;
  phone: string;
  email: string;
}

export interface QuoteConditionFields {
  validity: string;
  seller: string;
  paymentTerms: string;
  deliveryTime: string;
  deliveryPlace: string;
  warranty: string;
  returnPolicy: string;
  bankInfo: string;
  notes: string;
}

export interface QuoteOptions extends QuoteConditionFields {
  number: string;
  issuedAt: Date;
  currency: QuoteCurrency;
  exchangeRate: number | null;
  reference: string;
  customerType: QuoteCustomerType;
  customer: QuoteCustomer;
  lines: QuoteLine[];
}

export interface QuoteLineTotal {
  unitPrice: number;
  gross: number;
  discount: number;
  net: number;
  base: number;
  tax: number;
  total: number;
}

export interface QuoteTotals {
  lines: QuoteLineTotal[];
  subtotal: number;
  discountTotal: number;
  taxableBase: number;
  exemptBase: number;
  taxTotal: number;
  total: number;
}
