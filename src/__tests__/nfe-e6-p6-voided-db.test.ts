/// <reference types="jest" />
/**
 * A view das faixas que o fisco ACEITOU (`vw_invoice_number_voided`, migration 003 — NFE.E6.P6, D-NE304, NFE-API#6) no MOTOR REAL, num banco
 * DESCARTÁVEL (NFE-API#7; D-F53: só `fiscal_api_adv%`; molde `nfe-attempt-db.test.ts`): criado pelo runner de migrations (núcleo inteiro + família
 * 001 a 003) e APAGADO no afterAll. Nunca escreve no `fiscal_api` nem nos `setes_*`. **Só roda com NFE_ADV_E6P6_DB=1**; as credenciais vêm do `.env`
 * apontado por DOTENV_CONFIG_PATH (carregado SÓ nesse caso — sem a variável, nada do `.env` entra no processo da suíte). Quem roda é o Valdo
 * (cria e apaga um banco). O que prova: a 003 aplica e re-executa; os casos INU-013 a INU-021 do parecer fiscal saem como a ficha diz; a sonda do
 * boot (`assertNumberVoidedViewReadable`, NFE-API#8) passa; a leitura em três colações da sessão não dá 1267.
 *   $env:NFE_ADV_E6P6_DB='1'; $env:DOTENV_CONFIG_PATH='D:\projetos\nfe-api\.env'; npx jest nfe-e6-p6-voided-db
 */
import path from 'path'
import { createFiscalPool, dbConfigFromEnv, runMigrations, type FiscalDbConfig } from 'fiscal-api'
import { MIGRATION_SETS } from '../migrations'
import { NUMBER_VOID_TABLE, voidId } from '../nfe/number-void'
import { NUMBER_VOIDED_VIEW, assertNumberVoidedViewReadable } from '../nfe/number-voided'

/** O `mysql2` que o pool do núcleo usa (a mesma instância de módulo — D-F228). */
const CORE_MYSQL2 = require.resolve('mysql2/promise', { paths: [path.dirname(require.resolve('fiscal-api/package.json'))] })

const LIVE = process.env.NFE_ADV_E6P6_DB === '1'
if (LIVE) require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH })
const d = LIVE ? describe : describe.skip

const DB = `fiscal_api_adv_e6p6_${process.pid}`
const INST = 999_007
const cfg = (): FiscalDbConfig => ({ ...dbConfigFromEnv(), database: DB, connectionLimit: 4 })

type Case = { id: number; model: '55' | '65'; serie: number; from: number; env: 'H' | 'P'; code: string | null; protocol: string | null; dh: string | null; deleted: 'N' | 'S' }
const REJECTED = ['256', '241', '201', '224', '252', '266', '453', '454']
// uma faixa própria por caso (as UNIQUE da 001 — faixa retirada e prova), menos o INU-018, que usa a mesma faixa duas vezes de propósito
const CASES: Record<string, Case[]> = {
  'INU-013': [{ id: 1, model: '55', serie: 1, from: 4, env: 'H', code: '102', protocol: '141260000753839', dh: '2026-11-30 20:49:40', deleted: 'N' }],
  'INU-014': [{ id: 2, model: '55', serie: 1, from: 20, env: 'H', code: '563', protocol: '141260000700001', dh: '2026-12-01 10:00:00', deleted: 'N' }],
  'INU-015': [{ id: 3, model: '55', serie: 1, from: 30, env: 'H', code: '563', protocol: null, dh: '2026-12-01 10:00:00', deleted: 'N' }],
  'INU-016': [{ id: 4, model: '55', serie: 1, from: 40, env: 'H', code: null, protocol: null, dh: null, deleted: 'N' }],
  'INU-017': REJECTED.map((code, i) => ({ id: 10 + i, model: '55' as const, serie: 1, from: 100 + i, env: 'H' as const, code, protocol: null, dh: '2026-12-01 11:00:00', deleted: 'N' as const })),
  'INU-018': [
    { id: 30, model: '55', serie: 1, from: 200, env: 'H', code: '256', protocol: null, dh: '2026-12-02 09:00:00', deleted: 'N' },
    { id: 31, model: '55', serie: 1, from: 200, env: 'H', code: '102', protocol: '141260000700200', dh: '2026-12-02 09:05:00', deleted: 'N' },
  ],
  'INU-019': [{ id: 40, model: '55', serie: 1, from: 300, env: 'H', code: '102', protocol: '141260000700300', dh: '2026-12-02 10:00:00', deleted: 'N' }],
  'INU-020': [
    { id: 50, model: '55', serie: 2, from: 400, env: 'H', code: '102', protocol: '141260000700400', dh: '2026-12-02 11:00:00', deleted: 'N' },
    { id: 51, model: '65', serie: 1, from: 400, env: 'H', code: '102', protocol: '141260000700401', dh: '2026-12-02 11:01:00', deleted: 'N' },
  ],
  'INU-021': [{ id: 60, model: '55', serie: 1, from: 500, env: 'H', code: '102', protocol: '141260000700500', dh: '2026-12-02 12:00:00', deleted: 'S' }],
}

type Out = { id: number; model: string; serie: number; number_from: number; number_to: number; environment: string; dh: string | null; protocol: string | null }

