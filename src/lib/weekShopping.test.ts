import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { DietMeal } from '../types'
import { DEFAULT_WEEK_SHOPPING, loadWeekShopping, saveWeekShopping, shoppingDays, weekShoppingList } from './weekShopping'

const item = (foodName: string, quantity: string, unit = 'g') => ({ id: foodName, foodName, quantity, unit, kcal: null, proteinG: null, carbsG: null, fatG: null, fiberG: 1 })
const meal = (id: string, items: ReturnType<typeof item>[], extra: Partial<DietMeal> = {}): DietMeal => ({ id, name: id, time: '', kcalTarget: null, items, ...extra })
const base = { startDay: 0, dayType: 'on' as const, optionChoices: {} }
const qty = (list: ReturnType<typeof weekShoppingList>, key: string) => list.find(i => i.key === key)?.totalQty

describe('weekShoppingList', () => {
  it('una comida de todos los días cuenta tantas veces como días', () => {
    const meals = [meal('desayuno', [item('Avena', '50')])]
    expect(qty(weekShoppingList(meals, { ...base, days: 7, people: 1 }), 'avena|g')).toBe(350)
    expect(qty(weekShoppingList(meals, { ...base, days: 3, people: 1 }), 'avena|g')).toBe(150)
  })
  it('con cuadrante semanal solo entran los días que tocan', () => {
    const meals = [meal('lunes', [item('Pollo', '150')], { dayOfWeek: 0 }), meal('martes', [item('Pollo', '100')], { dayOfWeek: 1 }), meal('fijo', [item('Pan', '60')])]
    const list = weekShoppingList(meals, { ...base, startDay: 1, days: 2, people: 1 })
    // martes y miércoles: el pollo del lunes no entra
    expect(qty(list, 'pollo|g')).toBe(100)
    expect(qty(list, 'pan|g')).toBe(120)
  })
  it('multiplica por personas y deja como están las cantidades que no son número', () => {
    const list = weekShoppingList([meal('c', [item('Arroz', '80'), item('Sal', 'al gusto', '')])], { ...base, days: 1, people: 3 })
    expect(qty(list, 'arroz|g')).toBe(240)
    expect(list.find(i => i.foodName === 'Sal')).toMatchObject({ totalQty: null })
  })
  it('de las opciones intercambiables solo cuenta la elegida', () => {
    const meals = [meal('a', [item('Huevo', '2', 'ud')], { optionGroup: 'g' }), meal('b', [item('Atún', '100')], { optionGroup: 'g' })]
    const list = weekShoppingList(meals, { ...base, optionChoices: { g: 'b' }, days: 2, people: 1 })
    expect(qty(list, 'atún|g')).toBe(200)
    expect(qty(list, 'huevo|ud')).toBeUndefined()
  })
  it('respeta el tipo de día', () => {
    const meals = [meal('on', [item('Arroz', '100')], { dayType: 'on' }), meal('off', [item('Arroz', '50')], { dayType: 'off' })]
    expect(qty(weekShoppingList(meals, { ...base, dayType: 'off', days: 2, people: 1 }), 'arroz|g')).toBe(100)
  })
})

describe('shoppingDays', () => {
  it('empieza hoy y da la vuelta a la semana', () => expect(shoppingDays(5, 4)).toEqual([5, 6, 0, 1]))
  it('nunca más de 7 ni menos de 1', () => {
    expect(shoppingDays(0, 30)).toHaveLength(7)
    expect(shoppingDays(0, 0)).toEqual([0])
  })
})

describe('guardar días y personas', () => {
  const store = new Map<string, string>()
  beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }) })
  afterEach(() => vi.unstubAllGlobals())
  it('sin nada guardado, una semana para una persona', () => expect(loadWeekShopping('c1')).toEqual(DEFAULT_WEEK_SHOPPING))
  it('guarda y recorta valores raros', () => {
    saveWeekShopping('c1', { days: 3, people: 2 })
    expect(loadWeekShopping('c1')).toEqual({ days: 3, people: 2 })
    localStorage.setItem('week-shopping:c1', JSON.stringify({ days: 99, people: -4 }))
    expect(loadWeekShopping('c1')).toEqual({ days: 7, people: 1 })
    localStorage.setItem('week-shopping:c1', '{roto')
    expect(loadWeekShopping('c1')).toEqual(DEFAULT_WEEK_SHOPPING)
  })
})
