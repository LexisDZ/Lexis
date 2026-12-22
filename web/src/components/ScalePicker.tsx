'use client';

/** One-tap replacement for a short numeric <select>; the current choice is spelled out above the scale. */
export function ScalePicker({ label, labels, value, base = 0, cumulative = false, onChange, disabled }: {
  label: string;
  labels: readonly string[];
  /** Null while nothing is chosen. */
  value: number | null;
  /** The number the first option stands for. */
  base?: number;
  /** Tint every option up to the chosen one, for scales that read as "how much". */
  cumulative?: boolean;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return <div className="confidence" role="radiogroup" aria-label={label}>
    <div className="confidence-head"><span>{label}</span><strong>{value === null ? '未选择' : labels[value - base]}</strong></div>
    <div className="confidence-scale" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}>
      {labels.map((text, index) => {
        const option = index + base;
        return <button key={text} type="button" role="radio" aria-checked={value === option} aria-label={text} disabled={disabled} className={cumulative && value !== null && option <= value ? 'on' : ''} onClick={() => onChange(option)}>{option}</button>;
      })}
    </div>
  </div>;
}
