import { describe, it, expect } from 'vitest'
import { filterByCategories, isCategoryTag, maxCookMinutes, recipeAppliances, usedCategories, weekFitIssues } from './recipeCategories'
import { EMPTY_WEEK_PREFS, normalizeWeekPrefs } from './weekPrefs'

const r = (tags: string[], extra: Record<string, unknown> = {}) => ({ tags, ...extra })
const alitas = r(['Freidora de aire', 'rápida'], { prep_minutes: 25, diet_types: ['alta en proteína'], meal_type: 'cena' })
const lasaña = r(['horno', 'batch cooking', 'táper'], { prep_minutes: 60, meal_type: 'comida' })
const tostada = r(['sin cocinar', 'sin horno'], { prep_minutes: 5, meal_type: 'desayuno' })

describe('recipeAppliances', () => {
  it('lee los aparatos de las etiquetas, con o sin mayúsculas, y «sin horno» no cuenta', () => {
    expect(recipeAppliances(alitas)).toEqual(['freidora'])
    expect(recipeAppliances(r(['Airfryer', 'Microondas']))).toEqual(['freidora', 'microondas'])
    expect(recipeAppliances(tostada)).toEqual([])
  })
})

describe('filterByCategories', () => {
  const todas = [alitas, lasaña, tostada]
  it('sin categorías, todas', () => expect(filterByCategories(todas, [])).toEqual(todas))
  it('cumplen todas las elegidas', () => {
    expect(filterByCategories(todas, ['taper'])).toEqual([lasaña])
    expect(filterByCategories(todas, ['30min'])).toEqual([alitas, tostada])
    expect(filterByCategories(todas, ['30min', 'proteina'])).toEqual([alitas])
    expect(filterByCategories(todas, ['15min', 'desayuno'])).toEqual([tostada])
    expect(filterByCategories(todas, ['horno', '15min'])).toEqual([])
  })
  it('solo enseña categorías con recetas', () => {
    expect(usedCategories([tostada]).map(c => c.id)).toEqual(['sin-cocinar', '15min', '30min', 'desayuno'])
  })
  it('sabe qué etiquetas ya son categoría', () => {
    expect(isCategoryTag('Táper')).toBe(true)
    expect(isCategoryTag('freidora de aire')).toBe(true)
    expect(isCategoryTag('rápida')).toBe(false)
  })
})

describe('encaja con su semana', () => {
  const sinFreidora = normalizeWeekPrefs({ appliances: ['horno'], days: ['rapido', 'normal', null, null, null, null, null] })
  it('sin preferencias no avisa de nada', () => {
    expect(weekFitIssues(lasaña, null)).toEqual([])
    expect(weekFitIssues(lasaña, EMPTY_WEEK_PREFS)).toEqual([])
  })
  it('avisa del aparato que no tiene y del tiempo', () => {
    expect(weekFitIssues(alitas, sinFreidora)).toEqual(['Necesita freidora de aire'])
    expect(weekFitIssues(lasaña, sinFreidora)).toEqual(['60 min: no tiene días con tanto tiempo'])
    expect(weekFitIssues(tostada, sinFreidora)).toEqual([])
  })
  it('cocinar en lote o un día con tiempo quitan el tope', () => {
    expect(maxCookMinutes(sinFreidora)).toBe(30)
    expect(maxCookMinutes({ ...sinFreidora, cookMode: 'lote' })).toBe(Infinity)
    expect(maxCookMinutes(normalizeWeekPrefs({ days: ['rapido', 'tiempo'] }))).toBe(Infinity)
    expect(maxCookMinutes(normalizeWeekPrefs({ days: ['taper', 'fuera'] }))).toBe(Infinity)
  })
  it('si dice algo pero ningún aparato, solo tiene fuegos', () => {
    expect(weekFitIssues(alitas, normalizeWeekPrefs({ cookMode: 'diario' }))).toEqual(['Necesita freidora de aire'])
  })
})
