import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Scenario, ScenarioSummary, Defaults } from '../types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.VIZOR_DATA_DIR || path.resolve(__dirname, '../../../data');
const SCENARIOS_DIR = path.join(DATA_DIR, 'scenarios');
const DEFAULTS_PATH = path.join(DATA_DIR, 'defaults.json');

function ensureDirectories(): void {
  if (!fs.existsSync(SCENARIOS_DIR)) {
    fs.mkdirSync(SCENARIOS_DIR, { recursive: true });
  }
}

const VALID_ID = /^[a-z0-9-]+$/;
const MAX_SLUG_LENGTH = 100;
// Ids that would clash with a fixed route such as /api/scenarios/compare
const RESERVED_IDS = new Set(['compare']);

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/(^-|-$)/g, '');
}

function uniqueId(name: string, isTaken: (id: string) => boolean): string {
  const base = slugify(name) || 'scenario';
  let id = base;
  for (let n = 2; RESERVED_IDS.has(id) || isTaken(id); n++) {
    id = `${base}-${n}`;
  }
  return id;
}

/**
 * Maps every scenario id to its file name. The id is normally the file name
 * without ".json". Files whose name is not a valid id (for example one copied
 * in by hand as "My Plan.json") are given one, so they stay reachable.
 */
function indexScenarioFiles(): Map<string, string> {
  ensureDirectories();
  const stems = fs
    .readdirSync(SCENARIOS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
  const isUsableId = (stem: string) => VALID_ID.test(stem) && !RESERVED_IDS.has(stem);

  const files = new Map<string, string>();
  for (const stem of stems.filter(isUsableId)) {
    files.set(stem, `${stem}.json`);
  }
  for (const stem of stems.filter((s) => !isUsableId(s))) {
    files.set(uniqueId(stem, (id) => files.has(id)), `${stem}.json`);
  }
  return files;
}

/** Path of an existing scenario, or null if the id is invalid or unknown. */
function findScenarioPath(id: string): string | null {
  const file = VALID_ID.test(id) ? indexScenarioFiles().get(id) : undefined;
  return file ? path.join(SCENARIOS_DIR, file) : null;
}

export function getDefaults(): Defaults {
  const raw = fs.readFileSync(DEFAULTS_PATH, 'utf-8');
  return JSON.parse(raw);
}

export function updateDefaults(defaults: Defaults): Defaults {
  fs.writeFileSync(DEFAULTS_PATH, JSON.stringify(defaults, null, 2));
  return defaults;
}

export function generateUniqueId(name: string): string {
  const files = indexScenarioFiles();
  return uniqueId(name, (id) => files.has(id));
}

export function listScenarios(): ScenarioSummary[] {
  return [...indexScenarioFiles().keys()].map((id) => {
    try {
      return { id, name: getScenario(id)?.name ?? id };
    } catch (err) {
      // One unreadable file must not hide every other scenario
      console.error(`Failed to read scenario "${id}":`, err);
      return { id, name: id };
    }
  });
}

/** True if another scenario already has this name, ignoring case. */
export function isNameTaken(name: string): boolean {
  const normalize = (s: string) => s.trim().toLowerCase();
  return listScenarios().some((s) => normalize(s.name) === normalize(name));
}

export function getScenario(id: string): Scenario | null {
  const filePath = findScenarioPath(id);
  if (!filePath) {
    return null;
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  const scenario = JSON.parse(raw) as Scenario;
  // The file name decides the id. Older files have no id, and a file copied by
  // hand carries the id of its original.
  scenario.id = id;
  if (typeof scenario.name !== 'string' || !scenario.name.trim()) {
    scenario.name = id;
  }
  if (scenario.config.startingCashBalance === undefined) {
    scenario.config.startingCashBalance = 0;
  }
  return scenario;
}

export function saveScenario(id: string, scenario: Scenario): void {
  if (!VALID_ID.test(id)) {
    throw new Error(`Invalid scenario id: ${id}`);
  }
  const filePath = findScenarioPath(id) ?? path.join(SCENARIOS_DIR, `${id}.json`);
  fs.writeFileSync(filePath, JSON.stringify({ ...scenario, id }, null, 2));
}

export function deleteScenario(id: string): boolean {
  const filePath = findScenarioPath(id);
  if (!filePath) {
    return false;
  }
  fs.unlinkSync(filePath);
  return true;
}
