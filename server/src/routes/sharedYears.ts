import { Router } from 'express';
import { DataFileError, getReadableScenarios, getSharedYears } from '../data/fileStore.js';
import { isNamedYearRef, mapYearRefs } from '../engine/resolve.js';
import type { Scenario, StoredModel } from '../types.js';

const router = Router();

function usesYear(model: StoredModel, yearId: string): boolean {
  let found = false;
  mapYearRefs(model, (ref) => {
    if (isNamedYearRef(ref) && ref.var === yearId) found = true;
    return ref;
  });
  return found;
}

function useOfYear(scenario: Scenario, yearId: string) {
  return {
    yearId,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    models: scenario.models.filter((m) => usesYear(m, yearId)).map((m) => m.description || '(untitled)'),
    override: scenario.yearOverrides?.[yearId],
  };
}

// The shared years, and which scenarios use or override each one.
// PUT /api/scenarios/:id/years changes them.
router.get('/', (_req, res) => {
  try {
    const years = getSharedYears();
    const uses = getReadableScenarios()
      .flatMap((scenario) => years.map((year) => useOfYear(scenario, year.id)))
      .filter((use) => use.models.length > 0 || use.override !== undefined);
    res.json({ years, uses });
  } catch (err) {
    console.error('Failed to read shared years:', err);
    if (err instanceof DataFileError) {
      res.status(422).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to read shared years' });
  }
});

export default router;
