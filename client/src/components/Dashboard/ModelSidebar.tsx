import { useRef, useEffect } from 'react';
import type { StoredModel, YearVariable } from '../../types/models';
import { describeNamedDates } from '../../utils/years';
import './ModelSidebar.css';

interface Props {
  /** The named years of this scenario, with the values it uses. */
  years: YearVariable[];
  /** Ids of shared years that this scenario has its own value for. */
  overriddenYearIds: string[];
  onEditYears: () => void;
  models: StoredModel[];
  selectedModelId: string | null;
  onSelectModel: (id: string) => void;
  onToggleModel: (id: string, enabled: boolean) => void;
  onToggleAllModels: (enabled: boolean) => void;
  onAddModel: () => void;
}

interface GroupedModels {
  income: StoredModel[];
  expenses: StoredModel[];
  accounts: StoredModel[];
}

function groupModels(models: StoredModel[]): GroupedModels {
  const groups: GroupedModels = { income: [], expenses: [], accounts: [] };
  for (const m of models) {
    switch (m.type) {
      case 'salary':
      case 'onetime_income':
      case 'social_security':
        groups.income.push(m);
        break;
      case 'recurring_expense':
      case 'onetime_expense':
      case 'mortgage':
      case 'car_loan':
        groups.expenses.push(m);
        break;
      case 'retirement_account':
        groups.accounts.push(m);
        break;
    }
  }
  return groups;
}

function ModelGroup({
  label,
  models,
  years,
  selectedModelId,
  onSelectModel,
  onToggleModel,
}: {
  label: string;
  models: StoredModel[];
  years: YearVariable[];
  selectedModelId: string | null;
  onSelectModel: (id: string) => void;
  onToggleModel: (id: string, enabled: boolean) => void;
}) {
  if (models.length === 0) return null;
  const subtitle = (m: StoredModel) =>
    [formatType(m.type), describeNamedDates(m, years)].filter(Boolean).join(' · ');
  return (
    <div className="model-group">
      <h4 className="model-group-label">{label}</h4>
      {models.map((m) => (
        <div
          key={m.id}
          className={`model-item ${m.id === selectedModelId ? 'selected' : ''} ${!m.enabled ? 'disabled' : ''}`}
        >
          <label className="toggle-wrapper" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={m.enabled}
              onChange={(e) => onToggleModel(m.id, e.target.checked)}
            />
          </label>
          <button
            className="model-item-btn"
            onClick={() => onSelectModel(m.id)}
          >
            <span className="model-item-desc">{m.description || '(untitled)'}</span>
            <span className="model-item-type" title={subtitle(m)}>{subtitle(m)}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

function formatType(type: string): string {
  return type.replace(/_/g, ' ');
}

export default function ModelSidebar({
  models,
  years,
  overriddenYearIds,
  onEditYears,
  selectedModelId,
  onSelectModel,
  onToggleModel,
  onToggleAllModels,
  onAddModel,
}: Props) {
  const groups = groupModels(models);
  const allEnabled = models.length > 0 && models.every((m) => m.enabled);
  const someEnabled = models.some((m) => m.enabled);
  const allCheckRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (allCheckRef.current) {
      allCheckRef.current.indeterminate = someEnabled && !allEnabled;
    }
  }, [allEnabled, someEnabled]);

  return (
    <aside className="model-sidebar">
      <h4 className="model-group-label">Named years</h4>
      {years.length > 0 && (
        <ul className="year-list">
          {years.map((y) => (
            <li key={y.id}>
              <span className="year-list-name" title={y.name}>{y.name}</span>
              {overriddenYearIds.includes(y.id)
                ? <span className="year-list-own" title="Only in this scenario. Other scenarios use the shared year.">{y.value}*</span>
                : <span>{y.value}</span>}
            </li>
          ))}
        </ul>
      )}
      <button className="edit-years-btn" onClick={onEditYears}>
        {years.length > 0 ? 'Edit years' : '+ Name a year'}
      </button>
      {models.length > 0 && (
        <label className="sidebar-toggle-all">
          <input
            ref={allCheckRef}
            type="checkbox"
            checked={allEnabled}
            onChange={(e) => onToggleAllModels(e.target.checked)}
          />
          All
        </label>
      )}
      <ModelGroup label="Income" models={groups.income} years={years} selectedModelId={selectedModelId} onSelectModel={onSelectModel} onToggleModel={onToggleModel} />
      <ModelGroup label="Expenses" models={groups.expenses} years={years} selectedModelId={selectedModelId} onSelectModel={onSelectModel} onToggleModel={onToggleModel} />
      <ModelGroup label="Accounts" models={groups.accounts} years={years} selectedModelId={selectedModelId} onSelectModel={onSelectModel} onToggleModel={onToggleModel} />

      {models.length === 0 && (
        <div className="sidebar-empty">
          <p>No models yet</p>
          <p className="sidebar-empty-hint">Click "+ Add Model" below to add your first income, expense, or account.</p>
        </div>
      )}

      <button className="add-model-btn" onClick={onAddModel}>
        + Add Model
      </button>
    </aside>
  );
}
