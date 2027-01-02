import type { ReactNode } from 'react';
import type { YearRef } from '../../types/models';
import { describeYear, useYears } from '../../utils/years';

interface Props {
  label: string;
  value: YearRef;
  onChange: (value: YearRef) => void;
  error?: string;
  /** Shown between the field and its error. */
  children?: ReactNode;
}

/** A year field. It can follow a named year if the scenario has any. */
export default function YearInput({ label, value, onChange, error, children }: Props) {
  const { years, resolve } = useYears();
  const ref = typeof value === 'object' ? value : null;
  const resolved = resolve(value);
  const isMissing = ref !== null && Number.isNaN(resolved);

  function handleSelect(id: string) {
    if (id) onChange({ var: id });
    else onChange(isMissing ? 0 : resolved); // Keep the year it stood for
  }

  return (
    <div className="form-group">
      <label>{label}</label>
      {(years.length > 0 || ref) && (
        <select
          className="year-source"
          aria-label={`${label}: named year`}
          value={ref?.var ?? ''}
          onChange={(e) => handleSelect(e.target.value)}
        >
          <option value="">A specific year</option>
          {years.map((y) => <option key={y.id} value={y.id}>{y.name} ({y.value})</option>)}
          {isMissing && <option value={ref.var} disabled>Deleted year</option>}
        </select>
      )}
      {ref ? (
        <div className="year-offset">
          <span>plus</span>
          <input
            type="number"
            step="1"
            min={-100}
            max={100}
            placeholder="0"
            aria-label={`${label}: years to add`}
            title="Use a negative number for years before"
            value={ref.offset || ''}
            onChange={(e) => {
              const offset = Math.trunc(Number(e.target.value));
              onChange(offset ? { var: ref.var, offset } : { var: ref.var });
            }}
          />
          <span>years</span>
          {!isMissing && <span className="year-result">→ {resolved} ({describeYear(ref, years)})</span>}
        </div>
      ) : (
        <input
          type="number"
          aria-label={label}
          value={(value as number) || ''}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}
      {children}
      {isMissing
        ? <div className="form-error">This named year was deleted. Choose another.</div>
        : error && <div className="form-error">{error}</div>}
    </div>
  );
}
