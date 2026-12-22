// Compra a partir de recetas del libro: el cliente elige qué va a cocinar y para cuántas raciones, y se juntan los
// ingredientes en una lista aparte de la del plan (mezclarlas compraría dos veces lo que ya está en el plan).
// Se guarda en el dispositivo, como el resto de elecciones del cliente: no cambia su plan ni avisa al nutricionista.
import { buildShoppingList, ShoppingItem } from './shoppingList'

export interface RecipePick { recipeId: string; servings: number }
export interface RecipeShopping { picks: RecipePick[]; checked: string[] }

export const MAX_SERVINGS = 20
export const EMPTY_RECIPE_SHOPPING: RecipeShopping = { picks: [], checked: [] }

interface RecipeItemLike { foodName?: string; quantity?: string | number | null; unit?: string | null; fiberG?: string | number | null }
export interface RecipeLike { id: string; name: string; servings?: number | null; items: unknown }

/** Las cantidades de una receta son para todas sus raciones; sin ese dato, se cuenta como una. */
export const recipeServings = (r: Pick<RecipeLike, 'servings'>) => (r.servings && r.servings > 0 ? r.servings : 1)

const clampServings = (n: number) => Math.min(MAX_SERVINGS, Math.max(1, Math.round(n)))

/** Gramos enteros, o un decimal si es poca cantidad: en el súper nadie compra 133,3333 g. */
export const roundQty = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10)

/** Solo se multiplica lo que es un número de verdad: «1/2» o «al gusto» se dejan como los escribió el nutricionista. */
export function scaleQuantity(quantity: string, factor: number): string {
  const text = quantity.trim()
  if (factor === 1 || !/^\d+([.,]\d+)?$/.test(text)) return text
  return String(parseFloat(text.replace(',', '.')) * factor)
}

function scaledItems(recipe: RecipeLike, servings: number) {
  const factor = servings / recipeServings(recipe)
  return (Array.isArray(recipe.items) ? recipe.items as RecipeItemLike[] : []).filter(i => i?.foodName?.trim()).map(i => ({
    foodName: i.foodName as string, unit: i.unit ?? '',
    quantity: scaleQuantity(String(i.quantity ?? ''), factor),
    fiberG: (parseFloat(String(i.fiberG ?? '')) || 0) * factor,
  }))
}

/** Las recetas elegidas que siguen existiendo: si el nutricionista retira una, sale de la compra sin romper nada. */
export function pickedRecipes<T extends RecipeLike>(picks: RecipePick[], recipes: T[]): { recipe: T; servings: number }[] {
  return picks.flatMap(p => {
    const recipe = recipes.find(r => r.id === p.recipeId)
    return recipe ? [{ recipe, servings: p.servings }] : []
  })
}

export function recipeShoppingList(picks: RecipePick[], recipes: RecipeLike[]): ShoppingItem[] {
  return buildShoppingList(pickedRecipes(picks, recipes).map(({ recipe, servings }) => ({ items: scaledItems(recipe, servings) })))
    .map(i => ({ ...i, totalQty: i.totalQty === null ? null : roundQty(i.totalQty) }))
}

/**
 * Añade una receta, cambia sus raciones o la quita (0 raciones). Si con el cambio hace falta MÁS de algo que ya estaba
 * marcado como comprado, se desmarca: si no, quedaría tachado y se volvería a casa sin ello.
 */
export function setRecipeServings(state: RecipeShopping, recipeId: string, servings: number, recipes: RecipeLike[]): RecipeShopping {
  const exists = state.picks.some(p => p.recipeId === recipeId)
  const next = servings <= 0 ? state.picks.filter(p => p.recipeId !== recipeId)
    : exists ? state.picks.map(p => (p.recipeId === recipeId ? { ...p, servings: clampServings(servings) } : p))
    : [...state.picks, { recipeId, servings: clampServings(servings) }]
  const before = new Map(recipeShoppingList(state.picks, recipes).map(i => [i.key, i]))
  const after = new Map(recipeShoppingList(next, recipes).map(i => [i.key, i]))
  const checked = state.checked.filter(key => {
    const a = after.get(key), b = before.get(key)
    if (!a || !b) return false
    if (a.totalQty === null || b.totalQty === null) return a.parts.length <= b.parts.length
    return a.totalQty <= b.totalQty
  })
  return { picks: next, checked }
}

export function toggleRecipeItem(state: RecipeShopping, key: string): RecipeShopping {
  return { ...state, checked: state.checked.includes(key) ? state.checked.filter(k => k !== key) : [...state.checked, key] }
}

const storageKey = (clientId: string) => `recipe-shopping:${clientId}`

export function loadRecipeShopping(clientId: string): RecipeShopping {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(clientId)) ?? 'null')
    if (!raw || !Array.isArray(raw.picks) || !Array.isArray(raw.checked)) return EMPTY_RECIPE_SHOPPING
    return {
      picks: raw.picks.filter((p: RecipePick) => typeof p?.recipeId === 'string' && Number.isFinite(p.servings) && p.servings > 0)
        .map((p: RecipePick) => ({ recipeId: p.recipeId, servings: clampServings(p.servings) })),
      checked: raw.checked.filter((k: unknown) => typeof k === 'string'),
    }
  } catch { return EMPTY_RECIPE_SHOPPING }
}

export function saveRecipeShopping(clientId: string, state: RecipeShopping): void {
  try { localStorage.setItem(storageKey(clientId), JSON.stringify(state)) } catch { /* sin almacenamiento: dura lo que la pestaña */ }
}
