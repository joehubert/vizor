import { useState, useEffect } from 'react';
import type { ScenarioResponse, ScenarioConfig, Defaults, StoredModel, ModelType, Scenario, ScenarioSummary, CalculationOutput } from './types/models';
import OverviewLineChart from './components/Charts/OverviewLineChart';
import StackedBarChart from './components/Charts/StackedBarChart';
import InvestmentBalanceChart from './components/Charts/InvestmentBalanceChart';
import DataTable from './components/DataTable/DataTable';
import ModelSidebar from './components/Dashboard/ModelSidebar';
import ModelFormPanel from './components/ModelForms/ModelFormPanel';
import TemplatePicker from './components/ModelForms/TemplatePicker';
import ScenarioManager, { type NewScenario } from './components/ScenarioManager/ScenarioManager';
import ScenarioSettingsModal from './components/ScenarioManager/ScenarioSettingsModal';
import YearsModal, { type YearsUpdate } from './components/ScenarioManager/YearsModal';
import ScenarioCompareView from './components/ScenarioManager/ScenarioCompareView';
import SettingsModal from './components/Settings/SettingsModal';
import { fetchJSON } from './utils/api';
import { scenarioUrl } from './utils/scenarios';
import { YearsContext } from './utils/years';
import './App.css';

const currentYear = new Date().getFullYear();

function createNewModel(type: ModelType, defaults: Defaults, scenarioEndYear: number): StoredModel {
  // Keeps the start from landing after the end if the scenario is in the past
  const startYear = Math.min(currentYear, scenarioEndYear);
  const id = crypto.randomUUID();
  const base = { id, enabled: true, description: '' };

  switch (type) {
    case 'salary':
      return { ...base, type, amount: 0, startYear, endYear: scenarioEndYear, increaseType: 'percent', increaseRate: defaults.cpiRate };
    case 'recurring_expense':
      return { ...base, type, amount: 0, startYear, endYear: scenarioEndYear, increaseType: 'percent', increaseRate: defaults.cpiRate };
    case 'onetime_expense':
      return { ...base, type, amount: 0, year: startYear };
    case 'onetime_income':
      return { ...base, type, amount: 0, year: startYear };
    case 'mortgage':
      return { ...base, type, loanAmount: 0, interestRate: 0, termYears: 30, startYear };
    case 'car_loan':
      return { ...base, type, loanAmount: 0, interestRate: 0, termYears: 5, startYear };
    case 'retirement_account':
      return { ...base, type, currentBalance: 0, balanceAsOfYear: startYear, growthRate: defaults.retirementGrowthRate, contributions: null, distributions: null };
    case 'social_security':
      return { ...base, type, annualBenefit: 0, startYear, endYear: scenarioEndYear, increaseRate: defaults.socialSecurityCOLA };
  }
}

