import { useState } from 'react';
import type { RetirementAccountModel, Schedule, Defaults, IncreaseType, YearRef } from '../../types/models';
import { useYears } from '../../utils/years';
import YearInput from './YearInput';

interface Props {
  model: RetirementAccountModel<YearRef>;
  defaults: Defaults;
  scenarioEndYear: number;
  onSave: (model: RetirementAccountModel<YearRef>) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

const currentYear = new Date().getFullYear();

const EMPTY_CONTRIBUTIONS: Schedule = {
  amount: 0,
  startYear: currentYear,
  endYear: currentYear + 20,
  increaseType: 'percent',
  increaseRate: 0,
};

function emptyDistributions(endYear: number, cpiRate: number): Schedule<YearRef> {
  return {
    amount: 0,
    startYear: currentYear + 20,
    endYear,
    increaseType: 'percent',
    increaseRate: cpiRate,
    taxRate: 0,
  };
}

function withDistributionDefaults(
  schedule: Schedule<YearRef> | null,
  endYear: number,
  cpiRate: number,
): Schedule<YearRef> {
  const base = schedule ?? emptyDistributions(endYear, cpiRate);
  return { ...base, taxRate: base.taxRate ?? 0 };
}

export default function RetirementAccountForm({ model, defaults, scenarioEndYear, onSave, onDelete, onCancel }: Props) {
  const [form, setForm] = useState({ ...model });
  const [showContrib, setShowContrib] = useState(model.contributions !== null);
  const [showDistrib, setShowDistrib] = useState(model.distributions !== null);
  const [contrib, setContrib] = useState<Schedule<YearRef>>(model.contributions ?? { ...EMPTY_CONTRIBUTIONS });
  const [distrib, setDistrib] = useState<Schedule<YearRef>>(
    withDistributionDefaults(model.distributions, scenarioEndYear, defaults.cpiRate),
  );
  const { resolve } = useYears();
  const [errors, setErrors] = useState<Record<string, string>>({});

  // The engine ignores an account before its balance year.
  function startsBeforeBalance(schedule: Schedule<YearRef>): boolean {
    const startYear = resolve(schedule.startYear);
    return schedule.amount > 0 && startYear > 0 && startYear < form.balanceAsOfYear;
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.description.trim()) errs.description = 'Required';
    if (form.currentBalance === undefined || form.currentBalance === null) errs.currentBalance = 'Required';
    if (!form.balanceAsOfYear) errs.balanceAsOfYear = 'Required';
    if (form.growthRate === undefined || form.growthRate === null) errs.growthRate = 'Required';
    if (showContrib) {
      if (contrib.amount !== 0 && (!contrib.amount || contrib.amount <= 0)) errs.contribAmount = 'Must be positive';
      if (!contrib.startYear) errs.contribStartYear = 'Required';
      if (!contrib.endYear) errs.contribEndYear = 'Required';
      if (resolve(contrib.endYear) < resolve(contrib.startYear)) errs.contribEndYear = 'Must be after start year';
    }
    if (showDistrib) {
      if (distrib.amount !== 0 && (!distrib.amount || distrib.amount <= 0)) errs.distribAmount = 'Must be positive';
      if (!distrib.startYear) errs.distribStartYear = 'Required';
      if (!distrib.endYear) errs.distribEndYear = 'Required';
      if (resolve(distrib.endYear) < resolve(distrib.startYear)) errs.distribEndYear = 'Must be after start year';
      if ((distrib.taxRate ?? 0) < 0 || (distrib.taxRate ?? 0) > 100) errs.distribTaxRate = 'Must be between 0 and 100';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSave() {
    if (!validate()) return;
    onSave({
      ...form,
      contributions: showContrib && contrib.amount > 0 ? contrib : null,
      distributions: showDistrib && distrib.amount > 0 ? distrib : null,
    });
  }

  return (
    <>
      <div className="form-body">
        <div className="form-group">
          <label>Which account?</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          {errors.description && <div className="form-error">{errors.description}</div>}
        </div>
        <div className="form-group">
          <label>Current balance</label>
          <input type="number" value={form.currentBalance || ''} onChange={(e) => setForm({ ...form, currentBalance: Number(e.target.value) })} />
          {errors.currentBalance && <div className="form-error">{errors.currentBalance}</div>}
        </div>
        <div className="form-group">
          <label>Balance as of year</label>
          <input type="number" value={form.balanceAsOfYear || ''} onChange={(e) => setForm({ ...form, balanceAsOfYear: Number(e.target.value) })} />
          {errors.balanceAsOfYear && <div className="form-error">{errors.balanceAsOfYear}</div>}
        </div>
        <div className="form-group">
          <label>Expected annual return (%)</label>
          <input type="number" step="0.1" value={form.growthRate} onChange={(e) => setForm({ ...form, growthRate: Number(e.target.value) })} />
          <div className="form-hint">Default: {defaults.retirementGrowthRate}%</div>
          {errors.growthRate && <div className="form-error">{errors.growthRate}</div>}
        </div>

        {/* Contributions */}
        <div className="form-section-label-row">
          <div
            className="form-section-label"
            onClick={() => setShowContrib(!showContrib)}
          >
            {showContrib ? '▾' : '▸'} Contributions
          </div>
          {showContrib && (
            <button
              type="button"
              className="btn-clear-link"
              onClick={() => setContrib({ ...EMPTY_CONTRIBUTIONS })}
            >
              Clear
            </button>
          )}
        </div>
        {showContrib && (
          <>
            <div className="form-group">
              <label>Annual contribution</label>
              <input type="number" value={contrib.amount || ''} onChange={(e) => setContrib({ ...contrib, amount: Number(e.target.value) })} />
              {errors.contribAmount && <div className="form-error">{errors.contribAmount}</div>}
            </div>
            <YearInput label="Contributions start year" value={contrib.startYear} error={errors.contribStartYear} onChange={(startYear) => setContrib({ ...contrib, startYear })}>
              {startsBeforeBalance(contrib) && (
                <div className="form-warning">This account's balance starts in {form.balanceAsOfYear}, so contributions before then are ignored.</div>
              )}
            </YearInput>
            <YearInput label="Contributions end year" value={contrib.endYear} error={errors.contribEndYear} onChange={(endYear) => setContrib({ ...contrib, endYear })} />
            <div className="form-group">
              <label>How do contributions grow?</label>
              <select value={contrib.increaseType} onChange={(e) => setContrib({ ...contrib, increaseType: e.target.value as IncreaseType })}>
                <option value="percent">Percent</option>
                <option value="flat">Flat amount</option>
              </select>
            </div>
            <div className="form-group">
              <label>Annual increase</label>
              <input type="number" step="0.1" value={contrib.increaseRate} onChange={(e) => setContrib({ ...contrib, increaseRate: Number(e.target.value) })} />
            </div>
          </>
        )}

        {/* Distributions */}
        <div className="form-section-label-row">
          <div
            className="form-section-label"
            onClick={() => setShowDistrib(!showDistrib)}
          >
            {showDistrib ? '▾' : '▸'} Distributions
          </div>
          {showDistrib && (
            <button
              type="button"
              className="btn-clear-link"
              onClick={() => setDistrib(withDistributionDefaults(null, scenarioEndYear, defaults.cpiRate))}
            >
              Clear
            </button>
          )}
        </div>
        {showDistrib && (
          <>
            <div className="form-group">
              <label>Annual withdrawal</label>
              <input type="number" value={distrib.amount || ''} onChange={(e) => setDistrib({ ...distrib, amount: Number(e.target.value) })} />
              {errors.distribAmount && <div className="form-error">{errors.distribAmount}</div>}
            </div>
            <YearInput label="Withdrawals start year" value={distrib.startYear} error={errors.distribStartYear} onChange={(startYear) => setDistrib({ ...distrib, startYear })}>
              {startsBeforeBalance(distrib) && (
                <div className="form-warning">This account's balance starts in {form.balanceAsOfYear}, so withdrawals before then are ignored.</div>
              )}
            </YearInput>
            <YearInput label="Withdrawals end year" value={distrib.endYear} error={errors.distribEndYear} onChange={(endYear) => setDistrib({ ...distrib, endYear })} />
            <div className="form-group">
              <label>How do withdrawals grow?</label>
              <select value={distrib.increaseType} onChange={(e) => setDistrib({ ...distrib, increaseType: e.target.value as IncreaseType })}>
                <option value="percent">Percent</option>
                <option value="flat">Flat amount</option>
              </select>
            </div>
            <div className="form-group">
              <label>Annual increase</label>
              <input type="number" step="0.1" value={distrib.increaseRate} onChange={(e) => setDistrib({ ...distrib, increaseRate: Number(e.target.value) })} />
              <div className="form-hint">Scenario CPI rate: {defaults.cpiRate}%</div>
            </div>
            <div className="form-group">
              <label>Tax rate on withdrawals (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={distrib.taxRate ?? 0}
                onChange={(e) => setDistrib({ ...distrib, taxRate: Number(e.target.value) })}
              />
              <div className="form-hint">The portion of each withdrawal paid in taxes. After-tax amount is credited to income; gross amount still depletes the account.</div>
              {errors.distribTaxRate && <div className="form-error">{errors.distribTaxRate}</div>}
            </div>
          </>
        )}
      </div>
      <div className="form-actions">
        {onDelete && <button className="btn-delete" onClick={onDelete}>Delete</button>}
        <button className="btn-cancel" onClick={onCancel}>Cancel</button>
        <button className="btn-save" onClick={handleSave}>Save</button>
      </div>
    </>
  );
}
