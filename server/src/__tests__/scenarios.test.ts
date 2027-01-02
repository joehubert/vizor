import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculate } from '../engine/calculator.js';
import type { Scenario } from '../types.js';

// Never run these tests against the real data folder
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vizor-test-'));
const scenariosDir = path.join(dataDir, 'scenarios');
let server: Server;
let base: string;

beforeAll(async () => {
  vi.stubEnv('VIZOR_DATA_DIR', dataDir);
  const { default: routes } = await import('../routes/scenarios.js');
  const app = express();
  app.use(express.json());
  app.use('/api/scenarios', routes);
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/scenarios`;
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(() => {
  fs.rmSync(scenariosDir, { recursive: true, force: true });
  fs.mkdirSync(scenariosDir);
});

// A scenario as files and clients held it before ids existed
function body(name: string, amount = 1000) {
  return {
    name,
    description: '',
    config: { startYear: 2027, endYear: 2029, cpiRate: 3, startingCashBalance: 500 },
    basedOn: null,
    models: [{
      id: 'model-1', type: 'salary', enabled: true, description: 'Pay', amount,
      startYear: 2027, endYear: 2029, increaseType: 'percent', increaseRate: 3,
    }],
  };
}

function writeFile(file: string, content: unknown) {
  fs.writeFileSync(path.join(scenariosDir, file), JSON.stringify(content));
}

const readFile = (file: string) => JSON.parse(fs.readFileSync(path.join(scenariosDir, file), 'utf-8'));
const files = () => fs.readdirSync(scenariosDir).sort();

async function call(method: string, url: string, payload?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

describe('creating scenarios', () => {
  it('assigns the id on the server and lists id and name', async () => {
    const res = await call('POST', '', { ...body('Early Retirement'), id: 'mine' });
    expect(res.status).toBe(201);
    expect(res.body.scenario.id).toBe('early-retirement');
    expect((await call('GET', '')).body).toEqual([{ id: 'early-retirement', name: 'Early Retirement' }]);
  });

  it('returns 409 for a name in use, ignoring case, and keeps the original', async () => {
    await call('POST', '', body('My Plan', 1));
    expect((await call('POST', '', body(' my plan ', 2))).status).toBe(409);
    expect(files()).toEqual(['my-plan.json']);
    expect(readFile('my-plan.json').models[0].amount).toBe(1);
  });

  it('keeps different names with the same slug in separate files', async () => {
    await call('POST', '', body('My Plan', 1));
    const second = await call('POST', '', body('my-plan', 2));
    expect(second.body.scenario.id).toBe('my-plan-2');
    expect(readFile('my-plan.json').models[0].amount).toBe(1);
    expect(readFile('my-plan-2.json').models[0].amount).toBe(2);
  });

  it.each(['What if? #2 / 50%', '退職計画', 'Café & "Co"', 'Compare', 'x'.repeat(400)])('round-trips the name %s', async (name) => {
    const { id } = (await call('POST', '', body(name))).body.scenario;
    expect(id).toMatch(/^[a-z0-9-]+$/);
    const loaded = await call('GET', `/${id}`);
    expect(loaded.body.scenario.name).toBe(name);
    expect((await call('GET', `/compare?ids=${id}`)).body[0].scenarioName).toBe(name);
    expect((await call('DELETE', `/${id}`)).status).toBe(204);
    expect(files()).toEqual([]);
  });

  it('rejects a blank name', async () => {
    expect((await call('POST', '', body('  '))).status).toBe(400);
    expect(files()).toEqual([]);
  });
});

describe('updating scenarios', () => {
  it('renames in place without leaving an orphaned file', async () => {
    const { scenario } = (await call('POST', '', body('Old'))).body;
    const res = await call('PUT', '/old', { ...scenario, name: 'New', id: 'ignored' });
    expect(res.body.scenario).toMatchObject({ id: 'old', name: 'New' });
    expect(files()).toEqual(['old.json']);
    expect((await call('GET', '')).body).toEqual([{ id: 'old', name: 'New' }]);
  });

  it('recalculates over the new years when the settings change', async () => {
    await call('POST', '', body('Plan'));
    const { scenario } = (await call('GET', '/plan')).body;
    const config = { startYear: 2026, endYear: 2040, cpiRate: 2.5, startingCashBalance: 900 };
    const res = await call('PUT', '/plan', { ...scenario, name: 'Long Plan', description: 'To 2040', config });
    expect(res.status).toBe(200);
    expect(res.body.calculated.years).toHaveLength(15);
    expect(res.body.calculated.years[0]).toMatchObject({ year: 2026, totalIncome: 0, cashOnHand: 900 });
    expect(readFile('plan.json')).toMatchObject({ name: 'Long Plan', description: 'To 2040', config });
  });

  it('returns 409 when renaming onto another scenario', async () => {
    await call('POST', '', body('A'));
    await call('POST', '', body('B'));
    expect((await call('PUT', '/a', body('b'))).status).toBe(409);
    expect((await call('PUT', '/a', body('a', 7))).status).toBe(200);
  });

  it('returns 404 for unknown and unsafe ids without writing', async () => {
    fs.writeFileSync(path.join(dataDir, 'outside.json'), JSON.stringify(body('Outside')));
    for (const id of ['nope', 'Nope!', encodeURIComponent('../outside')]) {
      expect((await call('GET', `/${id}`)).status).toBe(404);
      expect((await call('PUT', `/${id}`, body('X'))).status).toBe(404);
      expect((await call('DELETE', `/${id}`)).status).toBe(404);
    }
    expect(files()).toEqual([]);
    expect(fs.existsSync(path.join(dataDir, 'outside.json'))).toBe(true);
  });
});

describe('duplicating scenarios', () => {
  it('gives the copy its own id and new model ids', async () => {
    await call('POST', '', body('Base'));
    const res = await call('POST', '/base/duplicate', { name: 'Base: later' });
    expect(res.status).toBe(201);
    expect(res.body.scenario).toMatchObject({ id: 'base-later', name: 'Base: later', basedOn: 'Base' });
    expect(res.body.scenario.models[0].id).not.toBe('model-1');
    expect(readFile('base.json').models[0].id).toBe('model-1');
  });

  it('returns 409 for a name in use and keeps both files', async () => {
    await call('POST', '', body('Base', 1));
    await call('POST', '', body('Other', 2));
    expect((await call('POST', '/base/duplicate', { name: 'OTHER' })).status).toBe(409);
    expect(readFile('other.json').models[0].amount).toBe(2);
  });
});

describe('files saved before ids existed', () => {
  it('loads with the same results and without changing the file', async () => {
    writeFile('my-plan.json', body('My Plan'));
    const before = fs.readFileSync(path.join(scenariosDir, 'my-plan.json'), 'utf-8');
    const { scenario, calculated } = (await call('GET', '/my-plan')).body;
    expect(scenario).toEqual({ ...body('My Plan'), id: 'my-plan' });
    expect(calculated.years).toEqual(calculate(body('My Plan') as unknown as Scenario).years);
    expect(fs.readFileSync(path.join(scenariosDir, 'my-plan.json'), 'utf-8')).toBe(before);
  });

  it('saves to the file it was loaded from when the name does not match', async () => {
    writeFile('example.json', body('sample', 1));
    writeFile('sample.json', body('sample', 2));
    expect((await call('PUT', '/example', body('sample', 3))).status).toBe(200);
    expect(readFile('example.json').models[0].amount).toBe(3);
    expect(readFile('sample.json').models[0].amount).toBe(2);
  });

  it('keeps files reachable when their name is not a valid id', async () => {
    writeFile('My Plan.json', body('My Plan', 1));
    writeFile('compare.json', body('Compare', 2));
    writeFile('.json', body('退職', 3));
    const list = (await call('GET', '')).body as { id: string; name: string }[];
    expect(list.map((s) => s.name).sort()).toEqual(['Compare', 'My Plan', '退職']);
    for (const { id, name } of list) {
      expect((await call('PUT', `/${id}`, body(name, 9))).status).toBe(200);
    }
    expect(files()).toEqual(['.json', 'My Plan.json', 'compare.json']);
    expect(readFile('My Plan.json').models[0].amount).toBe(9);
  });

  it('still lists the others when one file is unreadable', async () => {
    fs.writeFileSync(path.join(scenariosDir, 'broken.json'), '{');
    writeFile('fine.json', body('Fine'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call('GET', '')).body).toEqual([{ id: 'broken', name: 'broken' }, { id: 'fine', name: 'Fine' }]);
    errors.mockRestore();
  });
});
