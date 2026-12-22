// Clasificación de las plantillas de plan: objetivo, tipo de dieta y estilo de cocina. Se guarda dentro del propio
// plan de la plantilla (plan.meta), así que no hace falta tocar la base de datos. Sirve para buscar y, al asignar un
// plan, ordenar primero las que encajan con el cliente.
import { PresetGoal } from '../types'
import { GOAL_OPTIONS } from './constants'
import { DIET_TYPES } from './recipeMeta'
import { WeekPrefs } from './weekPrefs'

export const TEMPLATE_STYLES = ['cocina en lote', 'rápida', 'para táper', 'freidora de aire', 'sin cocinar', 'económica', 'familiar'] as const
export type TemplateStyle = typeof TEMPLATE_STYLES[number]

export interface TemplateMeta { goal: PresetGoal | null; dietTypes: string[]; styles: TemplateStyle[] }

export const EMPTY_TEMPLATE_META: TemplateMeta = { goal: null, dietTypes: [], styles: [] }

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T[] =>
  Array.isArray(value) ? allowed.filter(a => value.includes(a)) : []

/** Lee plan.meta tolerando plantillas antiguas sin clasificar o datos raros. */
export function readTemplateMeta(plan: unknown): TemplateMeta {
  const meta = (plan && typeof plan === 'object' ? (plan as { meta?: unknown }).meta : null) as Record<string, unknown> | null
  if (!meta || typeof meta !== 'object') return EMPTY_TEMPLATE_META
  const goal = GOAL_OPTIONS.find(g => g === meta.goal) ?? null
  return { goal, dietTypes: pick(meta.dietTypes, DIET_TYPES), styles: pick(meta.styles, TEMPLATE_STYLES) }
}

export function isEmptyTemplateMeta(m: TemplateMeta): boolean {
  return !m.goal && m.dietTypes.length === 0 && m.styles.length === 0
}

export function templateKcal(plan: unknown): number | null {
  const k = Number((plan as { kcalTarget?: unknown } | null)?.kcalTarget)
  return Number.isFinite(k) && k > 0 ? k : null
}

export interface TemplateFilter { query?: string; goal?: PresetGoal | null; dietType?: string | null; style?: TemplateStyle | null }

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

export function filterTemplates<T extends { name: string; plan: unknown }>(templates: T[], f: TemplateFilter): T[] {
  const q = fold(f.query ?? '')
  return templates.filter(t => {
    const m = readTemplateMeta(t.plan)
    if (f.goal && m.goal !== f.goal) return false
    if (f.dietType && !m.dietTypes.includes(f.dietType)) return false
    if (f.style && !m.styles.includes(f.style)) return false
    return !q || fold(t.name).includes(q)
  })
}

/** Por qué esta plantilla le encaja a este cliente (vacío si nada en especial). */
export function templateFitReasons(plan: unknown, client: { goal?: string | null; kcal?: number | null; weekPrefs?: WeekPrefs | null }): string[] {
  const m = readTemplateMeta(plan)
  const reasons: string[] = []
  if (m.goal && m.goal === client.goal) reasons.push('Su objetivo')
  const k = templateKcal(plan)
  if (k && client.kcal && Math.abs(k - client.kcal) <= client.kcal * 0.1) reasons.push('Kcal parecidas')
  if (client.weekPrefs?.cookMode === 'lote' && m.styles.includes('cocina en lote')) reasons.push('Cocina en lote')
  return reasons
}

/** Primero las que más encajan; a igualdad, las de kcal más cercanas y luego por nombre. */
export function rankTemplates<T extends { name: string; plan: unknown }>(templates: T[], client: { goal?: string | null; kcal?: number | null; weekPrefs?: WeekPrefs | null }): T[] {
  const dist = (t: T) => { const k = templateKcal(t.plan); return k && client.kcal ? Math.abs(k - client.kcal) : Infinity }
  return [...templates].sort((a, b) =>
    templateFitReasons(b.plan, client).length - templateFitReasons(a.plan, client).length || dist(a) - dist(b) || a.name.localeCompare(b.name))
}
