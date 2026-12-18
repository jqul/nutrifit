import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { EMPTY_RECIPE_SHOPPING, RecipeShopping, loadRecipeShopping, pickedRecipes, recipeShoppingList, saveRecipeShopping, setRecipeServings, toggleRecipeItem } from './recipeShopping'

const it_ = (foodName: string, quantity: string, unit = 'g') => ({ foodName, quantity, unit, fiberG: '1' })
const pollo = { id: 'a', name: 'Pollo con arroz', servings: 1, items: [it_('Arroz', '80'), it_('Pollo', '160'), it_('Sal', 'al gusto', '')] }
const curry = { id: 'b', name: 'Curry', servings: 2, items: [it_('arroz', '150'), it_('Cebolla', '1/2', 'ud')] }
const sinDato = { id: 'c', name: 'Sin raciones', servings: null, items: [it_('Huevo', '2', 'ud')] }
const todas = [pollo, curry, sinDato]
const qty = (s: RecipeShopping, key: string) => recipeShoppingList(s.picks, todas).find(i => i.key === key)

describe('recipeShoppingList', () => {
  it('escala por raciones y suma el mismo ingrediente de varias recetas', () => {
    // 80 g x 2 raciones + 150 g (2 raciones) x 1/2
    const items = recipeShoppingList([{ recipeId: 'a', servings: 2 }, { recipeId: 'b', servings: 1 }], todas)
    expect(items.find(i => i.key === 'arroz|g')?.totalQty).toBe(235)
    expect(items.find(i => i.key === 'pollo|g')?.totalQty).toBe(320)
  })
  it('no multiplica lo que no es un número', () => {
    const items = recipeShoppingList([{ recipeId: 'a', servings: 3 }], todas)
    expect(items.find(i => i.foodName === 'Sal')).toMatchObject({ totalQty: null, parts: ['al gusto'] })
  })
  it('redondea las cantidades raras', () => {
    const r = { id: 'x', name: 'x', servings: 3, items: [it_('Arroz', '100'), it_('Ajo', '4')] }
    const items = recipeShoppingList([{ recipeId: 'x', servings: 1 }], [r])
    expect(items.map(i => i.totalQty)).toEqual([1.3, 33])
  })
  it('una receta sin raciones cuenta como una, y las retiradas se ignoran', () => {
    expect(recipeShoppingList([{ recipeId: 'c', servings: 2 }, { recipeId: 'borrada', servings: 1 }], todas)[0].totalQty).toBe(4)
    expect(pickedRecipes([{ recipeId: 'borrada', servings: 1 }], todas)).toEqual([])
  })
  it('aguanta una receta con los ingredientes mal guardados', () => {
    expect(recipeShoppingList([{ recipeId: 'z', servings: 1 }], [{ id: 'z', name: 'z', items: null }])).toEqual([])
  })
})

describe('setRecipeServings', () => {
  it('añade, cambia sin duplicar y quita', () => {
    let s = setRecipeServings(EMPTY_RECIPE_SHOPPING, 'a', 2, todas)
    s = setRecipeServings(s, 'a', 3, todas)
    expect(s.picks).toEqual([{ recipeId: 'a', servings: 3 }])
    expect(setRecipeServings(s, 'a', 0, todas).picks).toEqual([])
    expect(setRecipeServings(s, 'a', 99, todas).picks[0].servings).toBe(20)
  })
  it('desmarca lo comprado si ahora hace falta más, y no si hace falta igual o menos', () => {
    let s = setRecipeServings(EMPTY_RECIPE_SHOPPING, 'a', 2, todas)
    s = toggleRecipeItem(toggleRecipeItem(s, 'arroz|g'), 'pollo|g')
    const conCurry = setRecipeServings(s, 'b', 2, todas)
    expect(conCurry.checked).toEqual(['pollo|g'])
    expect(setRecipeServings(s, 'a', 1, todas).checked).toEqual(['arroz|g', 'pollo|g'])
    expect(setRecipeServings(s, 'a', 0, todas).checked).toEqual([])
    expect(qty(conCurry, 'arroz|g')?.totalQty).toBe(310)
  })
})

describe('guardado en el dispositivo', () => {
  const store = new Map<string, string>()
  beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('recuerda la compra de cada cliente por separado', () => {
    const s = { picks: [{ recipeId: 'a', servings: 2 }], checked: ['arroz|g'] }
    saveRecipeShopping('c1', s)
    expect(loadRecipeShopping('c1')).toEqual(s)
    expect(loadRecipeShopping('c2')).toEqual(EMPTY_RECIPE_SHOPPING)
  })
  it('con datos rotos o sin almacenamiento empieza vacía en vez de fallar', () => {
    store.set('recipe-shopping:c1', '{no')
    expect(loadRecipeShopping('c1')).toEqual(EMPTY_RECIPE_SHOPPING)
    store.set('recipe-shopping:c1', JSON.stringify({ picks: [{ recipeId: 'a', servings: -1 }, null, { recipeId: 'b', servings: 2 }], checked: [1, 'k'] }))
    expect(loadRecipeShopping('c1')).toEqual({ picks: [{ recipeId: 'b', servings: 2 }], checked: ['k'] })
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } })
    expect(loadRecipeShopping('c1')).toEqual(EMPTY_RECIPE_SHOPPING)
    expect(() => saveRecipeShopping('c1', EMPTY_RECIPE_SHOPPING)).not.toThrow()
  })
})
