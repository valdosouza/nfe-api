/// <reference types="jest" />
// nfe-api NFE.E6.P6 (PM-19 — D-NE301, D-NE304, D-NE305, NFE-API#6; ficha `projetos/nfe-api/SUBJECT/NFE_SEFAZ/ficha-nfe-e6-p6-faixas-inutilizadas-aceitas.md`
// no Vault): a leitura publicada das faixas INUTILIZADAS que o fisco ACEITOU (`vw_invoice_number_voided`, migration 003). CERCA DO TEXTO, sem motor SQL
// (a suíte não tem; o motor é `nfe-e6-p6-voided-db.test.ts`, só com NFE_ADV_E6P6_DB=1 — NFE-API#7):
//  - o texto exato da view na 003 (o contrato da ficha §3);
//  - a 001 intacta: a `vw_invoice_number_void` e a regra da coluna gerada `withdrawn` (a view nova DEPENDE dela);
//  - os casos INU-013 a INU-021 do parecer fiscal, avaliados pela regra e pelo filtro LIDOS do texto da 001 e da 003 — prova que o texto
//    publicado diz a regra da tabela, não que o motor a executa.
import fs from 'fs'
import path from 'path'
import { splitStatements } from 'fiscal-api'

const SQL_DIR = path.resolve(__dirname, '..', 'migrations', 'sql')
const read = (f: string) => fs.readFileSync(path.join(SQL_DIR, f), 'utf8')
const norm = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim()
const RAW_003 = read('003_nfe_number_voided.sql')
const SQL_001 = norm(read('001_nfe_baseline.sql'))
const SQL_003 = norm(RAW_003)

const VOIDED_VIEW_TEXT = 'CREATE OR REPLACE VIEW `vw_invoice_number_voided` AS SELECT v.`tb_institution_id`, v.`id`, v.`model`, v.`serie`, '
  + 'v.`number_from`, v.`number_to`, v.`environment`, IF(v.`authority_code` COLLATE utf8mb4_bin = \'102\', v.`dh_recbto`, NULL) AS `dh_recbto`, '
  + 'v.`protocol` FROM `tb_invoice_number_void` v WHERE v.`deleted` = \'N\' AND v.`withdrawn` = \'S\' AND v.`authority_code` IS NOT NULL;'
/** O nome publicado de cada item da lista do SELECT (vírgulas fora de parênteses): o apelido (`AS \`x\``) ou a coluna (`v.\`x\``). */
function publishedColumns(viewSql: string): string[] {
  const list = viewSql.replace(/^.*? AS SELECT /, '').split(' FROM ')[0]
  const items: string[] = []
  let depth = 0, cur = ''
  for (const ch of list) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { items.push(cur.trim()); cur = '' } else cur += ch
  }
  items.push(cur.trim())
  return items.map(it => (/ AS `(\w+)`$/.exec(it) ?? /^v\.`(\w+)`$/.exec(it))?.[1] ?? `?${it}`)
}
const WITHDRAWN_RULE ="GENERATED ALWAYS AS (IF(`authority_code` IS NULL OR `authority_code` COLLATE utf8mb4_bin IN ('102', '563'), 'S', NULL)) STORED"

