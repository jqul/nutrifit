import { describe, it, expect } from 'vitest'
import { filterTemplates, rankTemplates, readTemplateMeta, templateFitReasons } from './templateMeta'
import { normalizeWeekPrefs } from './weekPrefs'

const tpl = (name: string, kcalTarget: number, meta?: unknown) => ({ name, plan: { kcalTarget, meals: [], meta } })
const definicion = tpl('Definición 1800', 1800, { goal: 'perder_peso', dietTypes: ['alta en proteína'], styles: ['para táper'] })
const volumen = tpl('Volumen 2800', 2800, { goal: 'ganar_masa', dietTypes: ['alta en proteína'], styles: ['cocina en lote', 'raro'] })
const vieja = tpl('Antigua', 2000)

describe('readTemplateMeta', () => {
  it('lee la clasificación y descarta lo que no conoce', () => {
    expect(readTemplateMeta(volumen.plan)).toEqual({ goal: 'ganar_masa', dietTypes: ['alta en proteína'], styles: ['cocina en lote'] })
  })
  it('una plantilla antigua o rota queda sin clasificar', () => {
    expect(readTemplateMeta(vieja.plan)).toEqual({ goal: null, dietTypes: [], styles: [] })
    expect(readTemplateMeta(null)).toEqual({ goal: null, dietTypes: [], styles: [] })
    expect(readTemplateMeta({ meta: { goal: 'volar', dietTypes: 'x' } })).toEqual({ goal: null, dietTypes: [], styles: [] })
  })
})

describe('filterTemplates', () => {
  const todas = [definicion, volumen, vieja]
  it('filtra por objetivo, dieta, estilo y nombre', () => {
    expect(filterTemplates(todas, { goal: 'ganar_masa' })).toEqual([volumen])
    expect(filterTemplates(todas, { dietType: 'alta en proteína' })).toEqual([definicion, volumen])
    expect(filterTemplates(todas, { style: 'para táper' })).toEqual([definicion])
    expect(filterTemplates(todas, { query: 'definicion' })).toEqual([definicion])
    expect(filterTemplates(todas, {})).toEqual(todas)
  })
})

describe('encaje con el cliente', () => {
  const javier = { goal: 'ganar_masa', kcal: 2700, weekPrefs: normalizeWeekPrefs({ cookMode: 'lote' }) }
  it('explica por qué encaja', () => {
    expect(templateFitReasons(volumen.plan, javier)).toEqual(['Su objetivo', 'Kcal parecidas', 'Cocina en lote'])
    expect(templateFitReasons(definicion.plan, javier)).toEqual([])
  })
  it('ordena primero la que más encaja y luego por kcal cercanas', () => {
    expect(rankTemplates([definicion, vieja, volumen], javier).map(t => t.name)).toEqual(['Volumen 2800', 'Antigua', 'Definición 1800'])
    expect(rankTemplates([volumen, definicion], {}).map(t => t.name)).toEqual(['Definición 1800', 'Volumen 2800'])
  })
})
