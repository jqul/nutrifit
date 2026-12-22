import { describe, it, expect } from 'vitest'
import { EMPTY_WEEK_PREFS, isEmptyWeekPrefs, normalizeWeekPrefs, summarizeWeekPrefs, toggleIn, weekPrefsAgeDays, weekPrefsPayload } from './weekPrefs'

describe('normalizeWeekPrefs', () => {
  it('lo que no es un objeto queda vacío', () => {
    for (const raw of [null, undefined, 'x', 3, [], {}]) expect(normalizeWeekPrefs(raw)).toEqual(EMPTY_WEEK_PREFS)
  })
  it('se queda solo con valores conocidos', () => {
    const p = normalizeWeekPrefs({ appliances: ['freidora', 'tostadora', 'horno', 'horno'], days: ['rapido', 'x', null, 'fuera'], cookMode: 'raro', notes: '  ' })
    expect(p.appliances).toEqual(['horno', 'freidora'])
    expect(p.days).toEqual(['rapido', null, null, 'fuera', null, null, null])
    expect(p.cookMode).toBeNull()
    expect(p.notes).toBe('')
  })
  it('los días de cocinar solo cuentan en lote, sin repetir, en orden y como mucho dos', () => {
    expect(normalizeWeekPrefs({ cookMode: 'lote', cookDays: [6, 2, 2, 9, 1.5, 0] }).cookDays).toEqual([0, 2])
    expect(normalizeWeekPrefs({ cookMode: 'diario', cookDays: [6] }).cookDays).toEqual([])
  })
  it('recorta las notas y valida la fecha', () => {
    expect(normalizeWeekPrefs({ notes: 'a'.repeat(400) }).notes).toHaveLength(300)
    expect(normalizeWeekPrefs({ updatedAt: 'ayer' }).updatedAt).toBeNull()
    expect(normalizeWeekPrefs({ updatedAt: '2026-12-20T10:00:00Z' }).updatedAt).toBe('2026-12-20T10:00:00Z')
  })
})

describe('weekPrefsPayload', () => {
  it('no manda la fecha', () => expect(weekPrefsPayload({ ...EMPTY_WEEK_PREFS, updatedAt: '2026-12-20T10:00:00Z' })).not.toHaveProperty('updatedAt'))
})

describe('summarizeWeekPrefs', () => {
  it('vacío no dice nada', () => {
    expect(isEmptyWeekPrefs(EMPTY_WEEK_PREFS)).toBe(true)
    expect(summarizeWeekPrefs(EMPTY_WEEK_PREFS)).toEqual([])
  })
  it('agrupa los días iguales y nombra lo que tiene', () => {
    const p = normalizeWeekPrefs({ cookMode: 'lote', cookDays: [6], appliances: ['freidora'], days: ['taper', 'taper', 'rapido', null, null, 'fuera', 'tiempo'], notes: 'El jueves ceno fuera' })
    expect(summarizeWeekPrefs(p)).toEqual([
      'Cocina en lote y congela (dom).',
      'Mié: poco tiempo (15 min) · Dom: con tiempo · Lun, Mar: come fuera con táper · Sáb: no cocina',
      'Tiene: freidora de aire.',
      '«El jueves ceno fuera»',
    ])
  })
  it('si dice algo pero ningún aparato, avisa de que solo tiene fuegos', () => {
    expect(summarizeWeekPrefs(normalizeWeekPrefs({ cookMode: 'diario' }))).toEqual(['Cocina cada día.', 'No ha marcado aparatos: solo fuegos.'])
  })
})

describe('utilidades', () => {
  it('toggleIn pone y quita', () => {
    expect(toggleIn([1, 2], 2)).toEqual([1])
    expect(toggleIn([1], 2)).toEqual([1, 2])
  })
  it('días desde que se guardó', () => {
    expect(weekPrefsAgeDays(EMPTY_WEEK_PREFS)).toBeNull()
    expect(weekPrefsAgeDays({ ...EMPTY_WEEK_PREFS, updatedAt: '2026-12-15T09:00:00Z' }, new Date('2026-12-22T10:00:00Z'))).toBe(7)
  })
})
