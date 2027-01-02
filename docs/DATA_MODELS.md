# Vizor — Data Models

## Scenario Structure

A scenario is the top-level container. Each scenario is stored as a single JSON file, `data/scenarios/<id>.json`.

```typescript
interface Scenario {
  id: string;                      // Unique key, same as the filename without .json
  name: string;                    // Display name, unique ignoring case
  description: string;             // Optional user notes
  config: ScenarioConfig;
  basedOn: string | null;          // Name of baseline scenario, or null if this IS the baseline
  models: Model[];                 // All financial models in this scenario
  yearVariables?: YearVariable[];  // Named years only this scenario has
  yearOverrides?: Record<string, number>; // Its own value for a shared year, by the shared year's id
}

interface ScenarioConfig {
  startYear: number;               // First year of projection
  endYear: number;                 // Last year of projection
  cpiRate: number;                 // Prefills the increase rate of new models (percent). Starts from defaults.json
  startingCashBalance: number;     // Cash at the start of startYear. Default: 0
}
```

### Scenario ids

- The server assigns the id when a scenario is created or duplicated. It is the name in lowercase with other characters replaced by hyphens, plus `-2`, `-3` and so on if that id is in use. A name with no usable characters becomes `scenario`.
- The id never changes. Renaming a scenario changes only `name`, so the file stays where it is.
- On load, the id always comes from the filename. Files saved before ids existed need no changes, and any `id` inside a file is ignored.
- Files that already share a name keep working. The UI shows the id next to the name to tell them apart.

## Named Years

A named year, such as "Joe retires", is defined once. Models refer to it, so changing it moves all of them.

```typescript
interface YearVariable {
  id: string;                      // UUID. References use this, so renaming is safe
  name: string;                    // 1 to 50 characters
  value: number;                   // Calendar year
}

type YearRef = number | { var: string; offset?: number };  // var is a YearVariable id
```

`{ "var": "<id>", "offset": -1 }` is the year before the named one. A model's `startYear`, `endYear` and `year` can be a `YearRef`, and so can the years of a contribution or distribution schedule. A scenario's own `startYear` and `endYear`, and an account's `balanceAsOfYear`, are always literal years.

- **Shared years** are an array of `YearVariable` in `data/shared-years.json`. Every scenario can use them. The file is ignored by Git and is created the first time one is saved.
- **Overrides** in `yearOverrides` replace a shared year's value in one scenario. Without one, the scenario follows the shared value.
- **A scenario's own years** are in its `yearVariables`.
- Duplicating a scenario keeps the ids of its own years and its overrides, so the copied models still refer to the right years.

## Model Types

Every model has a shared base, then type-specific fields.

```typescript
// Union type — a Model is one of these
type Model =
  | SalaryModel
  | RecurringExpenseModel
  | OneTimeExpenseModel
  | OneTimeIncomeModel
  | MortgageModel
  | CarLoanModel
  | RetirementAccountModel
  | SocialSecurityModel;

// Shared across all model types
interface ModelBase {
  id: string;                      // UUID
  type: ModelType;
  enabled: boolean;                // Can be toggled off in scenarios
  description: string;             // User-provided label
}

type ModelType =
  | 'salary'
  | 'recurring_expense'
  | 'onetime_expense'
  | 'onetime_income'
  | 'mortgage'
  | 'car_loan'
  | 'retirement_account'
  | 'social_security';

type IncreaseType = 'percent' | 'flat';
```

### Salary / Income

```typescript
interface SalaryModel extends ModelBase {
  type: 'salary';
  amount: number;                  // Annual take-home pay
  startYear: YearRef;
  endYear: YearRef;
  increaseType: IncreaseType;      // Default: 'percent'
  increaseRate: number;            // Default: CPI rate
}
```

**Cash flow category:** Income

### Recurring Expense

```typescript
interface RecurringExpenseModel extends ModelBase {
  type: 'recurring_expense';
  amount: number;                  // Annual expense amount
  startYear: YearRef;
  endYear: YearRef;
  increaseType: IncreaseType;      // Default: 'percent'
  increaseRate: number;            // Default: CPI rate
}
```

**Cash flow category:** Expense

### One-Time Expense

```typescript
interface OneTimeExpenseModel extends ModelBase {
  type: 'onetime_expense';
  amount: number;
  year: YearRef;
}
```

**Cash flow category:** Expense (single year only)

### One-Time Income

```typescript
interface OneTimeIncomeModel extends ModelBase {
  type: 'onetime_income';
  amount: number;
  year: YearRef;
}
```

**Cash flow category:** Income (single year only)

### Home Mortgage

```typescript
interface MortgageModel extends ModelBase {
  type: 'mortgage';
  loanAmount: number;
  interestRate: number;            // Annual rate as percent (e.g., 5.0)
  termYears: number;               // e.g., 30
  startYear: YearRef;              // Year the mortgage began
}
```

**Cash flow category:** Expense (calculated annual payment from amortization)

**Derived values:**
- Annual payment is calculated from loan amount, rate, and term using standard amortization formula.
- Expense runs from `startYear` through `startYear + termYears - 1`.

### Car Loan

```typescript
interface CarLoanModel extends ModelBase {
  type: 'car_loan';
  loanAmount: number;
  interestRate: number;            // Annual rate as percent
  termYears: number;               // e.g., 5
  startYear: YearRef;
}
```