function App() {
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ScenarioResponse | null>(null);
  const [defaults, setDefaults] = useState<Defaults | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [newModel, setNewModel] = useState<StoredModel | null>(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);

  // View state
  const [activeView, setActiveView] = useState<'charts' | 'table'>('charts');

  // Chart year range filter state
  const [chartStartYear, setChartStartYear] = useState<number | null>(null);
  const [chartEndYear, setChartEndYear] = useState<number | null>(null);

  // Compare state
  const [compareResults, setCompareResults] = useState<CalculationOutput[] | null>(null);

  // Settings state
  const [showSettings, setShowSettings] = useState(false);
  const [showScenarioSettings, setShowScenarioSettings] = useState(false);
  const [showYears, setShowYears] = useState(false);

  // Load scenarios and defaults on mount
  useEffect(() => {
    Promise.all([
      fetchJSON<ScenarioSummary[]>('/api/scenarios'),
      fetchJSON<Defaults>('/api/defaults'),
    ])
      .then(([list, defs]) => {
        setScenarios(list);
        setDefaults(defs);
        if (list.length > 0) setSelected(list[0].id);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  // Refresh the scenario list from the server
  function refreshScenarios(): Promise<ScenarioSummary[]> {
    return fetchJSON<ScenarioSummary[]>('/api/scenarios')
      .then((list) => {
        setScenarios(list);
        return list;
      });
  }

  // Load scenario detail when selection changes
  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let isCurrent = true;
    fetchJSON<ScenarioResponse>(scenarioUrl(selected))
      .then((data) => {
        if (isCurrent) setDetail(data);
      })
      .catch((err) => {
        if (!isCurrent) return;
        // Don't leave the previous scenario on screen under this one's name
        setDetail(null);
        setError(err.message);
      });
    return () => { isCurrent = false; };
  }, [selected]);

  // Show a saved scenario, unless the user has since moved to another one
  function showSaved(data: ScenarioResponse) {
    setDetail((current) => (current?.scenario.id === data.scenario.id ? data : current));
  }

  // Initialize chart year range when scenario data changes
  useEffect(() => {
    if (!detail?.calculated.years.length) {
      setChartStartYear(null);
      setChartEndYear(null);
      return;
    }
    const years = detail.calculated.years;
    setChartStartYear(years[0].year);
    setChartEndYear(years.at(-1)!.year);
  }, [detail]);

  // Save to the server and show the recalculated result
  function put(url: string, body: unknown): Promise<void> {
    setSaving(true);
    setError(null);
    return fetchJSON<ScenarioResponse>(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(showSaved)
      .finally(() => setSaving(false));
  }

  function putScenario(updated: Scenario): Promise<void> {
    return put(scenarioUrl(updated.id), updated);
  }

  // Save the named years dialog, which shows its own errors
  function handleSaveYears(id: string, update: YearsUpdate): Promise<void> {
    return put(`${scenarioUrl(id)}/years`, update);
  }

  // Save updated models
  function saveScenario(updatedModels: StoredModel[]) {
    if (!detail) return;
    putScenario({ ...detail.scenario, models: updatedModels })
      .then(() => {
        setEditingModelId(null);
        setNewModel(null);
      })
      .catch((err) => setError(err.message));
  }

  // Save updated scenario config
  function saveConfig(updatedConfig: ScenarioConfig, onFailure: () => void) {
    if (!detail) return;
    putScenario({ ...detail.scenario, config: updatedConfig })
      .catch((err) => {
        setError(err.message);
        onFailure();
      });
  }

  // Save the settings dialog, which shows its own errors
  function handleSaveSettings(updated: Scenario): Promise<void> {
    return putScenario(updated).then(() => {
      const { id, name } = updated;
      setScenarios((list) => list.map((s) => (s.id === id ? { id, name } : s)));
    });
  }

  // Toggle model enabled/disabled
  function handleToggleModel(id: string, enabled: boolean) {
    if (!detail) return;
    const updatedModels = detail.scenario.models.map((m) =>
      m.id === id ? { ...m, enabled } : m,
    );
    saveScenario(updatedModels);
  }

  // Toggle all models enabled/disabled
  function handleToggleAllModels(enabled: boolean) {
    if (!detail) return;
    const updatedModels = detail.scenario.models.map((m) => ({ ...m, enabled }));
    saveScenario(updatedModels);
  }

  // Save edited or new model
  function handleSaveModel(model: StoredModel) {
    if (!detail) return;
    const existing = detail.scenario.models.find((m) => m.id === model.id);
    let updatedModels: StoredModel[];
    if (existing) {
      updatedModels = detail.scenario.models.map((m) => (m.id === model.id ? model : m));
    } else {
      updatedModels = [...detail.scenario.models, model];
    }
    saveScenario(updatedModels);
  }

  // Delete model
  function handleDeleteModel() {
    if (!detail || !editingModelId) return;
    const updatedModels = detail.scenario.models.filter((m) => m.id !== editingModelId);
    saveScenario(updatedModels);
  }

  // Scenario management: switch
  function handleScenarioSwitch(id: string) {
    setSelected(id);
    setEditingModelId(null);
    setNewModel(null);
  }

  // Refresh the list and select a scenario the server just created
  function selectCreated(data: ScenarioResponse): Promise<void> {
    return refreshScenarios().then(() => setSelected(data.scenario.id));
  }

  // Scenario management: create
  function handleCreateScenario({ name, description, startYear, endYear }: NewScenario, basedOnId: string | null) {
    setSaving(true);
    const draft: Promise<Omit<Scenario, 'id'>> = basedOnId
      ? fetchJSON<ScenarioResponse>(scenarioUrl(basedOnId)).then(({ scenario }) => ({
          name,
          description,
          config: { ...scenario.config },
          basedOn: scenario.name,
          models: scenario.models.map((m) => ({ ...m, id: crypto.randomUUID() })),
          // Year ids stay the same, so the copied models still refer to them
          yearVariables: scenario.yearVariables,
          yearOverrides: scenario.yearOverrides,
        }))
      : Promise.resolve({
          name,
          description,
          config: { startYear, endYear, cpiRate: defaults?.cpiRate ?? 3, startingCashBalance: 0 },
          basedOn: null,
          models: [],
        });
    draft
      .then((newScenario) =>
        fetchJSON<ScenarioResponse>('/api/scenarios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newScenario),
        }),
      )
      .then(selectCreated)
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false));
    setEditingModelId(null);
    setNewModel(null);
  }

  // Scenario management: duplicate
  function handleDuplicateScenario(sourceId: string, newName: string) {
    setSaving(true);
    fetchJSON<ScenarioResponse>(`${scenarioUrl(sourceId)}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName }),
    })
      .then(selectCreated)
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false));
    setEditingModelId(null);
    setNewModel(null);
  }

  // Scenario management: delete
  function handleDeleteScenario(id: string) {
    setSaving(true);
    fetchJSON(scenarioUrl(id), { method: 'DELETE' })
      .then(() =>
        refreshScenarios().then((list) => {
          if (list.length > 0) {
            setSelected(list[0].id);
          } else {
            setSelected(null);
            setDetail(null);
          }
        }),
      )
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false));
    setEditingModelId(null);
    setNewModel(null);
  }

  // Scenario management: compare
  function handleCompare(ids: string[]) {
    fetchJSON<CalculationOutput[]>(`/api/scenarios/compare?ids=${ids.map(encodeURIComponent).join(',')}`)
      .then((data) => {
        setCompareResults(data);
        setEditingModelId(null);
        setNewModel(null);
      })
      .catch((err) => setError(err.message));
  }

  function handleCloseCompare() {
    setCompareResults(null);
  }

  // New models start from this scenario's CPI rate, not the global default
  const scenarioDefaults = defaults && {
    ...defaults,
    cpiRate: detail?.scenario.config.cpiRate ?? defaults.cpiRate,
  };

  // Template picker selected
  function handleTemplateSelect(type: ModelType) {
    if (!scenarioDefaults || !detail) return;
    const model = createNewModel(type, scenarioDefaults, detail.scenario.config.endYear);
    setNewModel(model);
    setShowTemplatePicker(false);
    setEditingModelId(null);
  }

  // Which model is being edited (existing or new)
  const editingModel = newModel
    ?? detail?.scenario.models.find((m) => m.id === editingModelId)
    ?? null;

  // Chart year range filtering
  const allYears = detail?.calculated.years ?? [];
  const fullStart = allYears.at(0)?.year ?? null;
  const fullEnd   = allYears.at(-1)?.year ?? null;
  const effectiveStart = chartStartYear ?? fullStart;
  const effectiveEnd   = chartEndYear   ?? fullEnd;

  const filteredYears = allYears.filter((y) => {
    const s = effectiveStart ?? -Infinity, e = effectiveEnd ?? Infinity;
    return s <= e && y.year >= s && y.year <= e;
  });

  const filteredAccountBalances = (detail?.calculated.accountBalances ?? []).filter((ab) => {
    const s = effectiveStart ?? -Infinity, e = effectiveEnd ?? Infinity;
    return s <= e && ab.year >= s && ab.year <= e;
  });

  return (
    <div className="app-layout">
      <header className="top-bar">
        <div className="top-bar-left">
          <h1>Vizor</h1>
          <button
            className="settings-btn"
            onClick={() => setShowSettings(true)}
            title="Default settings"
            aria-label="Default settings"
          >
            &#9881;
          </button>
          {saving && <span className="saving-indicator">Saving...</span>}
        </div>
        <ScenarioManager
          scenarios={scenarios}
          selected={selected}
          onSwitch={handleScenarioSwitch}
          onCreate={handleCreateScenario}
          settingsDisabled={!detail || detail.scenario.id !== selected || compareResults !== null}
          onOpenSettings={() => setShowScenarioSettings(true)}
          onDuplicate={handleDuplicateScenario}
          onDelete={handleDeleteScenario}
          onCompare={handleCompare}
        />
      </header>

      {error && (
        <div className="error-banner">
          <span>{error}</span>
          <button className="error-dismiss" onClick={() => setError(null)}>&times;</button>
        </div>
      )}

      {!compareResults && detail && detail.problems.length > 0 && (
        <div className="notice-banner">
          <p>
            This scenario was saved with values Vizor no longer accepts. Its results haven&apos;t
            changed and you can still edit everything else, but please correct:
          </p>
          <ul>
            {detail.problems.map((problem, i) => <li key={i}>{problem}</li>)}
          </ul>
        </div>
      )}

      {loading && (
        <div className="loading-container">
          <div className="spinner" />
          <p>Loading your data...</p>
        </div>
      )}

      {!loading && compareResults && (
        <div className="content-area">
          <ScenarioCompareView results={compareResults} onClose={handleCloseCompare} />
        </div>
      )}

      {!loading && !compareResults && detail && scenarioDefaults && (
        <div className="main-content">
          <ModelSidebar
            models={detail.scenario.models}
            years={detail.calculated.namedYears}
            overriddenYearIds={Object.keys(detail.scenario.yearOverrides ?? {})}
            onEditYears={() => setShowYears(true)}
            selectedModelId={editingModelId}
            onSelectModel={(id) => {
              setEditingModelId(id);
              setNewModel(null);
            }}
            onToggleModel={handleToggleModel}
            onToggleAllModels={handleToggleAllModels}
            onAddModel={() => setShowTemplatePicker(true)}
          />

          <div className="content-area">
            <div className="view-toggle">
              <button
                className={activeView === 'charts' ? 'active' : ''}
                onClick={() => setActiveView('charts')}
              >
                Charts
              </button>
              <button
                className={activeView === 'table' ? 'active' : ''}
                onClick={() => setActiveView('table')}
              >
                Table
              </button>
            </div>

            <div className="scenario-config-bar">
              <label className="config-field">
                <span>Starting Cash Balance ($)</span>
                <input
                  type="number"
                  defaultValue={detail.scenario.config.startingCashBalance ?? 0}
                  key={`${detail.scenario.id}-cash-${detail.scenario.config.startingCashBalance}`}
                  onBlur={(e) => {
                    const input = e.target;
                    const value = Number(input.value) || 0;
                    const saved = detail.scenario.config.startingCashBalance ?? 0;
                    if (value !== saved) {
                      // Don't leave a value on screen that wasn't saved
                      const restore = () => { input.value = String(saved); };
                      saveConfig({ ...detail.scenario.config, startingCashBalance: value }, restore);
                    }
                  }}
                />
              </label>
            </div>

            {activeView === 'charts' && (
              <div className="chart-container">
                {effectiveStart !== null && effectiveEnd !== null && (
                  <div className="chart-year-range-bar">
                    <span className="chart-year-range-label">Year Range</span>
                    <label className="chart-filter-checkbox">
                      <span>From</span>
                      <input
                        type="number"
                        className="chart-year-input"
                        value={effectiveStart}
                        min={fullStart ?? undefined}
                        max={effectiveEnd}
                        onChange={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) setChartStartYear(v); }}
                      />
                    </label>
                    <label className="chart-filter-checkbox">
                      <span>To</span>
                      <input
                        type="number"
                        className="chart-year-input"
                        value={effectiveEnd}
                        min={effectiveStart}
                        max={fullEnd ?? undefined}
                        onChange={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) setChartEndYear(v); }}
                      />
                    </label>
                    {(chartStartYear !== fullStart || chartEndYear !== fullEnd) && (
                      <button
                        className="chart-year-reset"
                        onClick={() => { setChartStartYear(fullStart); setChartEndYear(fullEnd); }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
                <section className="chart-section">
                  <h2>Income, Expenses & Net</h2>
                  <OverviewLineChart years={filteredYears} negativeZoneColor={scenarioDefaults.negativeZoneColor} />
                </section>
                <section className="chart-section">
                  <h2>Income & Expense Breakdown</h2>
                  <StackedBarChart years={filteredYears} negativeZoneColor={scenarioDefaults.negativeZoneColor} />
                </section>
                <section className="chart-section">
                  <h2>Investment Account Balance Projection</h2>
                  <InvestmentBalanceChart accountBalances={filteredAccountBalances} negativeZoneColor={scenarioDefaults.negativeZoneColor} />
                </section>
              </div>
            )}

            {activeView === 'table' && (
              <DataTable
                years={detail.calculated.years}
                scenarioName={detail.scenario.name}
                accountBalances={detail.calculated.accountBalances}
              />
            )}
          </div>

          {editingModel && (
            <YearsContext value={detail.calculated.namedYears}>
              <ModelFormPanel
                key={editingModel.id}
                model={editingModel}
                defaults={scenarioDefaults}
                scenarioEndYear={detail.scenario.config.endYear}
                isNew={newModel !== null}
                onSave={handleSaveModel}
                onDelete={handleDeleteModel}
                onCancel={() => {
                  setEditingModelId(null);
                  setNewModel(null);
                }}
              />
            </YearsContext>
          )}
        </div>
      )}

      {!loading && !compareResults && !detail && defaults && (
        <div className="empty-state">
          <div className="empty-state-content">
            <h2>Welcome to Vizor</h2>
            <p>
              Vizor helps you project your personal finances over time.
              Create income, expense, and account models to see how your
              financial picture evolves year by year.
            </p>
            <p className="empty-state-hint">
              Click <strong>New Scenario</strong> in the top bar to get started.
            </p>
          </div>
        </div>
      )}

      {showTemplatePicker && (
        <TemplatePicker
          onSelect={handleTemplateSelect}
          onClose={() => setShowTemplatePicker(false)}
        />
      )}

      {showScenarioSettings && detail && (
        <ScenarioSettingsModal
          scenario={detail.scenario}
          scenarios={scenarios}
          years={detail.calculated.namedYears}
          saving={saving}
          onSave={handleSaveSettings}
          onClose={() => setShowScenarioSettings(false)}
        />
      )}

      {showYears && detail && (
        <YearsModal
          scenario={detail.scenario}
          saving={saving}
          onSave={(update) => handleSaveYears(detail.scenario.id, update)}
          onClose={() => setShowYears(false)}
        />
      )}

      {showSettings && defaults && (
        <SettingsModal
          defaults={defaults}
          onSave={(updated) => setDefaults(updated)}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

export default App;
