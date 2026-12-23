/// <reference types="jest" />
// nfe-api:ACESSO.E1.P2.T2 (D-AU40, D-AU43, D-AU44 — `Vault/projetos/auth-api/_REGISTRY/DECISIONS.md`; molde: nfse-api
// `src/__tests__/auth-e2-p1-access.test.ts`): a nfe-api lê o veredito de acesso pela `auth-api/access` (o `access` saiu do núcleo no 8.0.0),
// com a biblioteca REAL e o núcleo 8.1.0, pela borda HTTP REAL. O erro da auth-api é de OUTRA classe que o `HttpError` do núcleo, com a
// MESMA forma; o `productAuth` do 8.x o reconhece pela forma (D-AU44), então os motivos de recusa seguem os de antes: 401 SESSION_REVOKED,
// 503 SESSION_UNAVAILABLE e, nas guardas, 403 INTERFACE_NOT_ALLOWED × PRIVILEGE_REQUIRED. Só o BANCO é falso: um pool que responde por SQL
// às leituras que a biblioteca faz (`vw_user_link`, `vw_user_access`, `vw_user_reach`). Nada vai ao fisco: o service da nota é falso.
import fs from 'fs'
import os from 'os'
import path from 'path'
import { randomBytes } from 'crypto'
import request from 'supertest'
import * as fiscal from 'fiscal-api'
import { MasterKeyRing, ProductTokenVerifier, FsFiscalStorage } from 'fiscal-api'
import { createApp } from '../app'
import type { AppContext } from '../context'
import { Breaker } from '../nfe/breaker'
import { loadServerCa } from '../authority/server-ca'
import * as service from '../modules/invoices/invoices.service'
import * as opsService from '../modules/operations/operations.service'
import { FAKE_TECH } from './technical-responsible-fake'

jest.mock('fiscal-api', () => {
  const actual = jest.requireActual('fiscal-api')
  return {
    __esModule: true, ...actual,
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    erp: { ...actual.erp, orderInterface: jest.fn() },
  }
})
jest.mock('../modules/invoices/invoices.service', () => ({ ...jest.requireActual('../modules/invoices/invoices.service'), transmit: jest.fn() }))
jest.mock('../modules/operations/operations.service', () => ({ ...jest.requireActual('../modules/operations/operations.service'), refreshRun: jest.fn() }))

const ROOT = path.resolve(__dirname, '..', '..')
const AUTH_API_DIR = path.resolve(process.env.AUTH_API_DIR ?? path.join(ROOT, '..', 'auth-api'))
const VECTOR_PATH = path.join(AUTH_API_DIR, 'contract', 'token-vector.json')
if (!fs.existsSync(VECTOR_PATH)) {
  throw new Error(`ACESSO.E1.P2: o vetor de contrato da auth-api não está em ${VECTOR_PATH} — clone a auth-api ao lado da nfe-api ou aponte AUTH_API_DIR`)
}
const vector = JSON.parse(fs.readFileSync(VECTOR_PATH, 'utf8')) as {
  kid: string; publicKeyPem: string; claims: { schemaName: string }; cases: Record<'final_sem_role', { token: string }>
}

/** O banco que a biblioteca lê — por SQL, como o MariaDB responderia. `null` = a leitura falha (banco fora). */
const db: { link: Array<{ profile: string; vendor: string }> | null; access: string[]; reach: string[] } = { link: [], access: [], reach: [] }
const seen: string[] = []
/** Os parâmetros de cada leitura da `vw_user_access` (gate socrático: o pool por SQL sozinho não via o verbo nem as chaves pedidas). */
const accessParams: unknown[][] = []
const pool = {
  query: jest.fn(async (sql: string, params: unknown[] = []) => {
    seen.push(sql)
    if (/vw_user_access/.test(sql)) accessParams.push(params)
    if (/vw_user_link/.test(sql)) {
      if (db.link === null) throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
      return [db.link]
    }
    if (/vw_user_access/.test(sql)) return [db.access.map(k => ({ k }))]
    if (/vw_user_reach/.test(sql)) return [db.reach.map(k => ({ k }))]
    return [[]]
  }),
  getConnection: jest.fn(),
} as any

const svc = service as unknown as Record<string, jest.Mock>
const SERVER_CA = loadServerCa(path.join(ROOT, 'acervo', 'icp', 'raizes-icp-brasil.pem'), new Date('2026-11-21T12:00:00Z'))
let tmp: string
let app: ReturnType<typeof createApp>
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nfe-acesso-e1p2-'))
  fs.writeFileSync(path.join(tmp, 'auth-api.pem'), vector.publicKeyPem)
  const ctx: AppContext = {
    db: { host: 'x', port: 0, user: 'x', password: 'x', database: 'fiscal_api' },
    pool, keyring: MasterKeyRing.of({ 1: randomBytes(32) }), storage: new FsFiscalStorage(tmp), fiscalDb: 'fiscal_api',
    verifier: ProductTokenVerifier.fromEnv({ JWT_PUBLIC_KEYS: `${vector.kid}=${path.join(tmp, 'auth-api.pem')}` } as NodeJS.ProcessEnv),
    corsOrigins: [], checkIdentity: true, serverCa: SERVER_CA, technicalResponsible: FAKE_TECH, breaker: new Breaker(() => new Date()),
  }
  app = createApp(ctx)
})
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

