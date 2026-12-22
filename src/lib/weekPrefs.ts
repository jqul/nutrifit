// Cómo va a ser la semana del cliente en la cocina: qué aparatos tiene, cuánto tiempo tiene cada día y si prefiere cocinar
// a diario o en uno o dos días y congelar. Lo rellena el cliente en su app; el nutricionista lo ve al montar el menú.
// Se guarda en clientes.week_prefs (jsonb). Aquí se limpia lo que llega, para no fiarse de datos viejos o manipulados.

export const APPLIANCES = [
  { id: 'horno', label: 'Horno' },
  { id: 'freidora', label: 'Freidora de aire' },
  { id: 'microondas', label: 'Microondas' },
  { id: 'sandwichera', label: 'Sandwichera' },
  { id: 'batidora', label: 'Batidora' },
  { id: 'olla', label: 'Olla rápida' },
] as const
export type ApplianceId = typeof APPLIANCES[number]['id']

export const DAY_TIMES = [
  { id: 'rapido', option: 'Poco: 15 min', long: 'poco tiempo (15 min)' },
  { id: 'normal', option: 'Unos 30 min', long: 'unos 30 min' },
  { id: 'tiempo', option: 'Con tiempo', long: 'con tiempo' },
  { id: 'taper', option: 'Como fuera con táper', long: 'come fuera con táper' },
  { id: 'fuera', option: 'No cocino (como fuera)', long: 'no cocina' },
] as const
export type DayTime = typeof DAY_TIMES[number]['id']

export const COOK_MODES = [
  { id: 'diario', label: 'Cocino cada día' },
  { id: 'lote', label: 'Cocino 1 o 2 días y congelo' },
] as const
export type CookMode = typeof COOK_MODES[number]['id']

export const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const MAX_PREFS_NOTES = 300
export const MAX_COOK_DAYS = 2

export interface WeekPrefs {
  appliances: ApplianceId[]
  /** Por día, de lunes (0) a domingo (6); null = sin decir. */
  days: (DayTime | null)[]
  cookMode: CookMode | null
  /** Si cocina en lote: qué días (como mucho 2). */
  cookDays: number[]
  notes: string
  /** Lo pone la base de datos al guardar. */
  updatedAt: string | null
}

export const EMPTY_WEEK_PREFS: WeekPrefs = { appliances: [], days: Array(7).fill(null), cookMode: null, cookDays: [], notes: '', updatedAt: null }

const ids = <T extends { id: string }>(list: readonly T[]) => new Set(list.map(x => x.id))
const DAY_TIME_IDS = ids(DAY_TIMES), COOK_MODE_IDS = ids(COOK_MODES)

export function normalizeWeekPrefs(raw: unknown): WeekPrefs {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const appliances = Array.isArray(r.appliances) ? APPLIANCES.map(a => a.id).filter(id => (r.appliances as unknown[]).includes(id)) : []
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = Array.isArray(r.days) ? r.days[i] : null
    return typeof d === 'string' && DAY_TIME_IDS.has(d) ? d as DayTime : null
  })
  const cookMode = typeof r.cookMode === 'string' && COOK_MODE_IDS.has(r.cookMode) ? r.cookMode as CookMode : null
  const cookDays = cookMode === 'lote' && Array.isArray(r.cookDays)
    ? [...new Set(r.cookDays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b).slice(0, MAX_COOK_DAYS)
    : []
  const notes = typeof r.notes === 'string' ? r.notes.trim().slice(0, MAX_PREFS_NOTES) : ''
  const updatedAt = typeof r.updatedAt === 'string' && !isNaN(Date.parse(r.updatedAt)) ? r.updatedAt : null
  return { appliances, days, cookMode, cookDays, notes, updatedAt }
}

/** Lo que se manda a guardar: sin la fecha, que la pone el servidor. */
export function weekPrefsPayload(p: WeekPrefs) {
  const n = normalizeWeekPrefs(p)
  return { appliances: n.appliances, days: n.days, cookMode: n.cookMode, cookDays: n.cookDays, notes: n.notes }
}

export function isEmptyWeekPrefs(p: WeekPrefs): boolean {
  return p.appliances.length === 0 && p.days.every(d => d === null) && p.cookMode === null && p.notes === ''
}

export function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value]
}

/** Para el nutricionista: unas pocas líneas que se leen de un vistazo al montar el menú. */
export function summarizeWeekPrefs(p: WeekPrefs): string[] {
  const lines: string[] = []
  if (p.cookMode === 'lote') {
    lines.push(`Cocina en lote y congela${p.cookDays.length ? ` (${p.cookDays.map(d => DAY_SHORT[d].toLowerCase()).join(' y ')})` : ''}.`)
  } else if (p.cookMode === 'diario') lines.push('Cocina cada día.')
  const groups = new Map<DayTime, number[]>()
  p.days.forEach((d, i) => { if (d) groups.set(d, [...(groups.get(d) ?? []), i]) })
  const dayParts = DAY_TIMES.filter(t => groups.has(t.id)).map(t => `${groups.get(t.id)!.map(i => DAY_SHORT[i]).join(', ')}: ${t.long}`)
  if (dayParts.length) lines.push(dayParts.join(' · '))
  if (p.appliances.length) lines.push(`Tiene: ${p.appliances.map(a => APPLIANCES.find(x => x.id === a)!.label.toLowerCase()).join(', ')}.`)
  else if (!isEmptyWeekPrefs(p)) lines.push('No ha marcado aparatos: solo fuegos.')
  if (p.notes) lines.push(`«${p.notes}»`)
  return lines
}

/** Días desde que lo guardó; null si nunca. */
export function weekPrefsAgeDays(p: WeekPrefs, now = new Date()): number | null {
  if (!p.updatedAt) return null
  return Math.max(0, Math.floor((now.getTime() - Date.parse(p.updatedAt)) / 86_400_000))
}
