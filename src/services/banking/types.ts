export interface BankTransaction {
  id: string;
  date: string;
  description: string;
  amount: string;
  direction: '' | 'credit' | 'debit';
  confirmed: boolean;
  source: string;
  warning?: string;
}
export interface BankAccount {
  bankId: string;
  branchId: string;
  accountId: string;
  type: 'CHECKING' | 'SAVINGS';
  closingBalance: string;
  balanceDate: string;
}
export interface BankReview {
  version: 1;
  fileName: string;
  account: BankAccount;
  rows: BankTransaction[];
  text?: string;
  unrecognized?: string[];
}
export interface AiProgress { message: string; percent?: number }
