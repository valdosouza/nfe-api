/// <reference types="jest" />
// nfe-api DEPLOY.E1.P10.T1 (D-F15, D-NE158, D-NE161, D-NE170; PM-9 — 2026-11-22; ficha
// `projetos/nfe-api/GERAL/ficha-deploy-e1-p9-p10-adocao-5-0-0-e-grant.md` no Vault): na janela da NE-6 o usuário do setes-api ganha o
// SELECT das TRÊS views publicadas — as tentativas da NF-e, as faixas retiradas e a habilitação por modelo — e de mais nada; a NFE.E6.P6 acrescentou a QUARTA, a das faixas que o fisco aceitou. O
// `ops/grants.sql` é rodado por um administrador na implantação: uma linha a mais aqui é uma porta aberta em produção, e uma a menos
// derruba o boot do setes-api com o núcleo 5.0.0. CERCA: os comandos VIVOS do arquivo são exatamente os quatro, cada um sobre uma view
// publicada pelo NOME — três pela constante do pacote instalado do núcleo, a quarta (NFE.E6.P6, `vw_invoice_number_voided`, D-NE304) pela
// constante da família (`src/nfe/number-voided.ts`; o núcleo 5.3.0 ainda não a tem) — e que alguma migration cria.
import fs from 'fs'
import path from 'path'
import { CORE_MIGRATIONS_DIR, MERCHANDISE_VOICE_READING, WITHDRAWN_RANGES_VIEW, ISSUER_VIEW } from 'fiscal-api'
import { NFE_MIGRATIONS_DIR } from '../migrations'
import { NUMBER_VOIDED_VIEW } from '../nfe/number-voided'

const GRANTS = fs.readFileSync(path.resolve(__dirname, '..', '..', 'ops', 'grants.sql'), 'utf8')

/**
 * Linha de COMENTÁRIO = dois hifens na coluna 1 seguidos de ESPAÇO (ou a linha só com os dois hifens). Gate adversarial: o MySQL/MariaDB
 * só trata `--` como comentário se vier espaço ou controle depois — `--GRANT ALL …` é COMANDO para o motor, e uma cerca que o descartasse
 * como comentário deixaria passar o que o administrador roda.
 */
const isComment = (line: string): boolean => /^--( |$)/.test(line)

/** Os comandos VIVOS do script: sem as linhas de comentário, partidos no `;`. Comentário de bloco não é aceito (esconderia um GRANT). */
function liveStatements(sql: string): string[] {
  const code = sql.split(/\r?\n/).filter(line => !isComment(line)).join('\n')
  return code.split(';').map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s !== '')
}

const PUBLISHED = [MERCHANDISE_VOICE_READING.transmissionView, WITHDRAWN_RANGES_VIEW, ISSUER_VIEW, NUMBER_VOIDED_VIEW]
const live = liveStatements(GRANTS)

describe('GRANT das views publicadas ao setes-api — janela da NE-6 (DEPLOY.E1.P10, PM-9) e a das faixas aceitas (NFE.E6.P6, PM-19)', () => {
  it('as quatro views são as publicadas pelo nome: três pelo núcleo instalado, a quarta pela família', () => {
    expect(PUBLISHED).toEqual(['vw_invoice_merchandise_transmission', 'vw_invoice_number_void', 'vw_establishment_issuer', 'vw_invoice_number_voided'])
  })

  it('os comandos vivos do script são EXATAMENTE os quatro GRANT SELECT, um por view, ao setes_api', () => {
    expect(live).toEqual(PUBLISHED.map(view => `GRANT SELECT ON \`fiscal_api\`.\`${view}\` TO 'setes_api'@'%'`))
  })

  it('cada linha do script é vazia, comentário (dois hifens e o espaço) ou um dos quatro GRANT exatos — nada que esconda ou corte um comando', () => {
    expect(GRANTS).not.toMatch(/\/\*|\*\//)
    const allowed = new Set(PUBLISHED.map(view => `GRANT SELECT ON \`fiscal_api\`.\`${view}\` TO 'setes_api'@'%';`))
    for (const line of GRANTS.split(/\r?\n/)) {
      expect([line, line === '' || isComment(line) || allowed.has(line)]).toEqual([line, true])
    }
  })

  it('o arquivo não tem separador de linha que o JS não parte (CR solto, U+2028/2029), NBSP, BOM nem caractere de controle', () => {
    // gate adversarial: um comentário seguido de CR solto e de um GRANT é UMA linha para o `split` e DUAS para o editor e o cliente do banco
    const stray = [0x2028, 0x2029, 0xA0, 0xFEFF, 0x7F, ...Array.from({ length: 32 }, (_, i) => i).filter(c => c !== 0x0A && c !== 0x0D)]
    for (const code of stray) expect([code.toString(16), GRANTS.includes(String.fromCharCode(code))]).toEqual([code.toString(16), false])
    expect(GRANTS.split(String.fromCharCode(13, 10)).join('').includes(String.fromCharCode(13))).toBe(false)      // CR solto
  })

  it('a pasta `ops/` só tem este script (um segundo .sql não seria visto por cerca nenhuma)', () => {
    expect(fs.readdirSync(path.resolve(__dirname, '..', '..', 'ops'))).toEqual(['grants.sql'])
  })

  it('o texto manda conferir que o usuário JÁ existe antes de rodar (GRANT a usuário inexistente pode criá-lo sem senha)', () => {
    expect(GRANTS).toContain("SELECT 1 FROM mysql.user WHERE user = 'setes_api' AND host = '%'")
    expect(GRANTS).toMatch(/NO_AUTO_CREATE_USER/)
  })

  it('nenhum comando vivo concede tabela interna, escrita, outro objeto ou outro usuário', () => {
    for (const stmt of live) {
      expect([stmt, /`tb_|\*|\bALL\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bLOCK\b|\bSHOW\b|\bWITH\b|\bOPTION\b/i.test(stmt)]).toEqual([stmt, false])
      expect([stmt, (stmt.match(/'[^']*'@'[^']*'/g) ?? []).join()]).toEqual([stmt, "'setes_api'@'%'"])
    }
  })

  it('cada view concedida nasce numa migration — da família ou do núcleo instalado', () => {
    const migrations = [NFE_MIGRATIONS_DIR, CORE_MIGRATIONS_DIR]
      .flatMap(dir => fs.readdirSync(dir).filter(f => f.endsWith('.sql')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')))
    for (const view of PUBLISHED) {
      expect([view, migrations.some(sql => sql.includes(`CREATE OR REPLACE VIEW \`${view}\``))]).toEqual([view, true])
    }
  })
})

