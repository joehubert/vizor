export type ModelType =
  | 'salary'
  | 'recurring_expense'
  | 'onetime_expense'
  | 'onetime_income'
  | 'mortgage'
  | 'car_loan'
  | 'retirement_account'
  | 'social_security';

export type IncreaseType = 'percent' | 'flat';

/** A year with a name, such as "Joe retires", that models can refer to. */
export interface YearVariable {
  id: string;
  name: string;
  value: number;
}

/** A literal year, or a named year plus an optional number of years. */
export type YearRef = number | { var: string; offset?: number }; // var is a YearVariable id

// Y is the type of the years that can be named. Models are stored with YearRef
// and calculated with number, after the references are looked up.
export interface ModelBase {
  id: string;
  type: ModelType;
  enabled: boolean;
  description: string;
}

export interface SalaryModel<Y = number> extends ModelBase {
  type: 'salary';
  amount: number;
  startYear: Y;
  endYear: Y;
  increaseType: IncreaseType;
  increaseRate: number;
}

export interface RecurringExpenseModel<Y = number> extends ModelBase {
  type: 'recurring_expense';
  amount: number;
  startYear: Y;
  endYear: Y;
  increaseType: IncreaseType;
  increaseRate: number;
}

export interface OneTimeExpenseModel<Y = number> extends ModelBase {
  type: 'onetime_expense';
  amount: number;
  year: Y;
}

export interface OneTimeIncomeModel<Y = number> extends ModelBase {
  type: 'onetime_income';
  amount: number;
  year: Y;
}

export interface MortgageModel<Y = number> extends ModelBase {
  type: 'mortgage';
  loanAmount: number;
  interestRate: number;
  termYears: number;
  startYear: Y;
}

export interface CarLoanModel<Y = number> extends ModelBase {
  type: 'car_loan';
  loanAmount: number;
  interestRate: number;
  termYears: number;
  startYear: Y;
}

export interface Schedule<Y = number> {
  amount: number;
  startYear: Y;
  endYear: Y;
  increaseType: IncreaseType;
  increaseRate: number;
  taxRate?: number;
}

export interface RetirementAccountModel<Y = number> extends ModelBase {
  type: 'retirement_account';
  currentBalance: number;
  balanceAsOfYear: number;
  growthRate: number;
  contributions: Schedule<Y> | null;
  distributions: Schedule<Y> | null;
}

export interface SocialSecurityModel<Y = number> extends ModelBase {
  type: 'social_security';
  annualBenefit: number;
  startYear: Y;
  endYear: Y;
  increaseRate: number;
}

export type Model<Y = number> =
  | SalaryModel<Y>
  | RecurringExpenseModel<Y>
  | OneTimeExpenseModel<Y>
  | OneTimeIncomeModel<Y>
  | MortgageModel<Y>
  | CarLoanModel<Y>
  | RetirementAccountModel<Y>
  | SocialSecurityModel<Y>;

/** A model as saved and edited, where years can be references. */
export type StoredModel = Model<YearRef>;

export interface ScenarioConfig {
  startYear: number;
  endYear: number;
  cpiRate: number;
  startingCashBalance: number;
}

export interface Scenario {
  id: string; // Storage key: unique, assigned by the server, never changes on rename
  name: string;
  description: string;
  config: ScenarioConfig;
  basedOn: string | null;
  models: StoredModel[];
  /** Named years that only this scenario has. */
  yearVariables?: YearVariable[];
  /** This scenario's own value for a shared year, by the shared year's id. */
  yearOverrides?: Record<string, number>;
}

/** Entry in the scenario list. */
export interface ScenarioSummary {
  id: string;
  name: string;
}

export interface CalculationOutput {
  scenarioId: string;
  scenarioName: string;
  /** The named years this scenario used, with their values. */
  namedYears: YearVariable[];
  years: YearData[];
  accountBalances: AccountBalanceYear[];
}

export interface YearData {
  year: number;
  incomes: LineItem[];
  expenses: LineItem[];
  totalIncome: number;
  totalExpenses: number;
  yearlyNet: number;
  cumulativeNet: number;
  cashOnHand: number;
  totalInvestmentBalance: number;
}

export interface LineItem {
  modelId: string;
  description: string;
  amount: number;
}

export interface AccountBalanceYear {
  modelId: string;
  description: string;
  year: number;
  startingBalance: number;
  contributions: number;
  distributions: number;
  distributionIncome: number;
  growth: number;
  endingBalance: number;
}

export interface Defaults {
  cpiRate: number;
  estimatedTaxRate: number;
  typicalCosts: {
    utilities: number;
    householdExpenses: number;
    autoInsurance: number;
    healthInsurance: number;
    homeownersInsurance: number;
  };
  retirementGrowthRate: number;
  socialSecurityCOLA: number;
  negativeZoneColor: string;
}

export interface ScenarioResponse {
  scenario: Scenario;
  calculated: CalculationOutput;
  /** Values in an older file that break the current rules. Empty for valid scenarios. */
  problems: string[];
  /** Named years that every scenario can use, before this scenario's overrides. */
  sharedYears: YearVariable[];
}

/** How one scenario uses a shared year. */
export interface SharedYearUse {
  yearId: string;
  scenarioId: string;
  scenarioName: string;
  /** Descriptions of the models that refer to it. */
  models: string[];
  /** The scenario's own value, if it has one. */
  override?: number;
}

export interface SharedYearsResponse {
  years: YearVariable[];
  uses: SharedYearUse[];
}
