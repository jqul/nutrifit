import { Minus, Plus } from 'lucide-react'

/** − 3 días + : un contador pequeño con texto en singular y plural. */
export function Stepper({ value, onChange, min = 1, max, singular, plural, label }: {
  value: number; onChange: (n: number) => void; min?: number; max: number; singular: string; plural: string; label: string
}) {
  const btn = 'w-9 h-9 flex items-center justify-center rounded-lg bg-bg-alt text-ink hover:bg-accent/10 disabled:opacity-40 transition-colors'
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Un${singular.endsWith('a') ? 'a' : ''} ${singular} menos`}><Minus className="w-3.5 h-3.5" /></button>
      <span className="text-sm font-semibold text-center min-w-[5.2rem]" aria-live="polite">{value} {value === 1 ? singular : plural}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`Un${singular.endsWith('a') ? 'a' : ''} ${singular} más`}><Plus className="w-3.5 h-3.5" /></button>
    </div>
  )
}
