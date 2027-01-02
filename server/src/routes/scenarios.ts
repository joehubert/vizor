import { randomUUID } from 'crypto';
import { Router, type Response } from 'express';
import {
  DataFileError,
  deleteScenario,
  generateUniqueId,
  getReadableScenarios,
  getScenario,
  getSharedYears,
  isNameTaken,
  listScenarios,
  saveScenario,
  saveSharedYears,
} from '../data/fileStore.js';
import { calculate } from '../engine/calculator.js';
import { UnresolvedYearError } from '../engine/resolve.js';
import type { Scenario, YearVariable } from '../types.js';
import { findScenarioProblems, findSharedYearsProblems, validationError } from '../validation.js';

const router = Router();

/** Returns the trimmed name, or null if it is missing or blank. */
function readName(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function nameTakenError(name: string) {
  return { error: `A scenario named "${name}" already exists. Choose a different name.` };
}

/**
 * A scenario with its results, plus anything in it that breaks the current
 * rules. Only files saved before those rules existed have such problems.
 */
function toResponse(scenario: Scenario, sharedYears: YearVariable[]) {
  return {
    scenario,
    calculated: calculate(scenario, sharedYears),
    problems: findScenarioProblems(scenario, sharedYears)?.messages ?? [],
    sharedYears,
  };
}

function sendError(res: Response, err: unknown, message: string) {
  console.error(`${message}:`, err);
  if (err instanceof UnresolvedYearError) {
    // Leaving the model out would give wrong results that look right
    res.status(422).json({
      error: `${err.message}. Correct the scenario's file in data/scenarios, or restore it and data/shared-years.json from a backup.`,
    });
    return;
  }
  if (err instanceof DataFileError) {
    res.status(422).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: message });
}

// List the id and name of every scenario
router.get('/', (_req, res) => {
  try {
    res.json(listScenarios());
  } catch (err) {
    sendError(res, err, 'Failed to list scenarios');
  }
});

// Compare multiple scenarios
router.get('/compare', (req, res) => {
  try {
    const idsParam = req.query.ids;
    if (!idsParam || typeof idsParam !== 'string') {
      res.status(400).json({ error: 'ids query parameter required' });
      return;
    }
    const ids = idsParam.split(',');
    const sharedYears = getSharedYears();
    const results = ids.map((id) => {
      const scenario = getScenario(id.trim());
      if (!scenario) return null;
      return calculate(scenario, sharedYears);
    }).filter(Boolean);
    res.json(results);
  } catch (err) {
    sendError(res, err, 'Failed to compare scenarios');
  }
});

// Get scenario + calculated output
router.get('/:id', (req, res) => {
  try {
    const scenario = getScenario(req.params.id);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json(toResponse(scenario, getSharedYears()));
  } catch (err) {
    sendError(res, err, 'Failed to load scenario');
  }
});

// Create new scenario
router.post('/', (req, res) => {
  try {
    const name = readName(req.body?.name);
    if (!name) {
      res.status(400).json({ error: 'Scenario name is required' });
      return;
    }
    if (isNameTaken(name)) {
      res.status(409).json(nameTakenError(name));
      return;
    }
    const scenario: Scenario = { ...req.body, id: generateUniqueId(name), name };
    const sharedYears = getSharedYears();
    const problems = findScenarioProblems(scenario, sharedYears);
    if (problems) {
      res.status(400).json(validationError(problems));
      return;
    }
    const response = toResponse(scenario, sharedYears);
    saveScenario(scenario.id, scenario);
    res.status(201).json(response);
  } catch (err) {
    sendError(res, err, 'Failed to create scenario');
  }
});

// Update scenario. The URL decides which file is written, so a rename only
// changes the name inside it.
router.put('/:id', (req, res) => {
  try {
    const existing = getScenario(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    const name = readName(req.body?.name);
    if (!name) {
      res.status(400).json({ error: 'Scenario name is required' });
      return;
    }
    // Older files can already share a name, so only check when it changes
    const isRename = name.toLowerCase() !== existing.name.trim().toLowerCase();
    if (isRename && isNameTaken(name)) {
      res.status(409).json(nameTakenError(name));
      return;
    }
    const scenario: Scenario = { ...req.body, id: existing.id, name };
    const sharedYears = getSharedYears();
    const problems = findScenarioProblems(scenario, sharedYears, { scenario: existing, sharedYears });
    if (problems) {
      res.status(400).json(validationError(problems));
      return;
    }
    const response = toResponse(scenario, sharedYears);
    saveScenario(scenario.id, scenario);
    res.json(response);
  } catch (err) {
    sendError(res, err, 'Failed to update scenario');
  }
});

// Update the shared years together with one scenario's own years. Everything is
// checked before anything is written, because a shared year can move models in
// every scenario.
router.put('/:id/years', (req, res) => {
  try {
    const existing = getScenario(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    const { sharedYears, yearVariables, yearOverrides } = req.body ?? {};
    const sharedProblems = findSharedYearsProblems(sharedYears);
    if (sharedProblems) {
      res.status(400).json(validationError(sharedProblems));
      return;
    }
    const stored = getSharedYears();
    const scenario: Scenario = { ...existing, yearVariables, yearOverrides };
    const problems = findScenarioProblems(scenario, sharedYears, { scenario: existing, sharedYears: stored });
    if (problems) {
      res.status(400).json(validationError(problems));
      return;
    }
    for (const other of getReadableScenarios()) {
      if (other.id === existing.id) continue;
      const otherProblems = findScenarioProblems(other, sharedYears, { scenario: other, sharedYears: stored });
      if (otherProblems) {
        const { error, details } = validationError(otherProblems);
        res.status(400).json({
          error: `${error} That is in the scenario "${other.name}". Open it and change the model, or give that scenario its own year, and then try again.`,
          details,
        });
        return;
      }
    }
    const response = toResponse(scenario, sharedYears);
    saveSharedYears(sharedYears);
    saveScenario(scenario.id, scenario);
    res.json(response);
  } catch (err) {
    sendError(res, err, 'Failed to update years');
  }
});

// Delete scenario
router.delete('/:id', (req, res) => {
  try {
    const deleted = deleteScenario(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.status(204).send();
  } catch (err) {
    sendError(res, err, 'Failed to delete scenario');
  }
});

// Duplicate scenario
router.post('/:id/duplicate', (req, res) => {
  try {
    const original = getScenario(req.params.id);
    if (!original) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    const name = readName(req.body?.name) ?? `${original.name}-copy`;
    if (isNameTaken(name)) {
      res.status(409).json(nameTakenError(name));
      return;
    }
    const duplicate: Scenario = {
      ...structuredClone(original),
      id: generateUniqueId(name),
      name,
      basedOn: original.name,
    };
    duplicate.models = duplicate.models.map((model) => ({ ...model, id: randomUUID() }));
    // Everything but the name comes from a stored file, so an older file's
    // problems are copied and reported rather than blocking the copy
    const response = toResponse(duplicate, getSharedYears());
    saveScenario(duplicate.id, duplicate);
    res.status(201).json(response);
  } catch (err) {
    sendError(res, err, 'Failed to duplicate scenario');
  }
});

export default router;
