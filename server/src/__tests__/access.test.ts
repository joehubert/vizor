import type { AddressInfo } from 'net';
import type { Server } from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getAllowedOrigins, restrictOrigins } from '../access.js';

const ALLOWED = 'http://localhost:5173';
let server: Server;
let url: string;
let writes = 0;

beforeAll(async () => {
  const app = express();
  app.use(restrictOrigins([ALLOWED]));
  app.get('/', (_req, res) => { res.json({ ok: true }); });
  app.post('/', (_req, res) => { writes++; res.status(201).json({ ok: true }); });
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => { server.close(); });
beforeEach(() => { writes = 0; });

describe('restrictOrigins', () => {
  it('lets the client origin read and write', async () => {
    const res = await fetch(url, { method: 'POST', headers: { Origin: ALLOWED } });
    expect(res.status).toBe(201);
    expect(res.headers.get('access-control-allow-origin')).toBe(ALLOWED);
    expect(writes).toBe(1);
  });

  it('lets requests without an Origin header through', async () => {
    expect((await fetch(url)).status).toBe(200);
  });

  it.each(['https://evil.example', 'null'])('blocks reads and writes from %s', async (origin) => {
    for (const method of ['GET', 'POST', 'OPTIONS']) {
      const res = await fetch(url, { method, headers: { Origin: origin } });
      expect(res.status).toBe(403);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
    expect(writes).toBe(0);
  });
});

describe('getAllowedOrigins', () => {
  it('splits and trims a comma-separated list', () => {
    expect(getAllowedOrigins('http://a.test, http://b.test')).toEqual(['http://a.test', 'http://b.test']);
  });

  it('falls back to the local client when empty', () => {
    expect(getAllowedOrigins('')).toContain(ALLOWED);
  });
});
