import { useState } from 'react';
import type { SocialSecurityModel, Defaults, YearRef } from '../../types/models';
import { useYears } from '../../utils/years';
import YearInput from './YearInput';

interface Props {
  model: SocialSecurityModel<YearRef>;
  defaults: Defaults;
  onSave: (model: SocialSecurityModel<YearRef>) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function SocialSecurityForm({ model, defaults, onSave, onDelete, onCancel }: Props) {
  const [form, setForm] = useState({ ...model });
  const { resolve } = useYears();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.description.trim()) errs.description = 'Required';
    if (!form.annualBenefit || form.annualBenefit <= 0) errs.annualBenefit = 'Must be positive';
    if (!form.startYear) errs.startYear = 'Required';
    if (!form.endYear) errs.endYear = 'Required';
    if (resolve(form.endYear) < resolve(form.startYear)) errs.endYear = 'Must be after start year';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSave() {
    if (validate()) onSave(form);
  }

  return (
    <>
      <div className="form-body">
        <div className="form-group">
          <label>Whose benefit?</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          {errors.description && <div className="form-error">{errors.description}</div>}
        </div>
        <div className="form-group">
          <label>Estimated annual benefit</label>
          <input type="number" value={form.annualBenefit || ''} onChange={(e) => setForm({ ...form, annualBenefit: Number(e.target.value) })} />
          <div className="form-hint">Check ssa.gov for your estimated benefit</div>
          {errors.annualBenefit && <div className="form-error">{errors.annualBenefit}</div>}
        </div>
        <YearInput label="Start year" value={form.startYear} error={errors.startYear} onChange={(startYear) => setForm({ ...form, startYear })} />
        <YearInput label="End year" value={form.endYear} error={errors.endYear} onChange={(endYear) => setForm({ ...form, endYear })} />
        <div className="form-group">
          <label>Annual COLA (%)</label>
          <input type="number" step="0.1" value={form.increaseRate} onChange={(e) => setForm({ ...form, increaseRate: Number(e.target.value) })} />
          <div className="form-hint">Default: {defaults.socialSecurityCOLA}%</div>
        </div>
      </div>
      <div className="form-actions">
        {onDelete && <button className="btn-delete" onClick={onDelete}>Delete</button>}
        <button className="btn-cancel" onClick={onCancel}>Cancel</button>
        <button className="btn-save" onClick={handleSave}>Save</button>
      </div>
    </>
  );
}
