import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculate } from '../engine/calculator.js';
import { namedYears, resolveModels, resolveYear, UnresolvedYearError } from '../engine/resolve.js';
import type { Scenario, StoredModel, YearRef } from '../types.js';
import { findScenarioProblems } from '../validation.js';

const growth = { increaseType: 'percent' as const, increaseRate: 0 };
const retires = { id: 'joe', name: 'Joe retires', value: 2032 };
const at = (offset?: number, id = 'joe'): YearRef => ({ var: id, ...(offset !== undefined && { offset }) });

const pay = (endYear: YearRef = at(-1), startYear: YearRef = 2027): StoredModel => ({
  id: 'pay', type: 'salary', enabled: true, description: 'Pay', amount: 100, startYear, endYear, ...growth,
});
const ira: StoredModel = {
  id: 'ira', type: 'retirement_account', enabled: true, description: 'IRA',
  currentBalance: 1000, balanceAsOfYear: 2027, growthRate: 0,
  contributions: { amount: 1, startYear: 2027, endYear: at(-1), ...growth },
  distributions: { amount: 10, startYear: at(), endYear: 2040, ...growth },
};
const benefit: StoredModel = {
  id: 'ss', type: 'social_security', enabled: true, description: 'SS', annualBenefit: 50,
  startYear: at(3), endYear: 2040, increaseRate: 0,
};
const scenario = (name: string, models: StoredModel[] = [pay()], extra: Partial<Scenario> = {}): Scenario => ({
  id: name.toLowerCase(), name, description: '', basedOn: null, models,
  config: { startYear: 2027, endYear: 2040, cpiRate: 3, startingCashBalance: 0 },
  ...extra,
});

describe('resolving years', () => {
  it('looks up literal years, named years and offsets', () => {
    expect(resolveYear(2030, [retires])).toBe(2030);
    expect(resolveYear(at(), [retires])).toBe(2032);
    expect(resolveYear(at(-1), [retires])).toBe(2031);
    expect(resolveYear(at(0, 'gone'), [retires])).toBeUndefined();
  });

  it('throws when a model uses a year that does not exist', () => {
    expect(() => resolveModels([pay()], [])).toThrow(UnresolvedYearError);
  });

  it("prefers the scenario's own value for a shared year", () => {
    const own = { id: 'own', name: 'Move', value: 2035 };
    expect(namedYears({ yearOverrides: { joe: 2030, other: 1 }, yearVariables: [own] }, [retires]))
      .toEqual([{ ...retires, value: 2030 }, own]);
  });

  it('moves every dependent model with one change and leaves the scenario as it was', () => {
    const plan = scenario('Plan', [pay(), ira, benefit]);
    const copy = structuredClone(plan);
    for (const value of [2032, 2030]) {
      const { years, accountBalances } = calculate(plan, [{ ...retires, value }]);
      const yearsWith = (id: string) => years.filter((y) => y.incomes.some((i) => i.modelId === id)).map((y) => y.year);
      expect(yearsWith('pay').at(-1)).toBe(value - 1);
      expect(yearsWith('ira')[0]).toBe(value);
      expect(yearsWith('ss')[0]).toBe(value + 3);
      expect(accountBalances.filter((b) => b.contributions > 0).at(-1)?.year).toBe(value - 1);
    }
    expect(plan).toEqual(copy);
  });
});

describe('checking named years', () => {
  it.each([
    [pay(at(0, 'gone')), `"Pay": end year uses a named year that doesn't exist`],
    [pay(at(1.5)), '"Pay": end year is not a valid named year'],
    [pay(at(101)), '"Pay": end year is not a valid named year'],
    [pay(at(0), 2035), '"Pay": end year must not be before the start year (now 2032, from "Joe retires"; it starts in 2035)'],
    [pay(2030, at(-1)), '"Pay": end year must not be before the start year (now 2030; it starts in 2031, from "Joe retires" - 1)'],
    [{ ...ira, balanceAsOfYear: at() } as unknown as StoredModel, '"IRA": balance as of year must be a number'],
  ])('explains a bad reference (%#)', (model, message) => {
    expect(findScenarioProblems(scenario('Plan', [model]), [retires])?.messages).toEqual([message]);
  });

  it('checks the years themselves', () => {
    const extra = {
      yearVariables: [{ id: 'a', name: ' joe RETIRES ', value: 2030 }, { id: 'b', name: '', value: 1800 }],
      yearOverrides: { joe: 2030.5 },
    };
    expect(findScenarioProblems(scenario('Plan', [], extra), [retires])?.messages).toHaveLength(4);
    expect(findScenarioProblems(scenario('Plan', [pay()]), [retires])).toBeNull();
  });
});

