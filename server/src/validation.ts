import { isDeepStrictEqual } from 'util';
import { z } from 'zod';

const MIN_YEAR = 1900;
const MAX_YEAR = 2200;
const MAX_SPAN = 100;
const MAX_DESCRIPTION = 200;
/** Most years a stored scenario may make the engine loop over. */
const MAX_CALCULABLE_SPAN = 1000;

// ---------------------------------------------------------------------------
// Schemas
//
// These only check data, and what is saved is the original input. Objects are
// loose so that fields this version doesn't know about are kept, not rejected.
// ---------------------------------------------------------------------------

const number = () => z.number('must be a number');
const between = (min: number, max: number) => {
  const message = `must be between ${min} and ${max}`;
  return number().min(min, message).max(max, message);
};

const amount = number().min(0, 'must be 0 or more');
const rate = between(-100, 100);
const taxRate = between(0, 100);
const year = between(MIN_YEAR, MAX_YEAR).refine(Number.isInteger, 'must be a whole number');
const description = z
  .string('must be text')
  .max(MAX_DESCRIPTION, `must be at most ${MAX_DESCRIPTION} characters`);

interface YearRange { startYear: number; endYear: number }
const startsBeforeEnd = (range: YearRange) => range.startYear <= range.endYear;
const END_BEFORE_START = { path: ['endYear'], message: 'must not be before the start year' };

// A percent increase is a rate, but a flat increase is dollars per year
const growth = {
  increaseType: z.enum(['percent', 'flat'], 'must be "percent" or "flat"'),
  increaseRate: number(),
};
const isPercentInRange = (g: { increaseType: string; increaseRate: number }) =>
  g.increaseType !== 'percent' || rate.safeParse(g.increaseRate).success;
const PERCENT_OUT_OF_RANGE = { path: ['increaseRate'], message: 'must be between -100 and 100 percent' };

const scheduleSchema = z
  .looseObject({
    amount,
    startYear: year,
    endYear: year,
    ...growth,
    taxRate: taxRate.optional(),
  }, 'must be a schedule')
  .refine(startsBeforeEnd, END_BEFORE_START)
  .refine(isPercentInRange, PERCENT_OUT_OF_RANGE);

const modelBase = {
  id: z.string('must be text').min(1, 'is missing'),
  enabled: z.boolean('must be true or false'),
  description,
};

const recurring = { ...modelBase, amount, startYear: year, endYear: year, ...growth };
const oneTime = { ...modelBase, amount, year };
const loan = {
  ...modelBase,
  loanAmount: amount,
  // The payment formula divides by zero at 0%. Allow 0 once it handles that.
  interestRate: number()
    .gt(0, 'must be more than 0, because 0% loans are not supported yet')
    .max(100, 'must be at most 100'),
  termYears: between(1, 50).refine(Number.isInteger, 'must be a whole number'),
  startYear: year,
};

const modelSchema = z.discriminatedUnion('type', [
  z.looseObject({ type: z.literal('salary'), ...recurring })
    .refine(startsBeforeEnd, END_BEFORE_START)
    .refine(isPercentInRange, PERCENT_OUT_OF_RANGE),
  z.looseObject({ type: z.literal('recurring_expense'), ...recurring })
    .refine(startsBeforeEnd, END_BEFORE_START)
    .refine(isPercentInRange, PERCENT_OUT_OF_RANGE),
  z.looseObject({ type: z.literal('onetime_expense'), ...oneTime }),
  z.looseObject({ type: z.literal('onetime_income'), ...oneTime }),
  z.looseObject({ type: z.literal('mortgage'), ...loan }),
  z.looseObject({ type: z.literal('car_loan'), ...loan }),
  z.looseObject({
    type: z.literal('retirement_account'),
    ...modelBase,
    currentBalance: amount,
    balanceAsOfYear: year,
    growthRate: rate,
    contributions: scheduleSchema.nullish(),
    distributions: scheduleSchema.nullish(),
  }),
  z.looseObject({
    type: z.literal('social_security'),
    ...modelBase,
    annualBenefit: amount,
    startYear: year,
    endYear: year,
    increaseRate: rate,
  }).refine(startsBeforeEnd, END_BEFORE_START),
], 'is not a model type Vizor knows');

const scenarioConfigSchema = z
  .looseObject({
    startYear: year,
    endYear: year,
    cpiRate: rate,
    startingCashBalance: amount.optional(),
  }, 'are missing')
  .refine(startsBeforeEnd, END_BEFORE_START)
  .refine((c) => c.endYear - c.startYear <= MAX_SPAN, {
    path: ['endYear'],
    message: `must be at most ${MAX_SPAN} years after the start year`,
  });

const scenarioSchema = z.looseObject({
  name: z.string('must be text').trim().min(1, 'is required'),
  description: description.nullish(),
  config: scenarioConfigSchema,
  basedOn: z.string('must be text').nullish(),
  models: z.array(modelSchema, 'must be a list'),
});

const defaultsSchema = z.looseObject({
  cpiRate: rate,
  estimatedTaxRate: taxRate,
  typicalCosts: z.looseObject({
    utilities: amount,
    householdExpenses: amount,
    autoInsurance: amount,
    healthInsurance: amount,
    homeownersInsurance: amount,
  }, 'are missing'),
  retirementGrowthRate: rate,
  socialSecurityCOLA: rate,
  negativeZoneColor: z.string('must be a color').max(50, 'must be a color').optional(),
}, 'must be an object');

// ---------------------------------------------------------------------------
// Readable messages
// ---------------------------------------------------------------------------

type Issue = z.core.$ZodIssue;

