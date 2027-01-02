import { createContext, useContext } from 'react';
import type { Model, Scenario, Schedule, StoredModel, YearRef, YearVariable } from '../types/models';

// Mirrors server/src/engine/resolve.ts, which decides the results

/** The shared years, with the scenario's own value where it has one, and then its own years. */
export function namedYears(scenario: Scenario, sharedYears: YearVariable[]): YearVariable[] {
  return [
    ...sharedYears.map((year) => ({ ...year, value: scenario.yearOverrides?.[year.id] ?? year.value })),
    ...(scenario.yearVariables ?? []),
  ];
}

/** The year a reference stands for. NaN if its named year doesn't exist. */
export function resolveYear(ref: YearRef, years: YearVariable[]): number {
  if (typeof ref === 'number') return ref;
  const year = years.find((y) => y.id === ref.var);
  return year ? year.value + (ref.offset ?? 0) : NaN;
}

/** Copies a model with every named year replaced by its value. */
export function resolveModel(model: StoredModel, years: YearVariable[]): Model {
  const range = <T extends { startYear: YearRef; endYear: YearRef }>(part: T) => ({
    ...part,
    startYear: resolveYear(part.startYear, years),
    endYear: resolveYear(part.endYear, years),
  });
  const schedule = (s: Schedule<YearRef> | null) => s && range(s);
  switch (model.type) {
    case 'salary':
    case 'recurring_expense':
    case 'social_security':
      return range(model);
    case 'onetime_expense':
    case 'onetime_income':
      return { ...model, year: resolveYear(model.year, years) };
    case 'mortgage':
    case 'car_loan':
      return { ...model, startYear: resolveYear(model.startYear, years) };
    case 'retirement_account':
      return { ...model, contributions: schedule(model.contributions), distributions: schedule(model.distributions) };
  }
}

/** Ids of the named years a model refers to. */
export function namedYearIds(model: StoredModel): string[] {
  const parts: (object | null)[] = [model];
  if (model.type === 'retirement_account') parts.push(model.contributions, model.distributions);
  return parts
    .flatMap((part) => Object.values(part ?? {}))
    .flatMap((value) => (typeof value === 'object' && value !== null && 'var' in value ? value.var : []));
}

/** "2040", "Joe retires" or "Joe retires − 1". */
export function describeYear(ref: YearRef, years: YearVariable[]): string {
  if (typeof ref === 'number') return String(ref);
  const name = years.find((y) => y.id === ref.var)?.name ?? 'Unknown year';
  const offset = ref.offset ?? 0;
  return offset === 0 ? name : `${name} ${offset < 0 ? '−' : '+'} ${Math.abs(offset)}`;
}

/** The dates of a model that uses named years, or null if it only has literal ones. */
export function describeNamedDates(model: StoredModel, years: YearVariable[]): string | null {
  const describe = (...refs: YearRef[]) =>
    refs.some((ref) => typeof ref === 'object') ? refs.map((ref) => describeYear(ref, years)).join(' – ') : null;
  switch (model.type) {
    case 'onetime_expense':
    case 'onetime_income':
      return describe(model.year);
    case 'mortgage':
    case 'car_loan': {
      const start = describe(model.startYear);
      return start && `from ${start}`;
    }
    case 'retirement_account': {
      const schedules = [['in', model.contributions], ['out', model.distributions]] as const;
      const parts = schedules.flatMap(([label, s]) => {
        const dates = s && describe(s.startYear, s.endYear);
        return dates ? `${label} ${dates}` : [];
      });
      return parts.join(', ') || null;
    }
    default:
      return describe(model.startYear, model.endYear);
  }
}

/** The named years the model forms can offer. */
export const YearsContext = createContext<YearVariable[]>([]);

export function useYears() {
  const years = useContext(YearsContext);
  return { years, resolve: (ref: YearRef) => resolveYear(ref, years) };
}
