import { useEffect, useState } from 'react'
import { CalendarDays, Pencil } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  APPLIANCES, COOK_MODES, DAY_SHORT, DAY_TIMES, DayTime, EMPTY_WEEK_PREFS, MAX_COOK_DAYS, MAX_PREFS_NOTES, WeekPrefs,
  isEmptyWeekPrefs, normalizeWeekPrefs, summarizeWeekPrefs, toggleIn, weekPrefsPayload,
} from '../../lib/weekPrefs'
import { toast } from '../shared/Toast'

const DEMO_PREFS = normalizeWeekPrefs({ cookMode: 'lote', cookDays: [6], appliances: ['horno', 'freidora', 'microondas'], days: ['taper', 'taper', 'rapido', 'taper', 'rapido', 'fuera', 'tiempo'] })

const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${on ? 'bg-accent text-white border-accent' : 'bg-bg border-border text-ink hover:border-accent/50'}`

/**
 * «Tu semana en la cocina»: el cliente dice qué aparatos tiene, cuánto tiempo tiene cada día y si cocina a diario o en lote.
 * Su nutricionista lo ve al montarle el menú de la semana. Si no se puede leer (p. ej. en la vista previa del nutricionista), no se muestra.
 */
export function WeekPrefsCard({ clientId, demoMode, personalMode }: { clientId: string; demoMode?: boolean; personalMode?: boolean }) {
  const [saved, setSaved] = useState<WeekPrefs | null>(null)
  const [draft, setDraft] = useState<WeekPrefs>(EMPTY_WEEK_PREFS)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (demoMode) { setSaved(DEMO_PREFS); return }
    let alive = true
    supabase.rpc('get_my_week_prefs', { p_client_id: clientId }).then(({ data, error }) => {
      if (alive && !error) setSaved(normalizeWeekPrefs(data))
    })
    return () => { alive = false }
  }, [clientId, demoMode])

  if (!saved) return null
  const startEdit = () => { setDraft(saved); setEditing(true) }
  const set = (patch: Partial<WeekPrefs>) => setDraft(d => ({ ...d, ...patch }))

  const save = async () => {
    if (demoMode) { setSaved({ ...draft, updatedAt: new Date().toISOString() }); setEditing(false); toast('Modo demo: no se guarda de verdad', 'ok'); return }
    setSaving(true)
    const { data, error } = await supabase.rpc('set_my_week_prefs', { p_client_id: clientId, p_prefs: weekPrefsPayload(draft) })
    setSaving(false)
    if (error) { toast('No se pudo guardar', 'warn'); return }
    setSaved(normalizeWeekPrefs(data)); setEditing(false); toast('Guardado ✓', 'ok')
  }

  const who = personalMode ? 'Lo tendrás a mano' : 'Tu nutricionista lo ve'
  if (!editing) {
    const lines = summarizeWeekPrefs(saved)
    return (
      <div className="card p-4">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" /> Tu semana en la cocina</p>
          <button onClick={startEdit} className="flex items-center gap-1 text-xs font-bold text-accent flex-shrink-0">
            <Pencil className="w-3.5 h-3.5" /> {isEmptyWeekPrefs(saved) ? 'Rellenar' : 'Cambiar'}
          </button>
        </div>
        {lines.length === 0
          ? <p className="text-sm text-muted">Cuéntanos qué aparatos tienes, cuánto tiempo tienes cada día y si prefieres cocinar en lote. {who} al preparar tu menú.</p>
          : <ul className="space-y-1 mt-2">{lines.map(l => <li key={l} className="text-sm">{l}</li>)}</ul>}
        {saved.updatedAt && <p className="text-xs text-muted mt-2">Actualizado el {new Date(saved.updatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}.</p>}
      </div>
    )
  }

  return (
    <div className="card p-4 space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" /> Tu semana en la cocina</p>
        <p className="text-xs text-muted mt-1">{who} al preparar tu menú. Cámbialo cuando cambie tu semana.</p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">¿Cómo vas a cocinar?</legend>
        <div className="flex flex-wrap gap-2">
          {COOK_MODES.map(m => (
            <button key={m.id} type="button" aria-pressed={draft.cookMode === m.id} className={chip(draft.cookMode === m.id)}
              onClick={() => set({ cookMode: draft.cookMode === m.id ? null : m.id, cookDays: m.id === 'lote' ? draft.cookDays : [] })}>{m.label}</button>
          ))}
        </div>
        {draft.cookMode === 'lote' && (
          <div className="mt-3">
            <p className="text-xs text-muted mb-1.5">¿Qué día o días cocinas? (hasta {MAX_COOK_DAYS})</p>
            <div className="flex flex-wrap gap-1.5">
              {DAY_SHORT.map((d, i) => {
                const on = draft.cookDays.includes(i)
                return <button key={d} type="button" aria-pressed={on} className={chip(on)} disabled={!on && draft.cookDays.length >= MAX_COOK_DAYS}
                  onClick={() => set({ cookDays: toggleIn(draft.cookDays, i).sort((a, b) => a - b) })}>{d}</button>
              })}
            </div>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">Tiempo para cocinar cada día</legend>
        <div className="grid grid-cols-[3rem_1fr] gap-x-2 gap-y-1.5 items-center">
          {DAY_SHORT.map((d, i) => (
            <label key={d} className="contents">
              <span className="text-sm text-muted">{d}</span>
              <select value={draft.days[i] ?? ''} aria-label={`Tiempo el ${d}`}
                onChange={e => set({ days: draft.days.map((x, k) => (k === i ? (e.target.value || null) as DayTime | null : x)) })}
                className="w-full px-3 py-2 bg-bg border border-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-accent/20">
                <option value="">Sin decir</option>
                {DAY_TIMES.map(t => <option key={t.id} value={t.id}>{t.option}</option>)}
              </select>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">Aparatos que tienes <span className="font-normal text-muted">(los fuegos se dan por hechos)</span></legend>
        <div className="flex flex-wrap gap-2">
          {APPLIANCES.map(a => {
            const on = draft.appliances.includes(a.id)
            return <button key={a.id} type="button" aria-pressed={on} className={chip(on)} onClick={() => set({ appliances: toggleIn(draft.appliances, a.id) })}>{a.label}</button>
          })}
        </div>
      </fieldset>

      <label className="block">
        <span className="text-sm font-semibold">Algo más</span>
        <textarea value={draft.notes} onChange={e => set({ notes: e.target.value.slice(0, MAX_PREFS_NOTES) })} rows={2}
          placeholder="El jueves ceno fuera, el finde somos tres…"
          className="mt-1.5 w-full px-3 py-2.5 bg-bg border border-border rounded-xl text-sm outline-none resize-none focus:ring-2 focus:ring-accent/20" />
      </label>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-xl text-sm font-semibold text-muted hover:text-ink">Cancelar</button>
        <button type="button" onClick={save} disabled={saving} className="px-4 py-2 bg-ink text-white rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-40">Guardar</button>
      </div>
    </div>
  )
}
