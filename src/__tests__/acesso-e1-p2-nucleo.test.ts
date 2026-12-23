/// <reference types="jest" />
// nfe-api:ACESSO.E1.P2 — o núcleo do 5.3.0 ao 8.1.0 (atravessa o 6.0.0, fiscal-api:NUCLEO.E8.P1; o 6.3.0, CNPJ.E3.P2; o 7.0.0, CAMPOS.E1.P2;
// e o 8.x, ACESSO.E2.P1 e IBS.E1.P3), subindo COM MODIFICAÇÃO (D-F237): (a) o BOOT confere a sonda da migration 010
// (`ck_establishment_certificate_cnpj_form`, D-CJ4/D-CJ30) depois das migrations e antes da prova da chave e do `listen` — cerca pela ÁRVORE
// do TypeScript, no molde da gêmea `nfse-api/src/__tests__/deploy-e1-p13.test.ts` (recados: fiscal-api CNPJ.E3.P2 item (2) e
// nfse-api:DEPLOY.E1.P13 item (1)); (b) o pacote instalado é o 8.1.0 do `vendor/`; (c) a 010 e a sonda estão no pacote; (d) a conferência
// ESTRITA do `_migrations` (D-F237), lado dos arquivos, pelo executor do `setes-db` EMBUTIDO. O lado do banco é a auditoria só de leitura da
// ficha (`Vault/projetos/nfe-api/SUBJECT/ACESSO/ficha-acesso-e1-p2-access-pela-auth-api.md` §6 mudança 0).
import fs from 'fs'
import path from 'path'
import ts from 'typescript'
import { CORE_MIGRATIONS_DIR, CORE_MIGRATIONS_PROJECT, assertEstablishmentCertificateCnpjFormEnforced } from 'fiscal-api'
import { MIGRATION_SETS, NFE_MIGRATIONS_PROJECT } from '../migrations'

const ROOT = path.resolve(__dirname, '..', '..')
const SERVER = path.join(ROOT, 'src', 'server.ts')
const PROBE = 'assertEstablishmentCertificateCnpjFormEnforced'
const walk = (node: ts.Node, visit: (n: ts.Node) => void): void => { visit(node); node.forEachChild(c => walk(c, visit)) }
const has = (node: ts.Node, test: (n: ts.Node) => boolean) => { let found = false; walk(node, n => { if (test(n)) found = true }); return found }
const isCall = (n: ts.Node, name: string): n is ts.CallExpression => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === name

/** Onde está a sonda da 010 no `main` de um texto de `server.ts`. A regra inteira num lugar só (real e mutações). */
function cnpjFormProbeFacts(source: string) {
  const sf = ts.createSourceFile('server.ts', source, ts.ScriptTarget.Latest, true)
  const main = sf.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === 'main')!
  const statements = [...main.body!.statements]
  const calls: ts.CallExpression[] = []
  walk(sf, n => { if (isCall(n, PROBE)) calls.push(n) })
  /** Instrução DIRETA de `main` que é EXATAMENTE `await <sonda>(ctx.pool)` (sem `if`, `&&`, `try`, função). */
  const directIndex = calls.length === 1
    ? statements.findIndex(s => ts.isExpressionStatement(s) && ts.isAwaitExpression(s.expression) && s.expression.expression === calls[0])
    : -1
  const args = calls.length === 1 ? calls[0].arguments.map(a => a.getText(sf)) : []
  const migrationsIndex = statements.findIndex(s => has(s, n => isCall(n, 'runMigrations')))
  const listenIndex = statements.findIndex(s => has(s, n => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'listen'))
  const keyProofIndex = statements.findIndex(s => has(s, n => ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'KeyProof'))
  // o nome vem do ÍNDICE do pacote (`'fiscal-api'`), sem `as`, e nada no arquivo o redeclara (gates da gêmea, LOW 1)
  const imported = sf.statements.some(s => ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === 'fiscal-api' &&
    !!s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings) &&
    s.importClause.namedBindings.elements.some(e => e.name.text === PROBE && !e.propertyName))
  let declarations = 0
  walk(sf, n => {
    const named = (ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isParameter(n) || ts.isImportSpecifier(n)) && n.name
    if (named && ts.isIdentifier(named) && named.text === PROBE) declarations++
  })
  const holds = imported && declarations === 1 && calls.length === 1 && directIndex >= 0 && args.length === 1 && args[0] === 'ctx.pool' &&
    migrationsIndex >= 0 && listenIndex >= 0 && keyProofIndex >= 0 &&
    migrationsIndex < directIndex && directIndex < keyProofIndex && keyProofIndex < listenIndex
  return { count: calls.length, directIndex, args, migrationsIndex, keyProofIndex, listenIndex, imported, declarations, holds }
}

