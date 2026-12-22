// Lista de la compra del plan para varios días y personas. Antes se sumaba cada comida del plan una sola vez: con un plan
// igual todos los días salía la compra de UN día, y con cuadrante semanal faltaban las comidas que se repiten cada día.
// Aquí se recorren los días de verdad (desde hoy), con las opciones que ha elegido el cliente, y se multiplica por personas.
import { DietMeal } from '../types'
import { resolveTodaysMeals } from './planMeals'
import { ShoppingItem, buildShoppingList } from './shoppingList'
import { roundQty, scaleQuantity } from './recipeShopping'

export const MAX_DAYS = 7
export const MAX_PEOPLE = 8
export interface WeekShoppingOptions { days: number; people: number }
export const DEFAULT_WEEK_SHOPPING: WeekShoppingOptions = { days: 7, people: 1 }

const clamp = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(1, Math.round(n))) : 1)

/** Los días que cubre la compra, empezando por hoy (0 = lunes … 6 = domingo). */
export function shoppingDays(startDay: number, days: number): number[] {
  return Array.from({ length: clamp(days, MAX_DAYS) }, (_, k) => (startDay + k) % 7)
}

export function weekShoppingList(meals: DietMeal[], opts: WeekShoppingOptions & {
  startDay: number; dayType: 'on' | 'off'; optionChoices: Record<string, string>
}): ShoppingItem[] {
  const people = clamp(opts.people, MAX_PEOPLE)
  const dayMeals = shoppingDays(opts.startDay, opts.days).flatMap(day => resolveTodaysMeals(meals, day, opts.dayType, opts.optionChoices))
  return buildShoppingList(dayMeals.map(m => ({
    items: m.items.map(i => ({ foodName: i.foodName, unit: i.unit, quantity: scaleQuantity(String(i.quantity ?? ''), people), fiberG: (i.fiberG || 0) * people })),
  }))).map(i => ({ ...i, totalQty: i.totalQty === null ? null : roundQty(i.totalQty) }))
}

const storageKey = (clientId: string) => `week-shopping:${clientId}`

export function loadWeekShopping(clientId: string): WeekShoppingOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(clientId)) ?? 'null')
    if (!raw || typeof raw !== 'object') return DEFAULT_WEEK_SHOPPING
    return { days: clamp(Number(raw.days), MAX_DAYS), people: clamp(Number(raw.people), MAX_PEOPLE) }
  } catch { return DEFAULT_WEEK_SHOPPING }
}

export function saveWeekShopping(clientId: string, opts: WeekShoppingOptions): void {
  try { localStorage.setItem(storageKey(clientId), JSON.stringify(opts)) } catch { /* sin almacenamiento: dura lo que la pestaña */ }
}
