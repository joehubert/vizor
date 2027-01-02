import { useState } from 'react';
import type { OneTimeExpenseModel, YearRef } from '../../types/models';
import YearInput from './YearInput';

interface Props {
  model: OneTimeExpenseModel<YearRef>;
  onSave: (model: OneTimeExpenseModel<YearRef>) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function OneTimeExpenseForm({ model, onSave, onDelete, onCancel }: Props) {
  const [form, setForm] = useState({ ...model });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.description.trim()) errs.description = 'Required';
    if (!form.amount || form.amount <= 0) errs.amount = 'Must be positive';
    if (!form.year) errs.year = 'Required';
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
          <label>What's this expense?</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          {errors.description && <div className="form-error">{errors.description}</div>}
        </div>
        <div className="form-group">
          <label>Amount</label>
          <input type="number" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
          {errors.amount && <div className="form-error">{errors.amount}</div>}
        </div>
        <YearInput label="Year" value={form.year} error={errors.year} onChange={(year) => setForm({ ...form, year })} />
      </div>
      <div className="form-actions">
        {onDelete && <button className="btn-delete" onClick={onDelete}>Delete</button>}
        <button className="btn-cancel" onClick={onCancel}>Cancel</button>
        <button className="btn-save" onClick={handleSave}>Save</button>
      </div>
    </>
  );
}
