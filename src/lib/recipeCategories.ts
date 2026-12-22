// Categorías fijas para encontrar recetas como se piensa al hacer el menú: con qué aparato, cuánto tiempo, si va en táper
// o se cocina en lote. Salen de lo que ya tiene cada receta (etiquetas, minutos, tipo de dieta y de comida): no hay que
// clasificar nada a mano. También dice si una receta encaja con «Tu semana en la cocina» del cliente.
import { ApplianceId, WeekPrefs, isEmptyWeekPrefs } from './weekPrefs'

interface Classifiable {
  tags?: string[] | null; diet_types?: string[] | null; meal_type?: string | null; prep_minutes?: number | null
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const hasTag = (r: Classifiable, ...names: string[]) => (r.tags ?? []).some(t => names.includes(fold(t)))

/** Cómo se escribe cada aparato en las etiquetas de las recetas (sin acentos ni mayúsculas). */
const APPLIANCE_TAGS: Record<ApplianceId, string[]> = {
  horno: ['horno'],
  freidora: ['freidora de aire', 'freidora', 'airfryer', 'air fryer'],
  microondas: ['microondas'],
  sandwichera: ['sandwichera'],
  batidora: ['batidora'],
  olla: ['olla rapida', 'olla express', 'olla a presion'],
}

/** Los aparatos que pide una receta según sus etiquetas («sin horno» no cuenta como horno). */
export function recipeAppliances(r: Classifiable): ApplianceId[] {
  return (Object.keys(APPLIANCE_TAGS) as ApplianceId[]).filter(id => hasTag(r, ...APPLIANCE_TAGS[id]))
}

export interface RecipeCategory { id: string; label: string; group: 'aparato' | 'cocina' | 'tiempo' | 'dieta'; test: (r: Classifiable) => boolean }

export const RECIPE_CATEGORIES: RecipeCategory[] = [
  { id: 'freidora', label: 'Freidora de aire', group: 'aparato', test: r => recipeAppliances(r).includes('freidora') },
  { id: 'horno', label: 'Horno', group: 'aparato', test: r => recipeAppliances(r).includes('horno') },
  { id: 'microondas', label: 'Microondas', group: 'aparato', test: r => recipeAppliances(r).includes('microondas') },
  { id: 'sandwichera', label: 'Sandwichera', group: 'aparato', test: r => recipeAppliances(r).includes('sandwichera') },
  { id: 'sin-cocinar', label: 'Sin cocinar', group: 'cocina', test: r => hasTag(r, 'sin cocinar') },
  { id: 'taper', label: 'Para táper', group: 'cocina', test: r => hasTag(r, 'taper', 'tupper', 'tuper') },
  { id: 'lote', label: 'Cocinar en lote', group: 'cocina', test: r => hasTag(r, 'batch cooking', 'cocinar en lote', 'lote') },
  { id: '15min', label: 'En 15 min', group: 'tiempo', test: r => r.prep_minutes != null && r.prep_minutes <= 15 },
  { id: '30min', label: 'En 30 min', group: 'tiempo', test: r => r.prep_minutes != null && r.prep_minutes <= 30 },
  { id: 'proteina', label: 'Alta en proteína', group: 'dieta', test: r => (r.diet_types ?? []).includes('alta en proteína') },
  { id: 'desayuno', label: 'Desayunos', group: 'dieta', test: r => r.meal_type === 'desayuno' },
]

/** Las que cumplan TODAS las categorías elegidas. */
export function filterByCategories<T extends Classifiable>(recipes: T[], ids: string[]): T[] {
  const chosen = RECIPE_CATEGORIES.filter(c => ids.includes(c.id))
  return chosen.length === 0 ? recipes : recipes.filter(r => chosen.every(c => c.test(r)))
}

/** Las categorías que tienen alguna receta (para no enseñar botones que dan una lista vacía). */
export function usedCategories(recipes: Classifiable[]): RecipeCategory[] {
  return RECIPE_CATEGORIES.filter(c => recipes.some(c.test))
}

/** Etiquetas libres que ya salen como categoría: no hace falta repetirlas como #etiqueta. */
export function isCategoryTag(tag: string): boolean {
  const t = fold(tag)
  return Object.values(APPLIANCE_TAGS).some(names => names.includes(t)) || ['sin cocinar', 'taper', 'tupper', 'tuper', 'batch cooking', 'cocinar en lote', 'lote'].includes(t)
}

const MINUTES: Record<string, number> = { rapido: 15, normal: 30, tiempo: Infinity }

/** Lo más largo que puede cocinar en la semana: un día «con tiempo» o cocinar en lote no tienen tope. */
export function maxCookMinutes(prefs: WeekPrefs): number {
  if (prefs.cookMode === 'lote') return Infinity
  const known = prefs.days.filter((d): d is NonNullable<typeof d> => d != null && d in MINUTES).map(d => MINUTES[d])
  return known.length === 0 ? Infinity : Math.max(...known)
}

const APPLIANCE_LABEL: Record<ApplianceId, string> = {
  horno: 'horno', freidora: 'freidora de aire', microondas: 'microondas', sandwichera: 'sandwichera', batidora: 'batidora', olla: 'olla rápida',
}

/** Por qué una receta no encaja con la semana que ha contado el cliente. Vacío = encaja (o no ha contado nada). */
export function weekFitIssues(r: Classifiable, prefs: WeekPrefs | null | undefined): string[] {
  if (!prefs || isEmptyWeekPrefs(prefs)) return []
  const issues: string[] = []
  const missing = recipeAppliances(r).filter(a => !prefs.appliances.includes(a))
  if (missing.length) issues.push(`Necesita ${missing.map(a => APPLIANCE_LABEL[a]).join(' y ')}`)
  const max = maxCookMinutes(prefs)
  if (r.prep_minutes != null && r.prep_minutes > max) issues.push(`${r.prep_minutes} min: no tiene días con tanto tiempo`)
  return issues
}