d('a view das faixas aceitas pelo fisco no banco descartável (NFE.E6.P6)', () => {
  let pool: ReturnType<typeof createFiscalPool>
  const out = new Map<number, Out>()
  const outOf = (key: string) => CASES[key].map(c => out.get(c.id) ?? null)

  beforeAll(async () => {
    const c = cfg()
    expect(c.database).toMatch(/^fiscal_api_adv_e6p6_\d+$/)
    const applied = await runMigrations(c, MIGRATION_SETS)
    expect(applied).toContain('nfe-api/003_nfe_number_voided')
    expect((await runMigrations(c, MIGRATION_SETS)).length).toBe(0)           // idempotente
    pool = createFiscalPool(c)
    for (const k of Object.values(CASES).flat()) {
      await pool.query(
        `INSERT INTO ${NUMBER_VOID_TABLE} (tb_institution_id, id, void_id, environment, authorizer, reason, authority_code, message, protocol, dh_recbto, deleted, created_at)
         VALUES (?, ?, ?, ?, 'PR', 'Prova da view das faixas aceitas', ?, ?, ?, ?, ?, NOW())`,
        [INST, k.id, voidId({ model: k.model, serie: k.serie, from: k.from, to: k.from }), k.env, k.code, k.code === null ? null : 'resposta', k.protocol, k.dh, k.deleted])
    }
    const [rows] = await pool.query(
      `SELECT id, model, serie, number_from, number_to, environment, DATE_FORMAT(dh_recbto, '%Y-%m-%d %H:%i:%s') AS dh, protocol
         FROM ${NUMBER_VOIDED_VIEW} WHERE tb_institution_id = ? ORDER BY id`, [INST]) as unknown as [Out[]]
    for (const r of rows) out.set(Number(r.id), { ...r, id: Number(r.id), serie: Number(r.serie), number_from: Number(r.number_from), number_to: Number(r.number_to) })
  }, 120_000)

  afterAll(async () => {
    try { await pool?.end() } catch { /* */ }
    const mysql = require(CORE_MYSQL2)
    const c = cfg()
    const conn = await mysql.createConnection({ host: c.host, port: c.port, user: c.user, password: c.password })
    try { await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``) } finally { await conn.end() }
  }, 60_000)

  it('a 003 re-executa sem erro (CREATE OR REPLACE) e a sonda do boot passa', async () => {
    await expect(pool.query(`CREATE OR REPLACE VIEW \`${NUMBER_VOIDED_VIEW}\` AS SELECT v.\`tb_institution_id\`, v.\`id\`, v.\`model\`, v.\`serie\`, v.\`number_from\`, v.\`number_to\`, v.\`environment\`, IF(v.\`authority_code\` COLLATE utf8mb4_bin = '102', v.\`dh_recbto\`, NULL) AS \`dh_recbto\`, v.\`protocol\` FROM \`tb_invoice_number_void\` v WHERE v.\`deleted\` = 'N' AND v.\`withdrawn\` = 'S' AND v.\`authority_code\` IS NOT NULL`)).resolves.toBeDefined()
    await expect(assertNumberVoidedViewReadable(pool, DB)).resolves.toBeUndefined()
  })
  it('INU-013: 102 — aparece com o protocolo e a data', () => {
    expect(outOf('INU-013')).toEqual([{ id: 1, model: '55', serie: 1, number_from: 4, number_to: 4, environment: 'H', dh: '2026-11-30 20:49:40', protocol: '141260000753839' }])
  })
  it('INU-014: 563 com protocolo e data — aparece com o protocolo e a data NULA (NFE-API#6)', () => {
    expect(outOf('INU-014').map(o => [o?.protocol, o?.dh])).toEqual([['141260000700001', null]])
  })
  it('INU-015: 563 sem protocolo — aparece com protocolo e data nulos', () => {
    expect(outOf('INU-015').map(o => [o?.id, o?.protocol, o?.dh])).toEqual([[3, null, null]])
  })
  it('INU-016: pendente — não aparece', () => {
    expect(outOf('INU-016')).toEqual([null])
  })
  it('INU-017: rejeitadas — não aparecem', () => {
    expect(outOf('INU-017')).toEqual(REJECTED.map(() => null))
  })
  it('INU-018: a mesma faixa rejeitada e depois aceita — só a linha do 102', () => {
    expect(outOf('INU-018').map(o => o?.id ?? null)).toEqual([null, 31])
  })
  it('INU-019: aceita em H — aparece como H; nenhuma linha P', () => {
    expect(outOf('INU-019').map(o => o?.environment)).toEqual(['H'])
    expect([...out.values()].filter(o => o.environment === 'P')).toEqual([])
  })
  it('INU-020: modelos 55 e 65, séries 1 e 2 — modelo, série e faixa gerados do Id', () => {
    expect(outOf('INU-020').map(o => `${o?.model}/${o?.serie}/${o?.number_from}-${o?.number_to}`)).toEqual(['55/2/400-400', '65/1/400-400'])
  })
  it('INU-021: apagada — não aparece', () => {
    expect(outOf('INU-021')).toEqual([null])
  })
  it('só as linhas esperadas aparecem (nenhuma a mais)', () => {
    expect([...out.keys()]).toEqual([1, 2, 3, 31, 40, 50, 51])
  })

  it('a leitura em três colações da sessão devolve as mesmas linhas, sem erro 1267', async () => {
    const mysql = require(CORE_MYSQL2)
    const c = cfg()
    const conn = await mysql.createConnection({ host: c.host, port: c.port, user: c.user, password: c.password, database: DB })
    try {
      for (const coll of ['utf8mb4_unicode_ci', 'utf8mb4_general_ci', 'utf8mb4_bin']) {
        await conn.query(`SET NAMES utf8mb4 COLLATE ${coll}`)
        const [rows] = await conn.query(`SELECT id FROM ${NUMBER_VOIDED_VIEW} WHERE tb_institution_id = ? AND model = '55' AND environment = 'H' ORDER BY id`, [INST])
        expect([coll, (rows as Array<{ id: number }>).map(r => Number(r.id))]).toEqual([coll, [1, 2, 3, 31, 40, 50]])
      }
    } finally { await conn.end() }
  })
})
