
export type GradeLevel = 
  | 'อ.2' | 'อ.3' 
  | 'ป.1' | 'ป.2' | 'ป.3' | 'ป.4' | 'ป.5' | 'ป.6'
  | 'ม.1' | 'ม.2' | 'ม.3';

export const ALL_GRADES: GradeLevel[] = [
  'อ.2', 'อ.3',
  'ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6',
  'ม.1', 'ม.2', 'ม.3'
];

export type MemberRole = 'STUDENT' | 'TEACHER' | 'OCCUPATION';

export interface FixedDeposit {
  id: string;
  amount: number;
  startDate: string;
  durationMonths: number;
  interestRate: number;
  maturityDate: string;
  status: 'ACTIVE' | 'CLOSED';
}

export interface Member {
  id: string;
  displayId: string; // Manual ID (Student ID, Employee ID, or Group ID)
  fullName: string;
  role: MemberRole;
  group: string; // Grade for students, Department for teachers, Category for groups
  balance: number; // Savings Balance
  shareBalance: number; // Share Capital Balance (New)
  loanBalance: number; // Debt Balance
  csrBalance: number; // CSR / Donation Fund Balance (Individual tracking)
  fixedDeposits: FixedDeposit[]; // List of fixed deposits
  createdAt: string;
}

export type TransactionType = 
  | 'DEPOSIT' 
  | 'WITHDRAW' 
  | 'LOAN' 
  | 'LOAN_PAYMENT' 
  | 'FIXED_DEPOSIT_OPEN' 
  | 'FIXED_DEPOSIT_CLOSE'
  | 'SHARE_BUY'
  | 'SHARE_SELL'
  | 'CSR_DONATE'
  | 'CSR_WITHDRAW';

export interface Transaction {
  id: string;
  memberId: string; // References Member.id or 'CSR_POOL' for anonymous/system
  type: TransactionType;
  amount: number;
  timestamp: string;
  note?: string;
}

export interface BankSettings {
  depositInterestRate: number; // Percentage
  loanInterestRate: number; // Percentage
  shareDividendRate: number; // Percentage (New)
  fixedDepositRates: {
    [key: number]: number; // duration (months) -> rate (%)
  }
}

export interface BankState {
  members: Member[];
  transactions: Transaction[];
  settings: BankSettings;
}