**Cash flow category:** Expense (calculated annual payment from amortization)

**Derived values:** Same as mortgage — standard amortization.

### Retirement / Investment Account

```typescript
interface RetirementAccountModel extends ModelBase {
  type: 'retirement_account';
  currentBalance: number;
  balanceAsOfYear: number;         // Year the balance reflects. The account is ignored before this year
  growthRate: number;              // Expected annual return as percent (e.g., 6.0)
  contributions: Schedule | null;
  distributions: Schedule | null;
}

interface Schedule {
  amount: number;                  // Annual contribution or distribution amount
  startYear: YearRef;
  endYear: YearRef;
  increaseType: IncreaseType;      // Default: 'percent'
  increaseRate: number;            // Default: 0 for contributions, CPI for distributions
  taxRate?: number;                // Optional tax rate as percent (0–100). Applied to distributions to compute after-tax income. Does not affect balance depletion.
}
```

**Cash flow categories:**
- Contributions → Expense (money leaving cash flow into the account)
- Distributions → Income (money coming from the account into cash flow)

**Balance tracking:** The account balance is tracked year-over-year and reported separately from cash flow (it contributes to net worth, not yearly income/expense).

### Social Security

```typescript
interface SocialSecurityModel extends ModelBase {
  type: 'social_security';
  annualBenefit: number;           // Estimated annual benefit at start
  startYear: YearRef;              // Year benefits begin
  endYear: YearRef;                // Defaults to scenario end year
  increaseRate: number;            // Annual COLA percent, defaults to CPI or socialSecurityCOLA from defaults
}
```

**Cash flow category:** Income

## Defaults Configuration

Stored in `data/defaults.json`. All values are suggestions and can be overridden per-model.

```typescript
interface Defaults {
  cpiRate: number;                 // Default: 3.0
  estimatedTaxRate: number;        // Default: 25.0 (informational only, not used in calculations)
  typicalCosts: {                  // Reference values shown to users during model creation
    utilities: number;             // Default: 6000
    householdExpenses: number;     // Default: 12000
    autoInsurance: number;         // Default: 2400
    healthInsurance: number;       // Default: 8000
    homeownersInsurance: number;   // Default: 2000
  };
  retirementGrowthRate: number;    // Default: 6.0
  socialSecurityCOLA: number;      // Default: 2.5
  negativeZoneColor?: string;      // Chart color below $0. Default: '#ef4444'
}
```

## Validation

The server checks every scenario and defaults update before writing it, using the schemas in `server/src/validation.ts`. An invalid request gets a `400` with a readable `error` and the problems grouped by field in `details`, and nothing is written.

| Value | Rule |
|---|---|
| Amounts, balances and starting cash | A number, 0 or more |
| Rates | -100 to 100 |
| `increaseRate` | -100 to 100 when `increaseType` is `percent`. Any number when it is `flat`, since it is dollars per year |
| `taxRate`, `estimatedTaxRate` | 0 to 100 |
| Loan `interestRate` | More than 0, up to 100. 0% is not supported yet |
| `termYears` | A whole number from 1 to 50 |
| Years | Whole numbers from 1900 to 2200, with `startYear` no later than `endYear` |
| Named year names | 1 to 50 characters, and different from every other year the scenario can use, ignoring case |
| References | The named year must exist, and `offset` is a whole number from -100 to 100 |
| Scenario length | `endYear` at most 100 years after `startYear` |
| `description` | At most 200 characters |

Unknown fields are kept.

The year rules apply to the result of each reference, so a change to a named year is rejected if it would put a model's start after its end. A change to a shared year is checked against every scenario, and is rejected if it would break any of them or remove a year they use. Nothing is written in that case.

**Older files.** A file saved before these rules existed still loads and calculates as before. The response lists anything that breaks a rule in `problems`, and the UI shows that list. An update is not rejected for a problem the stored file already has in a part that isn't being edited. Each model is one part, and switching it on or off doesn't count as an edit.

**Missing years.** A scenario that refers to a year that doesn't exist returns `422` rather than results without that model. So does a damaged `shared-years.json`. This only happens if files are edited or moved outside Vizor.

**Unusable files.** A scenario that isn't valid JSON, or that would crash or stall the engine, returns `422` with the file name and reason. Missing or invalid values in `defaults.json` are replaced with built-in defaults when it is read.

## Calculation Output

The calculation engine takes a `Scenario` and produces this output, which the frontend uses for charts and tables.

```typescript
interface CalculationOutput {
  scenarioName: string;
  namedYears: YearVariable[];      // Shared and own years, with the values this scenario used
  years: YearData[];
  accountBalances: AccountBalanceYear[];  // Retirement/investment account tracking
}

interface YearData {
  year: number;
  incomes: LineItem[];             // All income line items for this year
  expenses: LineItem[];            // All expense line items for this year
  totalIncome: number;             // Sum of incomes
  totalExpenses: number;           // Sum of expenses (as positive number)
  yearlyNet: number;               // totalIncome - totalExpenses
  cumulativeNet: number;           // Running sum of yearlyNet across all years
}

interface LineItem {
  modelId: string;
  description: string;
  amount: number;
}

interface AccountBalanceYear {
  modelId: string;
  description: string;
  year: number;
  startingBalance: number;
  contributions: number;
  distributions: number;
  distributionIncome: number;      // After-tax distribution amount credited to cash flow income
  growth: number;
  endingBalance: number;
}
```
