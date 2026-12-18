import { Minus, Plus } from 'lucide-react'
import { MAX_SERVINGS } from '../../lib/recipeShopping'

/** − 2 raciones + : en el libro de recetas y en la compra de recetas. */
export function ServingsStepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const btn = 'w-9 h-9 flex items-center justify-center rounded-lg bg-bg-alt text-ink hover:bg-accent/10 disabled:opacity-40 transition-colors'
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0" role="group" aria-label={`Raciones de ${label}`}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Una ración menos"><Minus className="w-3.5 h-3.5" /></button>
      <span className="text-sm font-semibold text-center min-w-[5.2rem]" aria-live="polite">{value} {value === 1 ? 'ración' : 'raciones'}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= MAX_SERVINGS} aria-label="Una ración más"><Plus className="w-3.5 h-3.5" /></button>
    </div>
  )
}
