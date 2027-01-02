import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findScenarioProblems } from '../validation.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vizor-test-'));
const scenarioFile = path.join(dataDir, 'scenarios', 'plan.json');
const defaultsFile = path.join(dataDir, 'defaults.json');
const shippedDefaults = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../data/defaults.json'), 'utf-8'));
let server: Server;
let base: string;

beforeAll(async () => {
  vi.stubEnv('VIZOR_DATA_DIR', dataDir);
  const { default: scenarios } = await import('../routes/scenarios.js');
  const { default: defaults } = await import('../routes/defaults.js');
  const app = express();
  app.use(express.json());
  app.use('/api/scenarios', scenarios);
  app.use('/api/defaults', defaults);
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(scenarioFile), { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const common = { enabled: true };
const growth = { increaseType: 'percent', increaseRate: 3 };
const range = { startYear: 2027, endYear: 2030 };
const schedule = { amount: 100, ...range, ...growth };
type Fields = Record<string, unknown>;
const models: Record<string, Fields> = {
  salary: { ...common, id: 'a', type: 'salary', description: 'Pay', amount: 1, ...range, ...growth },
  expense: { ...common, id: 'b', type: 'recurring_expense', description: 'Food', amount: 1, ...range, ...growth },
  onetimeExpense: { ...common, id: 'c', type: 'onetime_expense', description: 'Roof', amount: 1, year: 2028 },
  onetimeIncome: { ...common, id: 'd', type: 'onetime_income', description: 'Gift', amount: 1, year: 2028 },
  mortgage: { ...common, id: 'e', type: 'mortgage', description: 'House', loanAmount: 1, interestRate: 5, termYears: 30, startYear: 2020 },
  car: { ...common, id: 'f', type: 'car_loan', description: 'Car', loanAmount: 1000, interestRate: 5, termYears: 3, startYear: 2027 },
  account: {
    ...common, id: 'g', type: 'retirement_account', description: 'IRA', currentBalance: 1, balanceAsOfYear: 2026,
    growthRate: 6, contributions: null, distributions: { ...schedule, taxRate: 20 },
  },
  benefit: { ...common, id: 'h', type: 'social_security', description: 'SS', annualBenefit: 1, ...range, increaseRate: 2.5 },
};
const scenario = (list: Fields[] = Object.values(models), config: Fields = {}): Fields => ({
  name: 'Plan', description: '', basedOn: null, models: list,
  config: { startYear: 2027, endYear: 2030, cpiRate: 3, startingCashBalance: 0, ...config },
});

const write = (file: string, content: unknown) => fs.writeFileSync(file, JSON.stringify(content));
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf-8'));
async function call(method: string, url: string, payload?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json() };
}

describe('scenario rules', () => {
  it('accepts every model type', () => {
    expect(findScenarioProblems(scenario())).toBeNull();
  });

  it.each<[string, Fields, string]>([
    ['salary', { amount: -1 }, '"Pay": amount must be 0 or more (now -1)'],
    ['salary', { amount: null }, '"Pay": amount must be a number'],
    ['salary', { amount: '5' }, '"Pay": amount must be a number (now 5)'],
    ['salary', { endYear: 2026 }, '"Pay": end year must not be before the start year (now 2026)'],
    ['salary', { startYear: 2027.5 }, '"Pay": start year must be a whole number (now 2027.5)'],
    ['salary', { increaseRate: 101 }, '"Pay": increase rate must be between -100 and 100 percent (now 101)'],
    ['salary', { increaseType: 'x' }, '"Pay": increase type must be "percent" or "flat" (now x)'],
    ['salary', { description: 'x'.repeat(201) }, `"${'x'.repeat(60)}": description must be at most 200 characters`],
    ['salary', { description: '', amount: -1 }, 'Model 1: amount must be 0 or more (now -1)'],
    ['salary', { type: 'lottery' }, '"Pay": type is not a model type Vizor knows (now lottery)'],
    ['onetimeExpense', { year: 2201 }, '"Roof": year must be between 1900 and 2200 (now 2201)'],
    ['car', { termYears: 2.5 }, '"Car": term (years) must be a whole number (now 2.5)'],
    ['mortgage', { termYears: 51 }, '"House": term (years) must be between 1 and 50 (now 51)'],
    ['car', { interestRate: 0 }, '"Car": interest rate must be more than 0, because 0% loans are not supported yet (now 0)'],
    ['account', { growthRate: -101 }, '"IRA": growth rate must be between -100 and 100 (now -101)'],
    ['account', { distributions: { ...schedule, taxRate: 101 } }, '"IRA": distributions tax rate must be between 0 and 100 (now 101)'],
    ['account', { contributions: { ...schedule, endYear: 2000 } }, '"IRA": contributions end year must not be before the start year (now 2000)'],
    ['benefit', { endYear: 2026 }, '"SS": end year must not be before the start year (now 2026)'],
  ])('rejects %s with %j', (key, change, message) => {
    expect(findScenarioProblems(scenario([{ ...models[key], ...change }]))?.messages).toEqual([message]);
  });

  it('treats a flat increase as dollars, not a percentage', () => {
    expect(findScenarioProblems(scenario([{ ...models.salary, increaseType: 'flat', increaseRate: 500 }]))).toBeNull();
  });

  it.each<[Fields, string]>([
    [{ endYear: 2020 }, 'End year must not be before the start year (now 2020)'],
    [{ endYear: 2128 }, 'End year must be at most 100 years after the start year (now 2128)'],
    [{ startingCashBalance: -5 }, 'Starting cash balance must be 0 or more (now -5)'],
  ])('rejects settings %j', (config, message) => {
    expect(findScenarioProblems(scenario([], config))?.messages).toEqual([message]);
  });
});

describe('saving scenarios', () => {
  const bad = [
    { ...scenario(), config: undefined },
    { ...scenario(), models: 'none' },
    { ...scenario(), models: [null] },
    scenario([], { endYear: 1e9 }),
    scenario([{ ...models.salary, amount: 'lots' }]),
  ];

  it('returns 400 and writes nothing for a bad new scenario', async () => {
    for (const payload of bad) {
      const res = await call('POST', '/scenarios', payload);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/^Not saved\. /);
      expect(res.body.details.fieldErrors).toBeDefined();
    }
    expect(fs.readdirSync(path.dirname(scenarioFile))).toEqual([]);
  });

  it('returns 400 and keeps the file for a bad update', async () => {
    write(scenarioFile, scenario());
    for (const payload of bad) {
      expect((await call('PUT', '/scenarios/plan', payload)).status).toBe(400);
    }
    expect(read(scenarioFile)).toEqual(scenario());
  });

  it('keeps fields it does not know and leaves no temporary file', async () => {
    const payload = { ...scenario([{ ...models.salary, note: 'x' }]), extra: 1 };
    expect((await call('POST', '/scenarios', payload)).status).toBe(201);
    expect(read(scenarioFile)).toEqual({ ...payload, id: 'plan' });
    expect(fs.readdirSync(path.dirname(scenarioFile))).toEqual(['plan.json']);
  });
});

describe('files saved before the rules existed', () => {
  const badCar = { ...models.car, termYears: 2.5 };
  const badPay = { ...models.salary, endYear: 2026 };
  const old = scenario([badCar, badPay, models.expense], { cpiRate: 500 });
  const withModels = (...list: Fields[]) => ({ ...old, models: list });
  beforeEach(() => write(scenarioFile, old));

  it('opens, calculates and lists what to correct', async () => {
    const { status, body } = await call('GET', '/scenarios/plan');
    expect(status).toBe(200);
    expect(body.calculated.years).toHaveLength(4);
    expect(body.problems).toHaveLength(3);
  });

  it('allows other edits, including switching off a model with a problem', async () => {
    const edited = {
      ...withModels({ ...models.expense, amount: 9 }, { ...badCar, enabled: false }, badPay),
      config: { ...(old.config as Fields), startingCashBalance: 7 },
    };
    expect((await call('PUT', '/scenarios/plan', edited)).status).toBe(200);
    expect(read(scenarioFile)).toMatchObject(edited);
  });

  it('lets problems be fixed or deleted one at a time', async () => {
    const fixed = { ...badCar, termYears: 3 };
    const first = await call('PUT', '/scenarios/plan', withModels(fixed, badPay, models.expense));
    expect(first.status).toBe(200);
    expect(first.body.problems).toHaveLength(2);
    const second = await call('PUT', '/scenarios/plan', withModels(fixed, models.expense));
    expect(second.body.problems).toHaveLength(1);
  });

  it('rejects an edit that leaves the edited model invalid, or adds a new problem', async () => {
    const res = await call('PUT', '/scenarios/plan', withModels({ ...badCar, loanAmount: 5 }, badPay));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Not saved. "Car": term (years) must be a whole number (now 2.5).');
    expect((await call('PUT', '/scenarios/plan', withModels(badCar, badPay, { ...models.expense, amount: -1 }))).status).toBe(400);
    expect(read(scenarioFile)).toEqual(old);
  });

  it('can be duplicated', async () => {
    const res = await call('POST', '/scenarios/plan/duplicate', { name: 'Copy' });
    expect(res.status).toBe(201);
    expect(res.body.problems).toHaveLength(3);
  });
});

describe('files that cannot be calculated', () => {
  it.each([
    ['{"name": "Plan", "conf', 'not valid JSON'],
    ['null', 'no settings'],
    [JSON.stringify({ name: 'Plan', models: [] }), 'no settings'],
    [JSON.stringify(scenario([], { endYear: 1e9 })), 'too many years'],
    [JSON.stringify(scenario([{ ...models.account, balanceAsOfYear: -1e9 }])), 'too far in the past'],
  ])('names the file and the reason: %s', async (content, reason) => {
    fs.writeFileSync(scenarioFile, content);
    for (const url of ['/scenarios/plan', '/scenarios/compare?ids=plan']) {
      const res = await call('GET', url);
      expect(res.status).toBe(422);
      expect(res.body.error).toContain('plan.json');
      expect(res.body.error).toContain(reason);
    }
    expect((await call('GET', '/scenarios')).status).toBe(200);
  });
});

describe('defaults', () => {
  it('saves valid defaults, including the chart color', async () => {
    const payload = { ...shippedDefaults, cpiRate: 2, negativeZoneColor: '#000000' };
    expect(await call('PUT', '/defaults', payload)).toEqual({ status: 200, body: payload });
    expect((await call('GET', '/defaults')).body).toEqual(payload);
    expect(fs.existsSync(`${defaultsFile}.tmp`)).toBe(false);
  });

  it('returns 400 and keeps the file for bad defaults', async () => {
    write(defaultsFile, shippedDefaults);
    for (const payload of [{}, [], { ...shippedDefaults, typicalCosts: null }, { ...shippedDefaults, estimatedTaxRate: 101 }]) {
      expect((await call('PUT', '/defaults', payload)).status).toBe(400);
    }
    expect(read(defaultsFile)).toEqual(shippedDefaults);
  });

  it('falls back to built-in defaults when the file is corrupt or missing', async () => {
    expect((await call('GET', '/defaults')).body).toEqual(shippedDefaults);
    for (const content of ['{"cpiRate": 3, "typ', 'null', '[]']) {
      fs.writeFileSync(defaultsFile, content);
      expect((await call('GET', '/defaults')).body).toEqual(shippedDefaults);
    }
  });

  it('replaces only the values it cannot use', async () => {
    const { typicalCosts } = shippedDefaults;
    write(defaultsFile, { ...shippedDefaults, cpiRate: 4, estimatedTaxRate: 'x', typicalCosts: { ...typicalCosts, utilities: -1, autoInsurance: 99 } });
    expect((await call('GET', '/defaults')).body).toEqual({
      ...shippedDefaults, cpiRate: 4, typicalCosts: { ...typicalCosts, autoInsurance: 99 },
    });
  });
});