const FIELD_LABELS: Record<string, string> = {
  config: 'scenario settings',
  cpiRate: 'CPI rate',
  termYears: 'term (years)',
  balanceAsOfYear: 'balance as of year',
  socialSecurityCOLA: 'Social Security COLA',
  typicalCosts: 'typical costs',
};

/** "startYear" becomes "start year". */
function fieldLabel(key: PropertyKey): string {
  const name = String(key);
  return FIELD_LABELS[name] ?? name.replace(/([A-Z])/g, ' $1').toLowerCase();
}

function valueAt(root: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown> | null | undefined)?.[key], root);
}

function describeIssue(root: unknown, issue: Issue): string {
  const { path } = issue;
  const isModel = path[0] === 'models' && path.length > 1;
  const fields = isModel ? path.slice(2) : path.length > 1 && path[0] === 'config' ? path.slice(1) : path;
  const value = valueAt(root, path);
  const shown = typeof value === 'number' || (typeof value === 'string' && value.length <= 40)
    ? ` (now ${value === '' ? 'blank' : value})`
    : '';
  const text = `${fields.map(fieldLabel).join(' ') || 'this'} ${issue.message}${shown}`;
  if (!isModel) return text.charAt(0).toUpperCase() + text.slice(1);

  const label = valueAt(root, [...path.slice(0, 2), 'description']);
  const name = typeof label === 'string' && label.trim() ? `"${label.slice(0, 60)}"` : `Model ${Number(path[1]) + 1}`;
  return `${name}: ${text}`;
}

export interface Problems {
  /** One readable sentence per problem. */
  messages: string[];
  /** The same problems grouped by top-level field. */
  details: z.core.$ZodFlattenedError<unknown>;
}

function toProblems(root: unknown, issues: Issue[]): Problems | null {
  if (issues.length === 0) return null;
  return {
    messages: issues.map((issue) => describeIssue(root, issue)),
    details: z.flattenError(new z.core.$ZodError(issues)),
  };
}

/** Body of a 400 response. */
export function validationError({ messages, details }: Problems) {
  return { error: `Not saved. ${messages.join('; ')}.`, details };
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

/** The part of a scenario the user has to edit to fix an issue. */
function partWithIssue(scenario: unknown, path: PropertyKey[]): unknown {
  const [section, key] = path;
  if (section === 'config' && key !== undefined && key !== 'startingCashBalance') {
    return { ...(valueAt(scenario, ['config']) as object), startingCashBalance: null };
  }
  return valueAt(scenario, path.slice(0, 2));
}

/** True if the stored scenario already had this issue and its part is unedited. */
function isUnchanged(issue: Issue, scenario: unknown, stored: unknown): boolean {
  const part = partWithIssue(scenario, issue.path);
  if (issue.path[0] !== 'models' || issue.path.length < 2) {
    return isDeepStrictEqual(part, partWithIssue(stored, issue.path));
  }
  // Models can move within the list, and switching one off is not an edit
  const storedModels = valueAt(stored, ['models']);
  const ignoreEnabled = (model: unknown) =>
    issue.path[2] === 'enabled' ? model : { ...(model as object), enabled: null };
  return Array.isArray(storedModels)
    && storedModels.some((model) => isDeepStrictEqual(ignoreEnabled(model), ignoreEnabled(part)));
}

/**
 * Checks a scenario against the rules. Returns null if it is valid.
 *
 * Files saved before these rules existed can break them. Pass the stored
 * scenario to overlook problems it already has in parts that are not being
 * edited. Otherwise one old model would block every other edit, and two would
 * block each other from being fixed.
 */
export function findScenarioProblems(scenario: unknown, stored?: unknown): Problems | null {
  const issues = scenarioSchema.safeParse(scenario).error?.issues ?? [];
  return toProblems(
    scenario,
    stored === undefined ? issues : issues.filter((issue) => !isUnchanged(issue, scenario, stored)),
  );
}

export function findDefaultsProblems(defaults: unknown): Problems | null {
  return toProblems(defaults, defaultsSchema.safeParse(defaults).error?.issues ?? []);
}

/** Replaces each missing or invalid default with its fallback and keeps the rest. */
export function repairDefaults<T extends { typicalCosts: object }>(raw: unknown, fallback: T): T {
  const issues = defaultsSchema.safeParse(raw).error?.issues ?? [];
  if (issues.length === 0) return raw as T;
  if (issues.some((issue) => issue.path.length === 0)) return fallback;

  const repaired = structuredClone(raw) as Record<PropertyKey, unknown>;
  for (const { path } of issues) {
    const parent = valueAt(repaired, path.slice(0, -1)) as Record<PropertyKey, unknown>;
    parent[path[path.length - 1]] = structuredClone(valueAt(fallback, path));
  }
  return repaired as unknown as T;
}

/**
 * Explains why a stored scenario can't be calculated at all, or returns null.
 * Much looser than the rules above, because existing files must keep working.
 * It only stops data that would crash the engine or keep it looping.
 */
export function findFatalProblem(scenario: unknown): string | null {
  const config = valueAt(scenario, ['config']);
  const models = valueAt(scenario, ['models']);
  if (typeof config !== 'object' || config === null) return 'it has no settings ("config")';
  if (!Array.isArray(models) || models.some((m) => typeof m !== 'object' || m === null)) {
    return 'its "models" list is missing or damaged';
  }
  const { startYear, endYear } = config as Record<string, unknown>;
  if (typeof startYear !== 'number' || typeof endYear !== 'number') {
    return 'its start or end year is not a number';
  }
  if (endYear - startYear > MAX_CALCULABLE_SPAN) return 'it covers too many years';
  const tooOld = models.find((m) => m.type === 'retirement_account' && endYear - m.balanceAsOfYear > MAX_CALCULABLE_SPAN);
  if (tooOld) return `the balance year of "${tooOld.description}" is too far in the past`;
  return null;
}
