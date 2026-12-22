import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { P, UC, UD, UN, FICHA_C, FICHA_D, FICHA_U, ESQUEMA, entorno } from './permisosHarness'

// Migración 0080: el cliente lee y guarda SUS preferencias de la semana y nada más. Contra la réplica del esquema en PGlite,
// con 0074 (protecciones actuales) aplicada antes. Qué NO demuestra: Supabase real (se comprueba aparte en producción).
const sql = import.meta.glob('../../supabase/migrations/00{74,80}_*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const migracion = (n: string) => { const k = Object.keys(sql).find(x => x.includes('/' + n + '_')); if (!k) throw new Error('falta la migración ' + n); return sql[k] }

let db: PGlite
beforeAll(async () => { db = new PGlite(); await db.exec(ESQUEMA); await db.exec(migracion('0074')); await db.exec(migracion('0080')) }, 90_000)
afterAll(async () => { await db.close() })
const E = entorno(() => db)

const guardar = (uid: string | null, ficha: string, prefs: string, rol = 'authenticated') =>
  E.como(rol, uid, () => E.intentar(`select public.set_my_week_prefs('${ficha}', $1::jsonb) as v`, [prefs]))
const leer = (uid: string | null, ficha: string, rol = 'authenticated') =>
  E.como(rol, uid, () => E.intentar(`select public.get_my_week_prefs('${ficha}') as v`))
const guardado = async (ficha: string) => (await E.filas(`select week_prefs from public.clientes where id = '${ficha}'`))[0].week_prefs as Record<string, unknown>

describe('preferencias de la semana (0080)', () => {
  it('las fichas existentes empiezan vacías', E.aislada(async () => {
    expect(await guardado(FICHA_C)).toEqual({})
  }))
  it('la clienta guarda y lee las suyas; la fecha la pone el servidor', E.aislada(async () => {
    const r = await guardar(UC, FICHA_C, '{"cookMode":"lote","cookDays":[6],"updatedAt":"1999-01-01"}')
    expect(r.ok).toBe(true)
    const v = await guardado(FICHA_C)
    expect(v).toMatchObject({ cookMode: 'lote', cookDays: [6] })
    expect(String(v.updatedAt)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
    expect(v.updatedAt).not.toBe('1999-01-01')
    expect(await leer(UC, FICHA_C)).toEqual({ ok: true, rows: [{ v }] })
  }))
  it('nadie más puede leerlas ni cambiarlas: otra clienta, un usuario sin vínculo, una ficha sin dueño', E.aislada(async () => {
    await guardar(UC, FICHA_C, '{"notes":"mía"}')
    for (const uid of [UD, UN]) {
      expect((await guardar(uid, FICHA_C, '{"notes":"ajena"}')).ok, uid).toBe(false)
      expect((await leer(uid, FICHA_C)).ok, uid).toBe(false)
    }
    expect((await guardar(UN, FICHA_U, '{}')).ok).toBe(false)
    expect(await guardado(FICHA_C)).toMatchObject({ notes: 'mía' })
    expect(await guardado(FICHA_D)).toEqual({})
  }))
  it('sin sesión o como anon no puede', E.aislada(async () => {
    expect((await guardar(null, FICHA_C, '{}')).ok).toBe(false)
    expect((await guardar(null, FICHA_C, '{}', 'anon')).ok).toBe(false)
    expect((await leer(null, FICHA_C, 'anon')).ok).toBe(false)
  }))
  it('rechaza lo que no es un objeto o es demasiado largo', E.aislada(async () => {
    expect((await guardar(UC, FICHA_C, '[1,2]')).ok).toBe(false)
    expect((await guardar(UC, FICHA_C, JSON.stringify({ notes: 'x'.repeat(5000) }))).ok).toBe(false)
    expect(await guardado(FICHA_C)).toEqual({})
  }))
  it('solo toca su columna: el resto de la ficha sigue igual', E.aislada(async () => {
    const antes = (await E.filas(`select name, nutricionista_id, token from public.clientes where id = '${FICHA_C}'`))[0]
    await guardar(UC, FICHA_C, '{"name":"otro","nutricionista_id":"x"}')
    expect((await E.filas(`select name, nutricionista_id, token from public.clientes where id = '${FICHA_C}'`))[0]).toEqual(antes)
  }))
  it('el profesional la ve en la ficha de su clienta', E.aislada(async () => {
    await guardar(UC, FICHA_C, '{"cookMode":"diario"}')
    const r = await E.como('authenticated', P, () => E.intentar(`select week_prefs from public.clientes where id = '${FICHA_C}'`))
    expect(r.ok && r.rows[0]?.week_prefs).toMatchObject({ cookMode: 'diario' })
  }))
})
