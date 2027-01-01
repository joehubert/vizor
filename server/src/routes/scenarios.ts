import { randomUUID } from 'crypto';
import { Router } from 'express';
import {
  deleteScenario,
  generateUniqueId,
  getScenario,
  isNameTaken,
  listScenarios,
  saveScenario,
} from '../data/fileStore.js';
import { calculate } from '../engine/calculator.js';
import type { Scenario } from '../types.js';

const router = Router();

/** Returns the trimmed name, or null if it is missing or blank. */
function readName(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function nameTakenError(name: string) {
  return { error: `A scenario named "${name}" already exists. Choose a different name.` };
}

// List the id and name of every scenario
router.get('/', (_req, res) => {
  try {
    res.json(listScenarios());
  } catch (err) {
    console.error('Failed to list scenarios:', err);
    res.status(500).json({ error: 'Failed to list scenarios' });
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
    const results = ids.map((id) => {
      const scenario = getScenario(id.trim());
      if (!scenario) return null;
      return calculate(scenario);
    }).filter(Boolean);
    res.json(results);
  } catch (err) {
    console.error('Failed to compare scenarios:', err);
    res.status(500).json({ error: 'Failed to compare scenarios' });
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
    const calculated = calculate(scenario);
    res.json({ scenario, calculated });
  } catch (err) {
    console.error('Failed to get scenario:', err);
    res.status(500).json({ error: 'Failed to load scenario' });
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
    const calculated = calculate(scenario);
    saveScenario(scenario.id, scenario);
    res.status(201).json({ scenario, calculated });
  } catch (err) {
    console.error('Failed to create scenario:', err);
    res.status(500).json({ error: 'Failed to create scenario' });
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
    const calculated = calculate(scenario);
    saveScenario(scenario.id, scenario);
    res.json({ scenario, calculated });
  } catch (err) {
    console.error('Failed to update scenario:', err);
    res.status(500).json({ error: 'Failed to update scenario' });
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
    console.error('Failed to delete scenario:', err);
    res.status(500).json({ error: 'Failed to delete scenario' });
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
    const calculated = calculate(duplicate);
    saveScenario(duplicate.id, duplicate);
    res.status(201).json({ scenario: duplicate, calculated });
  } catch (err) {
    console.error('Failed to duplicate scenario:', err);
    res.status(500).json({ error: 'Failed to duplicate scenario' });
  }
});

export default router;