// nfe-api:ACESSO.E1.P2 (D-AU12, D-AU35, D-AU40; regra copiada da gêmea `nfse-api/src/__tests__/grants-d-au12.test.ts`, nfse-api:AUTH.E2.P1):
// a sessão viva vem da `auth-api/access` pela `vw_user_link` (DEFINER sobre `auth_api.tb_user_credential`). Nenhum `.sql` de `ops/` abre o
// banco `auth_api` a ninguém, nem dá ao usuário fiscal banco fora da lista — nem em linha comentada pronta para descomentar.
const OPS_DIR = path.resolve(__dirname, '..', '..', 'ops')
function opsFiles(dir = OPS_DIR): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? opsFiles(path.join(dir, e.name))
    : [path.relative(OPS_DIR, path.join(dir, e.name)).replace(/\\/g, '/')]).sort()
}

/**
 * nfse-api:AUTH.E2.P1 (D-AU12, D-AU35): os comandos de permissão de um texto SQL de `ops/`, por COMANDO (não por linha — gates do passo:
 * GRANT em duas linhas, comentário de bloco antes, `#`): tira os comentários de bloco; a linha comentada que COMEÇA por GRANT/REVOKE vale
 * como comando (neste arquivo GRANT comentado é linha pronta para descomentar); as outras linhas de comentário e o comentário de fim de
 * linha saem; o resto é cortado em `;`.
 */