describe('ACESSO.E1.P2 (a) — a partida confere a sonda da 010 (cerca do `server.ts` pela árvore do TypeScript)', () => {
  const real = fs.readFileSync(SERVER, 'utf8').replace(/\r\n/g, '\n')            // o checkout traz CRLF (autocrlf): a cerca não depende disso
  const CALL = `  await ${PROBE}(ctx.pool)\n`

  it('o `server.ts` chama `await assertEstablishmentCertificateCnpjFormEnforced(ctx.pool)` UMA vez, como instrução direta do `main`, depois do `runMigrations` e antes da prova da chave e do `listen`', () => {
    const f = cnpjFormProbeFacts(real)
    expect(f.imported).toBe(true)
    expect(f.declarations).toBe(1)
    expect(f.count).toBe(1)
    expect(f.args).toEqual(['ctx.pool'])
    expect(f.migrationsIndex).toBeGreaterThanOrEqual(0)
    expect(f.directIndex).toBeGreaterThan(f.migrationsIndex)       // a sonda lê o CHECK que a 010 cria
    expect(f.keyProofIndex).toBeGreaterThan(f.directIndex)
    expect(f.listenIndex).toBeGreaterThan(f.keyProofIndex)
    expect(f.holds).toBe(true)
  })

  it('a cerca não é enganada: cada mutação do `server.ts` (em memória) quebra a regra', () => {
    expect(real.split(CALL)).toHaveLength(2)
    const without = real.replace(CALL, '')
    const listenAt = without.indexOf('  createApp(ctx, keyProof).listen(')
    const listenEnd = without.indexOf('\n', listenAt) + 1
    expect(listenAt).toBeGreaterThan(0)
    const mutations: Record<string, string> = {
      'sem a chamada': without,
      'chamada em comentário': real.replace(CALL, `  // await ${PROBE}(ctx.pool)\n`),
      'sem await': real.replace(CALL, `  ${PROBE}(ctx.pool)\n`),
      'depois do listen': without.slice(0, listenEnd) + CALL + without.slice(listenEnd),
      'antes das migrations': without.replace('  const applied = await runMigrations(', CALL + '  const applied = await runMigrations('),
      'depois da prova da chave': without.replace('  keyProof.start()\n', '  keyProof.start()\n' + CALL),
      'atrás de if (false)': real.replace(CALL, `  if (false) await ${PROBE}(ctx.pool)\n`),
      'atrás de false &&': real.replace(CALL, `  false && await ${PROBE}(ctx.pool)\n`),
      'dentro de função nunca chamada': real.replace(CALL, `  const later = async () => ${PROBE}(ctx.pool)\n`),
      'com falha engolida': real.replace(CALL, `  try { await ${PROBE}(ctx.pool) } catch { /* sobe assim */ }\n`),
      'outro pool': real.replace(CALL, `  await ${PROBE}(ctx.db)\n`),
      'duas chamadas': real.replace(CALL, CALL + CALL),
      'import de subcaminho do pacote': real.replace(`  ${PROBE},\n`, '').replace(`} from 'fiscal-api'\n`, `} from 'fiscal-api'\nimport { ${PROBE} } from 'fiscal-api/reading'\n`),
      'import de stub local': real.replace(`  ${PROBE},\n`, '').replace(`} from 'fiscal-api'\n`, `} from 'fiscal-api'\nimport { ${PROBE} } from './noop'\n`),
      'função local de mesmo nome': real.replace(`  ${PROBE},\n`, '').replace(`} from 'fiscal-api'\n`, `} from 'fiscal-api'\nconst ${PROBE} = async (_p: unknown) => {}\n`),
      'importado e sombreado no main': real.replace('async function main(): Promise<void> {\n', `async function main(): Promise<void> {\n  const ${PROBE} = async (_p: unknown) => {}\n`),
    }
    for (const [what, source] of Object.entries(mutations)) {
      expect(source).not.toBe(real)
      expect([what, cnpjFormProbeFacts(source).holds]).toEqual([what, false])
    }
  })
})

