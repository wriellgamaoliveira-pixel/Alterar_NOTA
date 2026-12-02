export interface BankTransaction {
  id: string;
  date: string;
  description: string;
  documentId?: string;
  lotId?: string;
  amount: string;
  direction: '' | 'credit' | 'debit';
  confirmed: boolean;
  source: string;
  warning?: string;
  evidence?: string;
  automatic?: boolean;
}
export interface BankAccount {
  bankId: string;
  branchId: string;
  accountId: string;
  type: 'CHECKING' | 'SAVINGS';
  closingBalance: string;
  balanceDate: string;
  holderName?: string;
  holderTaxId?: string;
  companyId?: string;
}
export interface StatementPart { x: number; width: number; text: string }
export interface StatementLine { page: number; y: number; parts: StatementPart[]; source: 'native' | 'ocr' }
export interface StatementPdf { text: string; lines: StatementLine[] }
export interface StatementCheck { status: 'matched' | 'partial' | 'mismatch'; checked: number; failed: number; message: string }
export interface BankReview {
  version: 1;
  fileName: string;
  account: BankAccount;
  rows: BankTransaction[];
  text?: string;
  unrecognized?: string[];
  check?: StatementCheck;
  layout?: string;
}
export interface AiProgress { message: string; percent?: number }