describe('the years API', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vizor-test-'));
  const scenariosDir = path.join(dataDir, 'scenarios');
  const sharedFile = path.join(dataDir, 'shared-years.json');
  let server: Server;
  let base: string;

  beforeAll(async () => {
    vi.stubEnv('VIZOR_DATA_DIR', dataDir);
    vi.resetModules();
    const { default: scenarios } = await import('../routes/scenarios.js');
    const { default: sharedYears } = await import('../routes/sharedYears.js');
    const app = express();
    app.use(express.json());
    app.use('/api/scenarios', scenarios);
    app.use('/api/shared-years', sharedYears);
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
    fs.mkdirSync(scenariosDir, { recursive: true });
    write(sharedFile, [retires]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const write = (file: string, content: unknown) => fs.writeFileSync(file, JSON.stringify(content));
  const store = (s: Scenario) => write(path.join(scenariosDir, `${s.id}.json`), s);
  const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf-8'));
  async function call(method: string, url: string, payload?: unknown) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    return { status: res.status, body: await res.json() };
  }
  const lastPay = (res: { body: { calculated: { years: { year: number; totalIncome: number }[] } } }) =>
    res.body.calculated.years.filter((y) => y.totalIncome > 0).at(-1)?.year;

  it('moves every scenario that follows a shared year and no others', async () => {
    ['A', 'B'].forEach((name) => store(scenario(name)));
    store(scenario('C', [pay()], { yearOverrides: { joe: 2035 } }));
    const res = await call('PUT', '/scenarios/a/years', { sharedYears: [{ ...retires, value: 2030 }] });
    expect(res.status).toBe(200);
    expect(lastPay(res)).toBe(2029);
    expect(lastPay(await call('GET', '/scenarios/b'))).toBe(2029);
    expect(lastPay(await call('GET', '/scenarios/c'))).toBe(2034);
  });

  it('rejects a shared change that breaks another scenario, without writing anything', async () => {
    store(scenario('A'));
    store(scenario('B', [pay(at(), 2031)]));
    const payload = { sharedYears: [{ ...retires, value: 2030 }], yearOverrides: {} };
    const res = await call('PUT', '/scenarios/a/years', payload);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('scenario "B"');
    expect(read(sharedFile)).toEqual([retires]);
    expect(read(path.join(scenariosDir, 'a.json'))).toEqual(scenario('A'));

    await call('PUT', '/scenarios/b/years', { sharedYears: [retires], yearOverrides: { joe: 2032 } });
    expect((await call('PUT', '/scenarios/a/years', payload)).status).toBe(200);
  });

  it('rejects deleting a used year and a name another scenario has', async () => {
    store(scenario('A', []));
    store(scenario('B', [pay()], { yearVariables: [{ id: 'own', name: 'Move', value: 2030 }] }));
    expect((await call('PUT', '/scenarios/a/years', { sharedYears: [] })).status).toBe(400);
    const clash = [retires, { id: 'x', name: 'move', value: 2030 }];
    expect((await call('PUT', '/scenarios/a/years', { sharedYears: clash })).status).toBe(400);
    expect((await call('PUT', '/scenarios/a/years', {})).status).toBe(400);
    expect(read(sharedFile)).toEqual([retires]);
  });

  it('does not let an older problem elsewhere block a shared change', async () => {
    store(scenario('A'));
    store(scenario('Old', [{ ...pay(2031), amount: -5 } as StoredModel]));
    expect((await call('PUT', '/scenarios/a/years', { sharedYears: [{ ...retires, value: 2030 }] })).status).toBe(200);
  });

  it('keeps references, own years and overrides in a duplicate', async () => {
    const yearVariables = [{ id: 'own', name: 'Move', value: 2030 }];
    store(scenario('A', [pay(at(-1, 'own'))], { yearVariables, yearOverrides: { joe: 2031 } }));
    const res = await call('POST', '/scenarios/a/duplicate', { name: 'Copy' });
    expect(res.status).toBe(201);
    expect(res.body.scenario).toMatchObject({ yearVariables, yearOverrides: { joe: 2031 } });
    expect(lastPay(res)).toBe(2029);
  });

  it('lists who uses and overrides each shared year', async () => {
    store(scenario('A', [pay(), ira]));
    store(scenario('B', [], { yearOverrides: { joe: 2031 } }));
    store(scenario('C', []));
    expect((await call('GET', '/shared-years')).body).toEqual({
      years: [retires],
      uses: [
        { yearId: 'joe', scenarioId: 'a', scenarioName: 'A', models: ['Pay', 'IRA'] },
        { yearId: 'joe', scenarioId: 'b', scenarioName: 'B', models: [], override: 2031 },
      ],
    });
  });

  it('refuses to guess when a year or the shared file is missing or damaged', async () => {
    store(scenario('A'));
    fs.rmSync(sharedFile);
    expect((await call('GET', '/shared-years')).body).toEqual({ years: [], uses: [] });
    const missing = await call('GET', '/scenarios/a');
    expect(missing.status).toBe(422);
    expect(missing.body.error).toContain('"Pay" uses a named year');
    for (const damaged of ['{', '[{"id":"joe","name":"Joe retires","value":"2032"}]']) {
      fs.writeFileSync(sharedFile, damaged);
      expect((await call('GET', '/scenarios/a')).status).toBe(422);
      expect((await call('PUT', '/scenarios/a/years', { sharedYears: [retires] })).status).toBe(422);
      expect(fs.readFileSync(sharedFile, 'utf-8')).toBe(damaged);
    }
  });
});