beforeEach(() => {
  jest.clearAllMocks()
  seen.length = 0
  accessParams.length = 0
  db.link = [{ profile: 'user', vendor: 'N' }]
  db.access = []
  db.reach = []
  ;(fiscal.erp.orderInterface as unknown as jest.Mock).mockResolvedValue('orders')
  svc.transmit.mockResolvedValue({ status: 201, data: { invoiceId: 10, kind: 'A' } })
  ;(opsService.refreshRun as jest.Mock).mockResolvedValue({ processed: 0 })
})

const bearer = { Authorization: `Bearer ${vector.cases.final_sem_role.token}` }
const TRANSMIT = '/v1/nfe/invoices/10/transmit'
const REFRESH = '/v1/nfe/refresh'

describe('ACESSO.E1.P2.T2 — o veredito pela auth-api/access REAL, com o núcleo 8.x: os motivos de recusa seguem iguais', () => {
  it('a nfe-api lê a sessão viva e o verbo pela biblioteca da auth-api: setes_central.vw_user_link e a vw_user_access do schema do token', async () => {
    db.access = ['orders']
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect(r.status).toBe(201)
    expect(seen.some(s => /FROM setes_central\.vw_user_link/.test(s))).toBe(true)
    expect(seen.some(s => s.includes(`\`${vector.claims.schemaName}\`.vw_user_access`))).toBe(true)
  })

  it('sem a linha viva na vw_user_link → 401 SESSION_REVOKED (o erro da auth-api, reconhecido pela forma; nunca 503)', async () => {
    db.link = []
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect([r.status, r.body.code]).toEqual([401, 'SESSION_REVOKED'])
    expect(svc.transmit).not.toHaveBeenCalled()
  })

  it('a leitura da sessão falha (banco fora) → 503 SESSION_UNAVAILABLE, sem a causa na resposta', async () => {
    db.link = null
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect([r.status, r.body.code]).toEqual([503, 'SESSION_UNAVAILABLE'])
    expect(JSON.stringify(r.body)).not.toMatch(/ECONNREFUSED/)
    expect(svc.transmit).not.toHaveBeenCalled()
  })

  it('perfil vivo comum, interface fora do alcance (not-contracted) → 403 INTERFACE_NOT_ALLOWED', async () => {
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect([r.status, r.body.code]).toEqual([403, 'INTERFACE_NOT_ALLOWED'])
    expect(svc.transmit).not.toHaveBeenCalled()
  })

  it('perfil vivo comum, no alcance e sem o verbo (no-privilege) → 403 PRIVILEGE_REQUIRED', async () => {
    db.reach = ['orders']
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect([r.status, r.body.code]).toEqual([403, 'PRIVILEGE_REQUIRED'])
    expect(svc.transmit).not.toHaveBeenCalled()
  })

  it('com o verbo concedido na vw_user_access → transmite (201); a leitura pediu TRANSMITIR na interface do ramo', async () => {
    db.access = ['orders']
    const r = await request(app).post(TRANSMIT).set(bearer)
    expect(r.status).toBe(201)
    expect(svc.transmit).toHaveBeenCalledTimes(1)
    expect(accessParams.map(p => p.slice(2))).toEqual([[['orders'], 'TRANSMITIR']])
  })
})

describe('ACESSO.E1.P2.T2 — a passada do rodízio (`POST /v1/nfe/refresh`, verbo em QUALQUER ramo) pela auth-api/access REAL', () => {
  it('nenhum ramo da NF-e ao alcance (not-contracted) → 403 INTERFACE_NOT_ALLOWED; a passada não roda', async () => {
    const r = await request(app).post(REFRESH).set(bearer).send({})
    expect([r.status, r.body.code]).toEqual([403, 'INTERFACE_NOT_ALLOWED'])
    expect(opsService.refreshRun).not.toHaveBeenCalled()
  })

  it('um ramo ao alcance e sem o verbo (no-privilege) → 403 PRIVILEGE_REQUIRED; a passada não roda', async () => {
    db.reach = ['order-returns']
    const r = await request(app).post(REFRESH).set(bearer).send({})
    expect([r.status, r.body.code]).toEqual([403, 'PRIVILEGE_REQUIRED'])
    expect(opsService.refreshRun).not.toHaveBeenCalled()
  })

  it('com o verbo em algum ramo → a passada roda (não 403); a leitura pediu TRANSMITIR nos dois ramos da NF-e', async () => {
    db.access = ['orders']
    const r = await request(app).post(REFRESH).set(bearer).send({})
    expect(r.status).not.toBe(403)
    expect(opsService.refreshRun).toHaveBeenCalledTimes(1)
    expect(accessParams.map(p => p.slice(2))).toEqual([[['orders', 'order-returns'], 'TRANSMITIR']])
  })
})