describe('ACESSO.E1.P2 (b) — o núcleo instalado é o 8.1.0 do `vendor/` (D-F237: o mesmo da nfse-api)', () => {
  it('a versão instalada é a 8.1.0, a dependência é o arquivo dela em `vendor/`, e é o único `.tgz` do núcleo ali', () => {
    const PKG_DIR = path.dirname(require.resolve('fiscal-api/package.json'))
    expect(JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8')).version).toBe('8.1.0')
    const own = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    expect(own.dependencies['fiscal-api']).toBe('file:vendor/fiscal-api-8.1.0.tgz')
    expect(fs.readdirSync(path.join(ROOT, 'vendor')).filter(f => /^fiscal-api-.*\.tgz$/.test(f))).toEqual(['fiscal-api-8.1.0.tgz'])
  })
})

describe('ACESSO.E1.P2 (c) — a 010 e a sonda estão no pacote instalado', () => {
  it('a migration 010 está em `CORE_MIGRATIONS_DIR` e cria o CHECK pelo nome; a sonda é função exportada pelo índice', () => {
    const file = path.join(CORE_MIGRATIONS_DIR, '010_establishment_certificate_cnpj_form.sql')
    expect(fs.existsSync(file)).toBe(true)
    expect(fs.readFileSync(file, 'utf8')).toMatch(/ck_establishment_certificate_cnpj_form/)
    expect(typeof assertEstablishmentCertificateCnpjFormEnforced).toBe('function')
  })
})

/** O executor do `setes-db` EMBUTIDO no pacote (só em teste; o código de produção usa o `runMigrations` reexportado pelo núcleo). O elo
 *  "o `runMigrations` do núcleo delega a este executor" é garantido pela cerca gêmea (o instalado = o pacote, byte a byte) e pelas suítes do
 *  núcleo. As contagens 010/003 são cravadas de propósito: a próxima migration do núcleo ou da família ajusta este teste. */
interface MigrationFile { version: string; name: string; file: string }
const fiscalApiDir = path.dirname(require.resolve('fiscal-api/package.json'))
const strict = require(require.resolve('setes-db/migrations', { paths: [fiscalApiDir] })) as {
  listMigrationFiles(dir: string, names?: string[]): MigrationFile[]
  assertAppliedMatchFiles(applied: { version: string; name: string }[], files: MigrationFile[], project?: string): void
}
const range = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1).padStart(3, '0'))

describe('ACESSO.E1.P2 (d) — conferência estrita do `_migrations` (D-F237), lado dos arquivos, pelo `setes-db` embutido', () => {
  const core = MIGRATION_SETS.find(s => s.project === CORE_MIGRATIONS_PROJECT)!
  const family = MIGRATION_SETS.find(s => s.project === NFE_MIGRATIONS_PROJECT)!

  it('o executor resolvido é o EMBUTIDO no `fiscal-api` instalado', () => {
    const resolved = fs.realpathSync(require.resolve('setes-db/migrations', { paths: [fiscalApiDir] }))
    expect(resolved.startsWith(fs.realpathSync(path.join(fiscalApiDir, 'node_modules', 'setes-db')) + path.sep)).toBe(true)
  })

  it('os dois sets passam no `listMigrationFiles`: núcleo 001–010, família 001–003', () => {
    expect(strict.listMigrationFiles(core.dir).map(f => f.version)).toEqual(range(10))
    expect(strict.listMigrationFiles(family.dir).map(f => f.version)).toEqual(range(3))
  })

  it('um nome fora de `NNN_nome.sql` é recusado (mutação em memória da lista real)', () => {
    const names = fs.readdirSync(family.dir)
    const mutated = names.map(n => (n.startsWith('003_') ? '3_sem_zero.sql' : n))
    expect(mutated).not.toEqual(names)
    expect(() => strict.listMigrationFiles(family.dir, mutated)).toThrow(/fora do padrão NNN_nome\.sql/)
  })

  it('`assertAppliedMatchFiles` aceita a lista igual aos arquivos e recusa o banco à frente e o nome trocado (o renome histórico do 008 do núcleo)', () => {
    for (const set of [core, family]) {
      const files = strict.listMigrationFiles(set.dir)
      const applied = files.map(({ version, name }) => ({ version, name }))
      expect(() => strict.assertAppliedMatchFiles(applied, files, set.project)).not.toThrow()
      const ahead = [...applied, { version: String(files.length + 1).padStart(3, '0'), name: 'do_futuro' }]
      expect(() => strict.assertAppliedMatchFiles(ahead, files, set.project)).toThrow(/que este código não conhece/)
    }
    const coreFiles = strict.listMigrationFiles(core.dir)
    expect(coreFiles.find(f => f.version === '008')?.name).toBe('fiscal_number_sequence')
    const renamed = coreFiles.map(({ version, name }) => (version === '008' ? { version, name: 'invoice_number_sequence' } : { version, name }))
    expect(() => strict.assertAppliedMatchFiles(renamed, coreFiles, core.project)).toThrow(/nome trocado/)
  })
})
