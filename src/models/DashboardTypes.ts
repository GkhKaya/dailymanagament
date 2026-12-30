import { 
  MealType, 
  AccountType, 
  TransactionType, 
  CategoryType, 
  DebtDirection
} from './Enums';

export type DashboardMode = 'overview' | 'health' | 'finance' | 'health-analysis' | 'finance-analysis';

// ── Health Data Models ──
export interface MealInfo {
  id: string;
  type: MealType;
  foodName: string;
  calories: number;
  protein?: number;  // Öğün toplam proteini
  carbs?: number;    // Öğün toplam karbonhidratı
  fat?: number;      // Öğün toplam yağı
  sugar?: number;
  foods?: { id: string; name: string; amount: string; calories: number; protein_g?: number; carbs_g?: number; fat_g?: number; sugar_g?: number }[];
}

export interface ExerciseInfo {
  id: string;
  name: string;
  duration_minutes: number;
  calories_burned: number;
  source?: string;
  step_count?: number;
}

export interface HealthDataDTO {
  date: string; // ISO date string
  targetCalories: number;
  consumedCalories: number;
  burnedCalories: number;
  caloriesBurnedBmr: number;
  bmrAdded: boolean;
  sleepMinutes: number;
  sleepCalories?: number;
  exerciseMinutes: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar: number;
  meals: MealInfo[];
  exercises?: ExerciseInfo[];
  currentWeight?: number;
  weightHistory?: { id?: string; date: string; weight: number; note?: string }[];
  hasHealthProfile?: boolean;
  isBmrCalculable?: boolean;
  healthPage?: { name: string | null; startDay: string | null }; // current health page
  archivedHealthPage?: { id: string; name: string } | null; // set when the shown day belongs to an archived page
  healthSetupPending?: boolean; // the current health page was opened with goals reset and they were not entered yet
}

// ── Finance Data Models ──
export interface AccountInfo {
  id: string;
  name: string;
  balance: number;
  type: AccountType;
  include_in_total_balance?: boolean;
  /** Gold accounts: grams held and the gram price the balance was computed with. */
  gold?: { grams: number; price: number | null };
  credit_card_details?: {
    total_limit: number;
    current_debt: number;
    statement_day: number;
    payment_due_day: number;
  };
}

export interface TransactionInfo {
  id: string;
  title: string;
  amount: number;
  date: string;       // Formatted date for UI
  rawDate: string;    // ISO string for editing
  type: TransactionType;
  category?: string;
  categoryId?: string;
  categoryColor?: string;
  categoryIcon?: string;
  accountName?: string;
  accountId?: string;
  relatedAccountName?: string;
  relatedAccountId?: string;
  source?: string;
  createdAt?: string;
  flow?: 'in' | 'out' | null; // debt transactions: money into or out of the account
}

export interface CategoryInfo {
  id: string;
  name: string;
  type: CategoryType;
  icon?: string;
  color?: string;
}

export interface DebtInfo {
  id: string;
  personName: string;
  direction: DebtDirection;
  amount: number;
  remainingAmount: number;
  dueDate: string;
  payments?: { date: string; amount: number; note?: string | null }[];
}

export interface SubscriptionInfo {
  id: string;
  name: string;
  amount: number;
  nextBillingDate: string;
}

export interface FinanceDataDTO {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  accounts: AccountInfo[];
  recentTransactions: TransactionInfo[];
  categories: CategoryInfo[];
  debts: DebtInfo[];
  subscriptions: SubscriptionInfo[];
  currentPeriodStartedAt?: string | null; // start of the current finance page; earlier records are archived
  currentPeriodName?: string | null; // name chosen for the current page, e.g. "2027"
  pageSetupPending?: boolean; // the current page was opened with accounts reset and is not set up yet
}
