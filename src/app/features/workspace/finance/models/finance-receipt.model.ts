import type { FinanceCurrency } from './finance.model';

export interface ReceiptItem {
  name: string;
  barcode: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  amount: string;
  discount: string;
  categoryId: string;
}

export interface ReceiptTax {
  name: string;
  mode: 'money' | 'percent';
  value: string;
  included: boolean;
}

export interface Receipt {
  taxes?: ReceiptTax[];
  items: ReceiptItem[];
  discount: string;
}

export interface ProductSuggestion {
  name: string;
  barcode: string;
  unit: string;
  unitPrice: string;
  currency: FinanceCurrency;
}

export interface AttachmentTarget {
  kind: 'transaction' | 'movement';
  id: string;
}

export interface FinanceAttachment {
  requestId: string;
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}