describe('NFE.E6.P6 — a 003 publica só as faixas que o fisco aceitou (D-NE304)', () => {
  it('a 003 é UM comando: a view, re-executável (CREATE OR REPLACE), com o texto exato do contrato (ficha §3)', () => {
    const st = splitStatements(RAW_003)
    expect(st).toHaveLength(1)
    expect(norm(st[0]) + ';').toBe(VOIDED_VIEW_TEXT)
    expect(SQL_003).toBe(VOIDED_VIEW_TEXT)
  })

  it('as colunas são as da view atual com `dh_recbto` no lugar de `created_at`, e o protocolo no fim (D-NE305) — nada interno', () => {
    const cols = publishedColumns(SQL_003)
    expect(cols).toEqual(['tb_institution_id', 'id', 'model', 'serie', 'number_from', 'number_to', 'environment', 'dh_recbto', 'protocol'])
    for (const internal of ['reason', 'message', 'created_at', 'void_id', 'authorizer', 'tb_user_id', 'withdrawn_void_id', 'updated_at']) {
      expect([internal, SQL_003.includes(`\`${internal}\``)]).toEqual([internal, false])
    }
    // o código cru da resposta só aparece no filtro e no IF da data — nunca como coluna publicada (NFE-API#6)
    expect(SQL_003).not.toMatch(/v\.`authority_code`\s*(,|FROM)/)
    expect(SQL_003).not.toMatch(/AS `authority_code`/)
  })

  it('fundível (001, seção 4): sem subconsulta na lista, sem GROUP BY/DISTINCT/LIMIT/UNION, uma tabela só', () => {
    expect(SQL_003).not.toMatch(/\(\s*SELECT|\bGROUP BY\b|\bDISTINCT\b|\bLIMIT\b|\bUNION\b|\bJOIN\b/i)
    expect([...SQL_003.matchAll(/\bFROM\s+`(\w+)`/g)].map(m => m[1])).toEqual(['tb_invoice_number_void'])
  })

  it('a 001 fica como está: a `vw_invoice_number_void` (pendentes e aceitas) e a regra ÚNICA da coluna gerada `withdrawn`', () => {
    expect(SQL_001).toContain("CREATE OR REPLACE VIEW `vw_invoice_number_void` AS SELECT v.`tb_institution_id`, v.`id`, v.`model`, v.`serie`, v.`number_from`, v.`number_to`, v.`environment`, v.`created_at` FROM `tb_invoice_number_void` v WHERE v.`deleted` = 'N' AND v.`withdrawn` = 'S';")
    expect(SQL_001).toContain(WITHDRAWN_RULE)
    // nenhuma outra migration redefine a view atual nem cria outra view sobre a mesma tabela além destas duas
    const all = fs.readdirSync(SQL_DIR).filter(f => f.endsWith('.sql')).map(read).map(norm).join(' ')
    expect(all.match(/CREATE OR REPLACE VIEW `vw_invoice_number_void` AS/g)).toHaveLength(1)
    expect(all.match(/CREATE OR REPLACE VIEW `vw_invoice_number_voided` AS/g)).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------
// Os casos do parecer fiscal (INU-013 a INU-021), avaliados pela regra LIDA do texto (os literais da 001 e da 003) — se alguém trocar o
// '102' do IF, o IN da coluna gerada ou o IS NOT NULL do filtro, a tabela abaixo muda de resultado e o teste acusa.
type Row = { code: string | null; protocol: string | null; dh: string | null; deleted: 'N' | 'S'; env: 'H' | 'P'; model: '55' | '65'; serie: number; from: number }
type Out = { env: string; model: string; serie: number; from: number; dh: string | null; protocol: string | null }

const ACCEPTED = (() => {
  const m = /IF\(`authority_code` IS NULL OR `authority_code` COLLATE utf8mb4_bin IN \(([^)]*)\), 'S', NULL\)/.exec(SQL_001)
  return new Set(m![1].split(',').map(s => s.trim().replace(/'/g, '')))
})()
const DATED = /IF\(v\.`authority_code` COLLATE utf8mb4_bin = '(\d+)', v\.`dh_recbto`, NULL\)/.exec(SQL_003)![1]
const WHERE = SQL_003.split(' WHERE ')[1]

function view(rows: Row[]): Out[] {
  expect(WHERE).toBe("v.`deleted` = 'N' AND v.`withdrawn` = 'S' AND v.`authority_code` IS NOT NULL;")
  return rows
    .map(r => ({ ...r, withdrawn: r.code === null || ACCEPTED.has(r.code) ? 'S' : null }))
    .filter(r => r.deleted === 'N' && r.withdrawn === 'S' && r.code !== null)
    .map(r => ({ env: r.env, model: r.model, serie: r.serie, from: r.from, dh: r.code === DATED ? r.dh : null, protocol: r.protocol }))
}
const row = (p: Partial<Row>): Row => ({ code: '102', protocol: '141260000753839', dh: '2026-11-30 20:49:40', deleted: 'N', env: 'H', model: '55', serie: 1, from: 4, ...p })

describe('NFE.E6.P6 — os casos INU-013 a INU-021 (parecer do fiscal-tributacao de 2026-12-05) pela regra do texto', () => {
  it('a regra lida do texto: só 102 e 563 retiram; a data só sai no 102', () => {
    expect([...ACCEPTED].sort()).toEqual(['102', '563'])
    expect(DATED).toBe('102')
  })
  it('INU-013: 102 com protocolo e data — aparece com os dois', () => {
    expect(view([row({})])).toEqual([{ env: 'H', model: '55', serie: 1, from: 4, dh: '2026-11-30 20:49:40', protocol: '141260000753839' }])
  })
  it('INU-014: 563 com protocolo e data — aparece com o protocolo do pedido original e a data NULA (a do reenvio — NFE-API#6)', () => {
    expect(view([row({ code: '563', protocol: '141260000700001', dh: '2026-12-01 10:00:00' })])).toEqual([{ env: 'H', model: '55', serie: 1, from: 4, dh: null, protocol: '141260000700001' }])
  })
  it('INU-015: 563 sem protocolo — aparece com protocolo e data nulos', () => {
    expect(view([row({ code: '563', protocol: null, dh: '2026-12-01 10:00:00' })])).toEqual([{ env: 'H', model: '55', serie: 1, from: 4, dh: null, protocol: null }])
  })
  it('INU-016: pendente (sem resposta; `withdrawn` S) — não aparece', () => {
    expect(view([row({ code: null, protocol: null, dh: null })])).toEqual([])
  })
  it('INU-017: rejeitadas (256, 241, 201, 224, 252, 266, 453, 454) — não aparecem', () => {
    for (const code of ['256', '241', '201', '224', '252', '266', '453', '454']) expect([code, view([row({ code, protocol: null })])]).toEqual([code, []])
  })
  it('INU-018: a mesma faixa rejeitada (256) e depois aceita (102) — só a linha do 102', () => {
    expect(view([row({ code: '256', protocol: null, dh: '2026-11-30 20:40:00' }), row({})])).toEqual([{ env: 'H', model: '55', serie: 1, from: 4, dh: '2026-11-30 20:49:40', protocol: '141260000753839' }])
  })
  it('INU-019: aceita em H — aparece como H, nenhuma linha P', () => {
    expect(view([row({ env: 'H' })]).map(o => o.env)).toEqual(['H'])
  })
  it('INU-020: modelos 55 e 65, séries 1 e 2 — uma linha por faixa, com modelo e série', () => {
    expect(view([row({ model: '55', serie: 1, from: 4 }), row({ model: '55', serie: 2, from: 10 }), row({ model: '65', serie: 1, from: 7 })])
      .map(o => `${o.model}/${o.serie}/${o.from}`)).toEqual(['55/1/4', '55/2/10', '65/1/7'])
  })
  it('INU-021: apagada (`deleted` S) — não aparece', () => {
    expect(view([row({ deleted: 'S' })])).toEqual([])
  })
})
