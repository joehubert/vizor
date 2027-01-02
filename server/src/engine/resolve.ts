import type { Model, Scenario, StoredModel, YearRef, YearVariable } from '../types.js';

/** A model refers to a named year that doesn't exist. */
export class UnresolvedYearError extends Error {
  constructor(
    readonly modelId: string,
    readonly modelDescription: string,
    readonly field: string,
    readonly varId: string,
  ) {
    super(`"${modelDescription || modelId}" uses a named year that doesn't exist (${field}: ${varId})`);
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** True for a well-formed reference to a named year, whether or not it exists. */
export function isNamedYearRef(value: unknown): value is Exclude<YearRef, number> {
  if (!isObject(value) || typeof value.var !== 'string') return false;
  const { offset = 0 } = value;
  return Number.isInteger(offset) && Math.abs(offset as number) <= 100;
}

function isUsableYear(value: unknown): value is YearVariable {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.value === 'number';
}

/**
 * Every named year a scenario can use: the shared ones, with the scenario's
 * own value where it has one, and then the scenario's own. Skips damaged
 * entries, because this also runs on files that haven't been checked.
 */
export function namedYears(
  scenario: Pick<Scenario, 'yearVariables' | 'yearOverrides'>,
  sharedYears: YearVariable[],
): YearVariable[] {
  const overrides: unknown = scenario.yearOverrides;
  const own: unknown = scenario.yearVariables;
  return [
    ...sharedYears.map((year) => {
      const override = isObject(overrides) && Object.hasOwn(overrides, year.id) ? overrides[year.id] : undefined;
      return { ...year, value: typeof override === 'number' ? override : year.value };
    }),
    ...(Array.isArray(own) ? own.filter(isUsableYear) : []),
  ];
}

/** The year a reference stands for, or undefined if the named year doesn't exist. */
export function resolveYear(ref: YearRef, years: YearVariable[]): number | undefined {
  if (typeof ref === 'number') return ref;
  const year = years.find((y) => y.id === ref.var);
  return year && year.value + (ref.offset ?? 0);
}

/** Copies a model, replacing every year that can be a reference. */
export function mapYearRefs<Y>(model: StoredModel, replace: (ref: YearRef, field: string) => Y): Model<Y> {
  const mapFields = (part: object, prefix: string) => {
    const copy: Record<string, unknown> = { ...part };
    for (const field of ['startYear', 'endYear', 'year']) {
      if (field in copy) copy[field] = replace(copy[field] as YearRef, prefix + field);
    }
    return copy;
  };
  const copy = mapFields(model, '');
  if (model.type === 'retirement_account') {
    for (const field of ['contributions', 'distributions'] as const) {
      const schedule = model[field];
      if (isObject(schedule)) copy[field] = mapFields(schedule, `${field}.`);
    }
  }
  return copy as unknown as Model<Y>;
}

/** Replaces every reference with its year. Throws if a named year doesn't exist. */
export function resolveModels(models: StoredModel[], years: YearVariable[]): Model[] {
  return models.map((model) =>
    mapYearRefs(model, (ref, field) => {
      if (!isNamedYearRef(ref)) return ref as number;
      const year = resolveYear(ref, years);
      if (year === undefined) throw new UnresolvedYearError(model.id, model.description, field, ref.var);
      return year;
    }),
  );
}
