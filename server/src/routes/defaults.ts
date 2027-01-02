import { Router } from 'express';
import { getDefaults, updateDefaults } from '../data/fileStore.js';
import { findDefaultsProblems, validationError } from '../validation.js';

const router = Router();

router.get('/', (_req, res) => {
  try {
    const defaults = getDefaults();
    res.json(defaults);
  } catch (err) {
    console.error('Failed to read defaults:', err);
    res.status(500).json({ error: 'Failed to read defaults' });
  }
});

router.put('/', (req, res) => {
  try {
    const problems = findDefaultsProblems(req.body);
    if (problems) {
      res.status(400).json(validationError(problems));
      return;
    }
    const updated = updateDefaults(req.body);
    res.json(updated);
  } catch (err) {
    console.error('Failed to update defaults:', err);
    res.status(500).json({ error: 'Failed to update defaults' });
  }
});

export default router;