function permissionStatements(text: string): string[] {
  let open = false                                              // um GRANT/REVOKE comentado ainda sem `;` continua na linha comentada seguinte
  const lines = text.replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/).map(l => {
    const c = /^\s*(?:--|#)\s?(.*)$/.exec(l)
    if (c) {
      const keep = open || /^\s*(?:GRANT|REVOKE)\b/i.test(c[1])
      open = keep && !c[1].includes(';')
      return keep ? c[1] : ''
    }
    if (open) { open = false; return ';' + l.replace(/\s(?:--|#)\s.*$/, '') }
    return l.replace(/\s(?:--|#)\s.*$/, '')
  })
  return lines.join('\n').split(';').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => /^(?:GRANT|REVOKE)\b/i.test(x))
}

/** O padrão de banco do MySQL (`%`, `_`, `\_`, crase) casa o nome [name]? */
function dbPatternMatches(pattern: string, name: string): boolean {
  const p = pattern.replace(/`/g, '')
  if (p === '*') return true
  let re = ''
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]
    if (ch === '\\' && i + 1 < p.length) { re += p[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); continue }
    re += ch === '%' ? '.*' : ch === '_' ? '.' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`, 'i').test(name)
}

/** Os bancos em que o usuário fiscal PODE ter permissão (lista POSITIVA — D-F7, D-F53, D-AU12; a seção 1 do `ops/grants.sql`). */
const FISCAL_USER_DBS = ['`fiscal_api`', '`setes\\_%`', '`setes_central`', '`fiscal\\_api\\_adv%`']

/** Os comandos de permissão que ABREM o banco `auth_api` a alguém, ou que dão ao usuário fiscal banco fora da lista, `*.*` ou papel. */
function authDbGrantLines(text: string): string[] {
  const out: string[] = []
  for (const st of permissionStatements(text)) {
    const on = /\bON\s+(?:TABLE\s+|PROCEDURE\s+|FUNCTION\s+)?((?:`[^`]*`|[^\s.`]+))\s*\.\s*(?:`[^`]*`|[^\s]+)/i.exec(st)
    // gate adversarial do nfe-api:ACESSO.E1.P2: o usuário fiscal em QUALQUER posição da lista de destinatários (`TO 'a'@'%', 'fiscal_api'@'%'`)
    const toFiscal = /\b(?:TO|FROM)\s+[^;]*?['`"]?\bfiscal_api['`"]?(?:\s*@|\s*[;,]|\s*$|\s)/i.test(st)
    if (!on) {
      if (toFiscal) out.push(`${st}   ← permissão sem ON (papel?) ao usuário fiscal`)
      continue
    }
    const db = on[1]
    if (dbPatternMatches(db, 'auth_api')) { out.push(`${st}   ← o banco ${db} casa auth_api`); continue }
    if (toFiscal && !FISCAL_USER_DBS.includes(db)) out.push(`${st}   ← banco ${db} fora da lista do usuário fiscal`)
  }
  return out
}

describe('nfe-api:ACESSO.E1.P2 — o usuário fiscal lê só a view publicada pela auth-api, nunca o banco auth_api', () => {
  it('a regra não é cega: GRANT/REVOKE no auth_api em toda grafia, curinga que o casa, *.*, papel, duas linhas, comentário antes', () => {
    for (const bad of [
      "GRANT SELECT ON `auth_api`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON auth_api.tb_user_credential TO 'fiscal_api'@'%';",
      "-- GRANT SELECT ON `auth\\_api`.* TO 'fiscal_api'@'%';",
      "--GRANT SELECT ON `auth_api` . `tb_user_credential` TO 'fiscal_api'@'%';",
      "# GRANT SELECT ON `auth_api`.* TO 'fiscal_api'@'%';",
      "  REVOKE ALL PRIVILEGES ON `AUTH_API`.* FROM 'fiscal_api'@'%';",
      "GRANT SELECT ON `auth%`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `auth\\_%`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `%`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON *.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `auth_api`.* TO 'setes_api'@'%';",
      "GRANT 'auth_reader' TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `outro_banco`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT\n  ON `auth_api`.* TO 'fiscal_api'@'%';",
      "/* x */ GRANT SELECT ON `auth_api`.* TO 'fiscal_api'@'%';",
      "-- GRANT SELECT\n--   ON `auth_api`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `outro_banco`.* TO 'setes_api'@'%', 'fiscal_api'@'%';",
      "-- GRANT SELECT ON `outro_banco`.* TO `setes_api`@`%`, `fiscal_api`@`%`;",
    ]) expect([bad, authDbGrantLines(bad).length]).toEqual([bad, 1])
    for (const ok of [
      '--     credencial em `auth_api.tb_user_credential` como DEFINER: o usuário fiscal lê SÓ a view',
      "GRANT SELECT ON `setes_central`.`vw_user_link`            TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `setes\\_%`.* TO 'fiscal_api'@'%';",
      "GRANT ALL PRIVILEGES ON `fiscal\\_api\\_adv%`.* TO 'fiscal_api'@'%';",
      "GRANT SELECT ON `fiscal_api`.`vw_x` TO 'setes_api'@'%';",
      "GRANT SELECT ON `setes_central`.`vw_interface_catalog`    TO 'fiscal_api'@'%';   -- D-F240: access.licensedKeys",
    ]) expect([ok, authDbGrantLines(ok)]).toEqual([ok, []])
  })

  it('nenhum arquivo de ops/ abre o banco auth_api, nem dá ao usuário fiscal banco fora da lista (nem em linha comentada)', () => {
    const sql = opsFiles().filter(f => /\.sql$/i.test(f))
    expect(sql).toContain('grants.sql')
    const hits = sql.flatMap(f => authDbGrantLines(fs.readFileSync(path.join(OPS_DIR, f), 'utf8')).map(h => `${f}: ${h}`))
    expect(hits).toEqual([])
    expect(permissionStatements(GRANTS).length).toBeGreaterThanOrEqual(4)   // a leitura por comando não é cega para o próprio arquivo (as 4 vivas ao setes-api)
  })

  it('a seção 1a diz que a sessão viva é a view publicada pela auth-api e que o banco auth_api fica fora do usuário fiscal', () => {
    expect(GRANTS).toMatch(/nfe-api:ACESSO\.E1\.P2 \(D-AU35, D-AU40, D-AU43\)/)
    expect(GRANTS).toMatch(/nunca tem permissão no banco `auth_api`/)
  })
})
