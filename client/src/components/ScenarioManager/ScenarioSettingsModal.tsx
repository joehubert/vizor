import { useState } from 'react';
import type { Scenario, ScenarioSummary, YearVariable } from '../../types/models';
import {
  isNameTaken,
  MAX_DESCRIPTION,
  modelsOutsideRange,
  numberError,
  yearRangeErrors,
} from '../../utils/scenarios';
import { resolveModel } from '../../utils/years';
import './ScenarioManager.css';

interface Props {
  scenario: Scenario;
  scenarios: ScenarioSummary[];
  /** The named years this scenario uses, with their values. */
  years: YearVariable[];
  saving: boolean;
  onSave: (updated: Scenario) => Promise<void>;
  onClose: () => void;
}

// Number fields are kept as text so that a blank one isn't read as 0
function toFields({ name, description, config }: Scenario) {
  return {
    name,
    description: description ?? '',
    startYear: String(config.startYear),
    endYear: String(config.endYear),
    cpiRate: String(config.cpiRate ?? ''),
    startingCashBalance: String(config.startingCashBalance ?? 0),
  };
}

type Fields = ReturnType<typeof toFields>;

export default function ScenarioSettingsModal({ scenario, scenarios, years: namedYears, saving, onSave, onClose }: Props) {
  // Only the edits are stored, so a save that finishes while this is open
  // shows up here instead of being undone
  const [edits, setEdits] = useState<Partial<Fields>>({});
  const [error, setError] = useState<string | null>(null);

  const saved = toFields(scenario);
  const form: Fields = { ...saved, ...edits };
  const isEdited = (...fields: (keyof Fields)[]) => fields.some((f) => form[f] !== saved[f]);
  const set = (field: keyof Fields, value: string) => setEdits((prev) => ({ ...prev, [field]: value }));

  // Like the server, overlook old problems in parts that aren't being edited
  const errors: Partial<Record<keyof Fields, string | null>> = {};
  if (isEdited('name')) {
    const others = scenarios.filter((s) => s.id !== scenario.id);
    const isRename = form.name.trim().toLowerCase() !== saved.name.trim().toLowerCase();
    if (!form.name.trim()) errors.name = 'Enter a name.';
    else if (isRename && isNameTaken(form.name, others)) errors.name = 'A scenario with this name already exists.';
  }
  const years = yearRangeErrors(form.startYear, form.endYear);
  if (isEdited('startYear', 'endYear', 'cpiRate')) {
    Object.assign(errors, years);
    errors.cpiRate = numberError(form.cpiRate, -100, 100);
  }
  if (isEdited('startingCashBalance')) {
    errors.startingCashBalance = numberError(form.startingCashBalance, 0);
  }
  const hasErrors = Object.values(errors).some(Boolean);

  const outside = years.startYear || years.endYear
    ? []
    : modelsOutsideRange(
      scenario.models.map((model) => resolveModel(model, namedYears)),
      Number(form.startYear),
      Number(form.endYear),
    );

  function handleSave() {
    const config = { ...scenario.config };
    for (const field of ['startYear', 'endYear', 'cpiRate', 'startingCashBalance'] as const) {
      if (isEdited(field)) config[field] = Number(form[field]);
    }
    setError(null);
    onSave({
      ...scenario,
      name: form.name.trim(),
      description: isEdited('description') ? form.description.trim() : scenario.description,
      config,
    })
      .then(onClose)
      .catch((err) => setError(err.message));
  }

  function renderField(field: keyof Fields, label: string, type: 'text' | 'number', hint?: string) {
    return (
      <label className="sc-label">
        {label}
        <input
          className="sc-input"
          type={type}
          step={field === 'cpiRate' ? '0.1' : undefined}
          maxLength={field === 'description' ? MAX_DESCRIPTION : undefined}
          value={form[field]}
          onChange={(e) => set(field, e.target.value)}
        />
        {errors[field] && <span className="sc-field-error">{errors[field]}</span>}
        {hint && <span className="sc-hint">{hint}</span>}
      </label>
    );
  }

  return (
    <div className="sc-overlay" onClick={onClose}>
      <div className="sc-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Scenario Settings</h3>

        {renderField('name', 'Name', 'text')}
        {renderField('description', 'Description', 'text')}
        <div className="sc-field-row">
          {renderField('startYear', 'Start year', 'number')}
          {renderField('endYear', 'End year', 'number')}
        </div>
        {outside.length > 0 && (
          <div className="sc-warning">
            These are entirely outside {form.startYear}&ndash;{form.endYear}, so they won&apos;t affect the results:
            <ul>
              {outside.map((model) => <li key={model.id}>{model.description || 'Untitled'}</li>)}
            </ul>
          </div>
        )}
        {renderField('cpiRate', 'CPI rate (%)', 'number',
          'Suggested yearly increase for models you add. Existing models keep their own rates.')}
        {renderField('startingCashBalance', 'Starting cash balance ($)', 'number')}

        {error && <p className="sc-field-error">{error}</p>}
        <div className="sc-actions">
          <button className="sc-btn" onClick={onClose}>Cancel</button>
          <button
            className="sc-btn sc-btn-primary"
            onClick={handleSave}
            disabled={saving || hasErrors || Object.keys(edits).length === 0}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
