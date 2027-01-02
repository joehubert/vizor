import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Scenario, ScenarioSummary, Defaults, YearVariable } from '../types.js';
import { findDefaultsProblems, findFatalProblem, findSharedYearsProblems, repairDefaults } from '../validation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.VIZOR_DATA_DIR || path.resolve(__dirname, '../../../data');
const SCENARIOS_DIR = path.join(DATA_DIR, 'scenarios');
const DEFAULTS_PATH = path.join(DATA_DIR, 'defaults.json');
const SHARED_YEARS_PATH = path.join(DATA_DIR, 'shared-years.json');

// Used for any default that is missing or unusable in defaults.json
const FALLBACK_DEFAULTS: Defaults = {
  cpiRate: 3,
  estimatedTaxRate: 25,
  typicalCosts: {
    utilities: 6000,
    householdExpenses: 12000,
    autoInsurance: 2400,
    healthInsurance: 8000,
    homeownersInsurance: 2000,
  },
  retirementGrowthRate: 6,
  socialSecurityCOLA: 2.5,
  negativeZoneColor: '#ef4444',
};

/** A scenario or shared years file that can't be used. The message is meant for the user. */
export class DataFileError extends Error {
  constructor(filePath: string, reason: string) {
    super(`Can't open data/${path.relative(DATA_DIR, filePath)}: ${reason}. Fix the file in a text editor or restore a backup.`);
  }
}

/**
 * Replaces the file in one step, so a crash part-way through a write can't
 * leave it truncated.
 */
function writeJSON(filePath: string, data: unknown): void {
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
  fs.renameSync(tempPath, filePath);
}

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
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(DEFAULTS_PATH, 'utf-8'));
  } catch (err) {
    console.error('Failed to read defaults.json, using built-in defaults:', err);
    return structuredClone(FALLBACK_DEFAULTS);
  }
  const problems = findDefaultsProblems(raw);
  if (problems) {
    console.error('Replacing unusable values from defaults.json:', problems.messages.join('; '));
  }
  return repairDefaults(raw, FALLBACK_DEFAULTS);
}

export function updateDefaults(defaults: Defaults): Defaults {
  writeJSON(DEFAULTS_PATH, defaults);
  return defaults;
}

/** The named years every scenario can use. There are none until the file exists. */
export function getSharedYears(): YearVariable[] {
  if (!fs.existsSync(SHARED_YEARS_PATH)) return [];
  let years: unknown;
  try {
    years = JSON.parse(fs.readFileSync(SHARED_YEARS_PATH, 'utf-8'));
  } catch {
    throw new DataFileError(SHARED_YEARS_PATH, 'it is not valid JSON');
  }
  // Guessing at a damaged year would silently change every scenario's results
  const problems = findSharedYearsProblems(years);
  if (problems) throw new DataFileError(SHARED_YEARS_PATH, problems.messages.join('; '));
  return years as YearVariable[];
}

export function saveSharedYears(years: YearVariable[]): void {
  ensureDirectories();
  writeJSON(SHARED_YEARS_PATH, years);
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

/** Every scenario that can be opened. */
export function getReadableScenarios(): Scenario[] {
  return [...indexScenarioFiles().keys()].flatMap((id) => {
    try {
      return getScenario(id) ?? [];
    } catch {
      return []; // listScenarios logs these, and opening one explains what is wrong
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
  let scenario: Scenario;
  try {
    scenario = JSON.parse(raw);
  } catch {
    throw new DataFileError(filePath, 'it is not valid JSON');
  }
  const fatalProblem = findFatalProblem(scenario);
  if (fatalProblem) {
    throw new DataFileError(filePath, fatalProblem);
  }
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
  writeJSON(filePath, { ...scenario, id });
}

export function deleteScenario(id: string): boolean {
  const filePath = findScenarioPath(id);
  if (!filePath) {
    return false;
  }
  fs.unlinkSync(filePath);
  return true;
}
