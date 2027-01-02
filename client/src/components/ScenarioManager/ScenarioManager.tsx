import { useState } from 'react';
import type { ScenarioSummary } from '../../types/models';
import { isNameTaken, MAX_DESCRIPTION, scenarioLabel, yearRangeErrors } from '../../utils/scenarios';
import './ScenarioManager.css';

const currentYear = new Date().getFullYear();
const DEFAULT_START = String(currentYear);
const DEFAULT_END = String(currentYear + 30);

export interface NewScenario {
  name: string;
  description: string;
  startYear: number;
  endYear: number;
}

interface ScenarioManagerProps {
  scenarios: ScenarioSummary[];
  selected: string | null; // Scenario id
  onSwitch: (id: string) => void;
  /** Copies the settings of basedOnId, including its years, if there is one. */
  onCreate: (scenario: NewScenario, basedOnId: string | null) => void;
  settingsDisabled: boolean;
  onOpenSettings: () => void;
  onDuplicate: (sourceId: string, newName: string) => void;
  onDelete: (id: string) => void;
  onCompare: (ids: string[]) => void;
}

type Dialog = 'create' | 'delete' | 'compare' | null;

export default function ScenarioManager({
  scenarios,
  selected,
  onSwitch,
  onCreate,
  settingsDisabled,
  onOpenSettings,
  onDuplicate,
  onDelete,
  onCompare,
}: ScenarioManagerProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const selectedScenario = scenarios.find((s) => s.id === selected);
  const selectedLabel = selectedScenario ? scenarioLabel(selectedScenario, scenarios) : '';

  // Create form state
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [basedOn, setBasedOn] = useState<string>('');
  const [newStartYear, setNewStartYear] = useState(DEFAULT_START);
  const [newEndYear, setNewEndYear] = useState(DEFAULT_END);

  // Duplicate form state
  const [showDuplicate, setShowDuplicate] = useState(false);
  const [dupName, setDupName] = useState('');

  // Compare form state
  const [compareSelection, setCompareSelection] = useState<string[]>([]);

  const newNameTaken = isNameTaken(newName, scenarios);
  const yearErrors = yearRangeErrors(newStartYear, newEndYear);
  const canCreate = newName.trim() !== '' && !newNameTaken
    && (basedOn !== '' || (!yearErrors.startYear && !yearErrors.endYear));
  const dupNameTaken = isNameTaken(dupName, scenarios);

  function resetCreateForm() {
    setNewName('');
    setNewDescription('');
    setBasedOn('');
    setNewStartYear(DEFAULT_START);
    setNewEndYear(DEFAULT_END);
    setDialog(null);
  }

  function resetDuplicateForm() {
    setDupName('');
    setShowDuplicate(false);
  }

  function resetCompareForm() {
    setCompareSelection([]);
    setDialog(null);
  }

  function handleCreate() {
    if (!canCreate) return;
    onCreate({
      name: newName.trim(),
      description: newDescription.trim(),
      startYear: Number(newStartYear),
      endYear: Number(newEndYear),
    }, basedOn || null);
    resetCreateForm();
  }

  function handleDuplicate() {
    const trimmed = dupName.trim();
    if (!trimmed || dupNameTaken || !selected) return;
    onDuplicate(selected, trimmed);
    resetDuplicateForm();
  }

  function handleDelete() {
    if (!selected) return;
    onDelete(selected);
    setDialog(null);
  }

  function handleCompare() {
    if (compareSelection.length < 2) return;
    onCompare(compareSelection);
    resetCompareForm();
  }

  function toggleCompareScenario(id: string) {
    setCompareSelection((prev) => {
      if (prev.includes(id)) {
        return prev.filter((s) => s !== id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  }

  function openDuplicate() {
    if (!selectedScenario) return;
    setDupName(`${selectedScenario.name}-copy`);
    setShowDuplicate(true);
  }

  function openCompare() {
    setCompareSelection([]);
    setDialog('compare');
  }

  return (
    <>
      <div className="scenario-controls">
        <select
          className="scenario-picker"
          value={selected ?? ''}
          onChange={(e) => onSwitch(e.target.value)}
        >
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>{scenarioLabel(s, scenarios)}</option>
          ))}
          {scenarios.length === 0 && (
            <option value="" disabled>No scenarios</option>
          )}
        </select>
        <button
          className="settings-btn"
          onClick={onOpenSettings}
          disabled={settingsDisabled}
          title="Scenario settings"
          aria-label="Scenario settings"
        >
          &#9881;
        </button>

        <button className="sc-btn sc-btn-new" onClick={() => setDialog('create')}>
          New Scenario
        </button>
        <button
          className="sc-btn sc-btn-dup"
          onClick={openDuplicate}
          disabled={!selected}
        >
          Duplicate
        </button>
        <button
          className="sc-btn sc-btn-compare"
          onClick={openCompare}
          disabled={scenarios.length < 2}
        >
          Compare
        </button>
        <button
          className="sc-btn sc-btn-del"
          onClick={() => setDialog('delete')}
          disabled={!selected}
        >
          Delete
        </button>
      </div>

      {/* Create Scenario Dialog */}
      {dialog === 'create' && (
        <div className="sc-overlay" onClick={resetCreateForm}>
          <div className="sc-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>New Scenario</h3>

            <label className="sc-label">
              Name
              <input
                className="sc-input"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Early Retirement"
                autoFocus
              />
              {newNameTaken && <span className="sc-field-error">A scenario with this name already exists.</span>}
            </label>

            <label className="sc-label">
              Description
              <input
                className="sc-input"
                type="text"
                maxLength={MAX_DESCRIPTION}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Optional description"
              />
            </label>

            <label className="sc-label">
              Based on
              <select
                className="sc-input"
                value={basedOn}
                onChange={(e) => setBasedOn(e.target.value)}
              >
                <option value="">Empty scenario</option>
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>{scenarioLabel(s, scenarios)}</option>
                ))}
              </select>
              {basedOn && (
                <span className="sc-hint">
                  Copies its years and other settings. Change them later in Scenario Settings.
                </span>
              )}
            </label>

            {!basedOn && (
              <div className="sc-field-row">
                <label className="sc-label">
                  Start year
                  <input
                    className="sc-input"
                    type="number"
                    value={newStartYear}
                    onChange={(e) => setNewStartYear(e.target.value)}
                  />
                  {yearErrors.startYear && <span className="sc-field-error">{yearErrors.startYear}</span>}
                </label>
                <label className="sc-label">
                  End year
                  <input
                    className="sc-input"
                    type="number"
                    value={newEndYear}
                    onChange={(e) => setNewEndYear(e.target.value)}
                  />
                  {yearErrors.endYear && <span className="sc-field-error">{yearErrors.endYear}</span>}
                </label>
              </div>
            )}

            <div className="sc-actions">
              <button className="sc-btn" onClick={resetCreateForm}>Cancel</button>
              <button
                className="sc-btn sc-btn-primary"
                onClick={handleCreate}
                disabled={!canCreate}
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Scenario Dialog */}
      {showDuplicate && (
        <div className="sc-overlay" onClick={resetDuplicateForm}>
          <div className="sc-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Duplicate "{selectedLabel}"</h3>

            <label className="sc-label">
              New name
              <input
                className="sc-input"
                type="text"
                value={dupName}
                onChange={(e) => setDupName(e.target.value)}
                autoFocus
              />
              {dupNameTaken && <span className="sc-field-error">A scenario with this name already exists.</span>}
            </label>

            <div className="sc-actions">
              <button className="sc-btn" onClick={resetDuplicateForm}>Cancel</button>
              <button
                className="sc-btn sc-btn-primary"
                onClick={handleDuplicate}
                disabled={!dupName.trim() || dupNameTaken}
              >
                Duplicate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compare Scenario Dialog */}
      {dialog === 'compare' && (
        <div className="sc-overlay" onClick={resetCompareForm}>
          <div className="sc-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Compare Scenarios</h3>
            <p className="sc-confirm-text">
              Select 2 to 4 scenarios to compare side by side.
            </p>

            <div className="sc-compare-list">
              {scenarios.map((s) => (
                <label key={s.id} className="sc-compare-item">
                  <input
                    type="checkbox"
                    checked={compareSelection.includes(s.id)}
                    onChange={() => toggleCompareScenario(s.id)}
                    disabled={!compareSelection.includes(s.id) && compareSelection.length >= 4}
                  />
                  <span>{scenarioLabel(s, scenarios)}</span>
                </label>
              ))}
            </div>

            <div className="sc-actions">
              <button className="sc-btn" onClick={resetCompareForm}>Cancel</button>
              <button
                className="sc-btn sc-btn-primary"
                onClick={handleCompare}
                disabled={compareSelection.length < 2}
              >
                Compare ({compareSelection.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {dialog === 'delete' && selected && (
        <div className="sc-overlay" onClick={() => setDialog(null)}>
          <div className="sc-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Delete Scenario</h3>
            <p className="sc-confirm-text">
              Are you sure you want to delete <strong>"{selectedLabel}"</strong>? This cannot be undone.
            </p>
            <div className="sc-actions">
              <button className="sc-btn" onClick={() => setDialog(null)}>Cancel</button>
              <button className="sc-btn sc-btn-danger" onClick={handleDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
