import type { Model, ScenarioSummary } from '../types/models';

export function scenarioUrl(id: string): string {
  return `/api/scenarios/${encodeURIComponent(id)}`;
}

/** The scenario's name, with its id added when another scenario has the same name. */
export function scenarioLabel(scenario: ScenarioSummary, all: ScenarioSummary[]): string {
  const isShared = all.some((s) => s.id !== scenario.id && s.name === scenario.name);
  return isShared ? `${scenario.name} (${scenario.id})` : scenario.name;
}

/** Same rule as the server: names must differ by more than case. */
export function isNameTaken(name: string, all: ScenarioSummary[]): boolean {
  const normalized = name.trim().toLowerCase();
  return all.some((s) => s.name.trim().toLowerCase() === normalized);
}

// Same limits as server/src/validation.ts
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;
const MAX_SPAN = 100;
export const MAX_DESCRIPTION = 200;

/** Checks text typed into a number field. Returns a message, or null if it is fine. */
export function numberError(text: string, min: number, max = Infinity): string | null {
  if (text.trim() === '' || !Number.isFinite(Number(text))) return 'Enter a number.';
  const value = Number(text);
  if (value >= min && value <= max) return null;
  return max === Infinity ? `Must be ${min} or more.` : `Must be between ${min} and ${max}.`;
}

/** Checks text typed into a year field. */
export function yearError(text: string): string | null {
  return numberError(text, MIN_YEAR, MAX_YEAR)
    ?? (Number.isInteger(Number(text)) ? null : 'Must be a whole number.');
}

/** Checks the text of a scenario's start and end year fields. */
export function yearRangeErrors(startYear: string, endYear: string) {
  const errors = { startYear: yearError(startYear), endYear: yearError(endYear) };
  if (!errors.startYear && !errors.endYear) {
    const span = Number(endYear) - Number(startYear);
    if (span < 0) errors.endYear = 'Must not be before the start year.';
    else if (span > MAX_SPAN) errors.endYear = `Must be at most ${MAX_SPAN} years after the start year.`;
  }
  return errors;
}

/** First and last year a model can affect. */
function activeYears(model: Model): [number, number] {
  switch (model.type) {
    case 'onetime_income':
    case 'onetime_expense':
      return [model.year, model.year];
    case 'mortgage':
    case 'car_loan':
      return [model.startYear, model.startYear + model.termYears - 1];
    case 'retirement_account':
      return [model.balanceAsOfYear, Infinity]; // An earlier balance carries forward
    default:
      return [model.startYear, model.endYear];
  }
}

/** Models that have no effect in any year of the range. */
export function modelsOutsideRange(models: Model[], startYear: number, endYear: number): Model[] {
  return models.filter((model) => {
    const [first, last] = activeYears(model);
    return last < startYear || first > endYear;
  });
}
