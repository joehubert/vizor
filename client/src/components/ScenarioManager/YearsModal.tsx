import { useEffect, useState } from 'react';
import type { Scenario, SharedYearsResponse, SharedYearUse, YearVariable } from '../../types/models';
import { fetchJSON } from '../../utils/api';
import { yearError } from '../../utils/scenarios';
import { namedYearIds } from '../../utils/years';
import './ScenarioManager.css';

export interface YearsUpdate {
  sharedYears: YearVariable[];
  yearVariables: YearVariable[];
  yearOverrides: Record<string, number>;
}

interface Props {
  scenario: Scenario;
  saving: boolean;
  onSave: (update: YearsUpdate) => Promise<void>;
  onClose: () => void;
}

// Years are kept as text so that a blank one isn't read as 0
interface Row {
  id: string;
  name: string;
  value: string;
  isShared: boolean;
  /** This scenario's own value for a shared year, or null to follow it. */
  override: string | null;
}

function toRows(scenario: Scenario, sharedYears: YearVariable[]): Row[] {
  const override = (id: string) => scenario.yearOverrides?.[id];
  return [
    ...sharedYears.map(({ id, name, value }) => ({
      id, name, value: String(value), isShared: true, override: override(id)?.toString() ?? null,
    })),
    ...(scenario.yearVariables ?? []).map(({ id, name, value }) => ({
      id, name, value: String(value), isShared: false, override: null,
    })),
  ];
}

const quoteList = (names: string[]) => names.map((name) => `"${name}"`).join(', ');

export default function YearsModal({ scenario, saving, onSave, onClose }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [uses, setUses] = useState<SharedYearUse[]>([]);
  const [isEdited, setIsEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read the shared years again, since another scenario or tab may have changed them
  useEffect(() => {
    let isCurrent = true;
    fetchJSON<SharedYearsResponse>('/api/shared-years')
      .then((data) => {
        if (!isCurrent) return;
        setRows(toRows(scenario, data.years));
        setUses(data.uses);
      })
      .catch((err) => { if (isCurrent) setError(err.message); });
    return () => { isCurrent = false; };
  }, [scenario]);

  function editRows(edit: (rows: Row[]) => Row[]) {
    setRows((current) => current && edit(current));
    setIsEdited(true);
    setError(null);
  }
  const update = (id: string, change: Partial<Row>) =>
    editRows((list) => list.map((row) => (row.id === id ? { ...row, ...change } : row)));
  const add = (isShared: boolean) =>
    editRows((list) => [...list, { id: crypto.randomUUID(), name: '', value: '', isShared, override: null }]);

  /** Where a year is used, as "scenario: models". Only this scenario can use its own years. */
  function usedBy(row: Row): string[] {
    if (row.isShared) {
      return uses
        .filter((use) => use.yearId === row.id && use.models.length > 0)
        .map((use) => `${quoteList(use.models)} in ${use.scenarioName}`);
    }
    const models = scenario.models.filter((m) => namedYearIds(m).includes(row.id));
    return models.length > 0 ? [quoteList(models.map((m) => m.description || '(untitled)'))] : [];
  }

  function remove(row: Row) {
    const users = usedBy(row);
    if (users.length > 0) {
      setError(`"${row.name}" can't be deleted while models use it: ${users.join('; ')}. Give those models another year first.`);
      return;
    }
    editRows((list) => list.filter((r) => r.id !== row.id));
  }

  function nameError(row: Row): string | null {
    const name = row.name.trim().toLowerCase();
    if (!name) return 'Enter a name.';
    return rows?.some((r) => r.id !== row.id && r.name.trim().toLowerCase() === name)
      ? 'Another year has this name.'
      : null;
  }
  const hasErrors = rows?.some((row) =>
    nameError(row) || yearError(row.value) || (row.override !== null && yearError(row.override)));

  function handleSave() {
    if (!rows) return;
    const toYear = ({ id, name, value }: Row) => ({ id, name: name.trim(), value: Number(value) });
    setError(null);
    onSave({
      sharedYears: rows.filter((r) => r.isShared).map(toYear),
      yearVariables: rows.filter((r) => !r.isShared).map(toYear),
      yearOverrides: Object.fromEntries(
        rows.filter((r) => r.override !== null).map((r) => [r.id, Number(r.override)]),
      ),
    })
      .then(onClose)
      .catch((err) => setError(err.message));
  }

  function renderRow(row: Row) {
    const problem = nameError(row) ?? yearError(row.value);
    const users = usedBy(row);
    const otherValues = uses.filter((use) =>
      use.yearId === row.id && use.scenarioId !== scenario.id && use.override !== undefined);
    return (
      <div key={row.id} className="year-row">
        <div className="year-row-fields">
          <input
            className="sc-input"
            placeholder="e.g. Joe retires"
            aria-label="Name"
            maxLength={50}
            value={row.name}
            onChange={(e) => update(row.id, { name: e.target.value })}
          />
          <input
            className="sc-input year-row-value"
            type="number"
            placeholder="Year"
            aria-label={`Year for ${row.name || 'new year'}`}
            value={row.value}
            onChange={(e) => update(row.id, { value: e.target.value })}
          />
          <button className="sc-btn" onClick={() => remove(row)} aria-label={`Delete ${row.name || 'new year'}`}>
            Delete
          </button>
        </div>
        {/* A new row starts blank, which isn't a mistake yet */}
        {problem && (row.name || row.value) && <span className="sc-field-error">{problem}</span>}
        {row.isShared && (
          <label className="year-row-override">
            <input
              type="checkbox"
              checked={row.override !== null}
              onChange={(e) => update(row.id, { override: e.target.checked ? row.value : null })}
            />
            Use a different year in this scenario
            {row.override !== null && (
              <input
                className="sc-input year-row-value"
                type="number"
                aria-label={`${row.name} in this scenario`}
                value={row.override}
                onChange={(e) => update(row.id, { override: e.target.value })}
              />
            )}
          </label>
        )}
        {row.override !== null && yearError(row.override) && (
          <span className="sc-field-error">{yearError(row.override)}</span>
        )}
        <span className="sc-hint">
          {users.length > 0 ? `Used by ${users.join('; ')}.` : 'Not used yet.'}
          {otherValues.length > 0
            && ` Different in ${otherValues.map((use) => `${use.scenarioName} (${use.override})`).join(', ')}.`}
        </span>
      </div>
    );
  }

  return (
    <div className="sc-overlay" onClick={onClose}>
      <div className="sc-dialog sc-dialog-wide" onClick={(e) => e.stopPropagation()}>
        <h3>Named Years</h3>
        <p className="sc-confirm-text">
          Name a year once, then choose it in any model&apos;s year fields. When the year changes, those models follow.
        </p>

        {rows && (
          <>
            <h4 className="year-heading">Shared by all scenarios</h4>
            <span className="sc-hint">Changing one updates every scenario, except those with their own year for it.</span>
            {rows.filter((r) => r.isShared).map(renderRow)}
            <button className="sc-btn year-add" onClick={() => add(true)}>+ Add shared year</button>

            <h4 className="year-heading">Only in {scenario.name}</h4>
            {rows.filter((r) => !r.isShared).map(renderRow)}
            <button className="sc-btn year-add" onClick={() => add(false)}>+ Add year for this scenario</button>
          </>
        )}

        {error && <p className="sc-field-error">{error}</p>}
        <div className="sc-actions">
          <button className="sc-btn" onClick={onClose}>Cancel</button>
          <button
            className="sc-btn sc-btn-primary"
            onClick={handleSave}
            disabled={saving || !rows || !isEdited || hasErrors}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
