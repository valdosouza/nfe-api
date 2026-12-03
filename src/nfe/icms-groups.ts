/**
 * GRUPOS DE ICMS DA NF-e 4.00 POR UMA TABELA (NFE.E7.P4.T1 — ficha `projetos/nfe-api/SUBJECT/NFE_SEFAZ/ficha-nfe-e7-p4-grupos-icms.md` §5.2;
 * `NFE-API#2` a `NFE-API#5`; leiaute PL_010h — RF-NFE-66, RF-NFE-101). Um dado só diz, para cada CST e cada CSOSN, o grupo do XML e os campos
 * que ele leva, na ordem do leiaute; os pares que o ERP Desktop trata do mesmo jeito (90 e 900, 60 e 500, 10 e 30 com 201, 202 e 203, 40, 41
 * e 50 com 102, 103, 300 e 400) estão na MESMA linha e usam os MESMOS blocos. Fora desta tabela não há `if` por código.
 *
 * A nfe-api NÃO calcula imposto (D-NE248): cada campo é o que o faturamento registrou; o que falta é recusa, nunca conta.
 *
 * O LADO sai do CRT do emitente (RF-NFE-96: 1 e 4 → CSOSN; 2 e 3 → CST) — nunca do número de dígitos do código, que o faturamento grava
 * na mesma coluna (`tb_order_item_icms.cst`). Código do outro lado, ou fora dos dois, é recusa: não se tenta o outro lado.
 *
 * Fora da tabela, porque o ERP Desktop não emite: ICMS02, 15, 53 e 61 (monofásicos), ICMSPart, ICMSST e ICMSPrevistoPagtoAntecip.
 */

export type IcmsSide = 'CST' | 'CSOSN'

/** Os campos de valor que a tabela escreve — o nome é o da tag do leiaute. */
export const ICMS_FIELD_TAGS = [
  'modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMS', 'vICMSOp', 'pDif', 'vICMSDif',
  'vBCFCP', 'pFCP', 'vFCP',
  'modBCST', 'pMVAST', 'pRedBCST', 'vBCST', 'pICMSST', 'vICMSST',
  'vBCFCPST', 'pFCPST', 'vFCPST',
  'vBCSTRet', 'pST', 'vICMSSTRet',
  'pCredSN', 'vCredICMSSN',
] as const
export type IcmsFieldTag = typeof ICMS_FIELD_TAGS[number]

/**
 * Como o campo é escrito: `money` = TDec_1302 obrigatório; `rate` = TDec_0302a04 obrigatório; `rateMax100` = idem, até 100;
 * `rateNonZero` = obrigatório no bloco e o tipo não aceita zero (TDec_0302a04Opc); `rateOpt` = ausente ou zero NÃO vai;
 * `modBC`/`modBCST` = domínio do leiaute.
 */
export type IcmsFieldKind = 'money' | 'rate' | 'rateMax100' | 'rateNonZero' | 'rateOpt' | 'modBC' | 'modBCST'
export type IcmsField = readonly [tag: IcmsFieldTag, kind: IcmsFieldKind]

/**
 * Condição "só se > 0" de um trecho (como o ERP Desktop sai): `bc` = vBC ou vICMS; `st` = vBCST ou vICMSST; `fcp` = vFCP; `fcpst` = vFCPST;
 * `dif` = pDif; `cred` = pCredSN. Trecho sem condição é obrigatório no grupo.
 */
export type IcmsCondition = 'bc' | 'st' | 'fcp' | 'fcpst' | 'dif' | 'cred'
export type IcmsBlock = 'BC' | 'DIF' | 'FCP' | 'ST' | 'FCPST' | 'RET' | 'CRED'

/** Um trecho contíguo de tags do grupo: o bloco a que pertence, as condições (todas têm de valer) e os campos na ordem do leiaute. */
export interface IcmsSegment { readonly block: IcmsBlock; readonly when: readonly IcmsCondition[]; readonly fields: readonly IcmsField[] }

export interface IcmsGroupSpec {
  /** O elemento filho de `imposto/ICMS`. */
  readonly group: string
  readonly side: IcmsSide
  readonly codes: readonly string[]
  readonly segments: readonly IcmsSegment[]
  /** `NFE-API#5`: o grupo só sai com o ST retido registrado; sem ele é recusa antes do fisco (RF-NFE-104). */
  readonly requiresRet: boolean
  /** Rej. 600 (RF-NFE-67): CSOSN aceito para destinatário não contribuinte (`indIEDest` 9) em nota de saída. Só no lado CSOSN. */
  readonly nonContributor: boolean
}

export interface IcmsLine { readonly line: string; readonly groups: readonly IcmsGroupSpec[] }

// ---- blocos: cada um escrito UMA vez e usado pelos grupos que o levam ------------------------------------------------------------------
const seg = (block: IcmsBlock, fields: readonly IcmsField[], ...when: IcmsCondition[]): IcmsSegment => ({ block, when, fields })

/** BC sem redução (00 e 10). */
const BC: readonly IcmsField[] = [['modBC', 'modBC'], ['vBC', 'money'], ['pICMS', 'rate'], ['vICMS', 'money']]
/** BC com `pRedBC` obrigatório (20 e 70) — o `pRedBC` é a redução da base de cálculo (`aliq_rd_base`), nunca o diferimento (`NFE-API#3`, RF-NFE-102). */
const BC_REDUCED: readonly IcmsField[] = [['modBC', 'modBC'], ['pRedBC', 'rate'], ['vBC', 'money'], ['pICMS', 'rate'], ['vICMS', 'money']]
/** BC do 90 e do 900 até a alíquota (o `pRedBC` só vai com valor); o `vICMS` fecha o bloco depois do diferimento do 90. */
const BC_OPEN: readonly IcmsField[] = [['modBC', 'modBC'], ['vBC', 'money'], ['pRedBC', 'rateOpt'], ['pICMS', 'rate']]
const BC_CLOSE: readonly IcmsField[] = [['vICMS', 'money']]
/** Diferimento (51 e 90): campos próprios, nunca o `pRedBC` (RF-NFE-102). */
const DIF: readonly IcmsField[] = [['vICMSOp', 'money'], ['pDif', 'rateMax100'], ['vICMSDif', 'money']]
/** BC do 51: a operação, o diferimento e o imposto devido. */
const BC_DEFERRED: readonly IcmsField[] = [['modBC', 'modBC'], ['pRedBC', 'rateOpt'], ['vBC', 'money'], ['pICMS', 'rate'], ...DIF, ['vICMS', 'money']]
const FCP: readonly IcmsField[] = [['vBCFCP', 'money'], ['pFCP', 'rateNonZero'], ['vFCP', 'money']]
/** O ICMS00 não tem `vBCFCP` no leiaute. */
const FCP_00: readonly IcmsField[] = [['pFCP', 'rateNonZero'], ['vFCP', 'money']]
const ST: readonly IcmsField[] = [['modBCST', 'modBCST'], ['pMVAST', 'rateOpt'], ['pRedBCST', 'rateOpt'], ['vBCST', 'money'], ['pICMSST', 'rate'], ['vICMSST', 'money']]
const FCPST: readonly IcmsField[] = [['vBCFCPST', 'money'], ['pFCPST', 'rateNonZero'], ['vFCPST', 'money']]
/** ST retido (60 e 500). O `vICMSSubstituto` não tem coluna no ERP web: não vai (é opcional no leiaute). */
const RET: readonly IcmsField[] = [['vBCSTRet', 'money'], ['pST', 'rateNonZero'], ['vICMSSTRet', 'money']]
const CRED: readonly IcmsField[] = [['pCredSN', 'rate'], ['vCredICMSSN', 'money']]

const cst = (group: string, codes: readonly string[], segments: readonly IcmsSegment[], requiresRet = false): IcmsGroupSpec =>
  ({ group, side: 'CST', codes, segments, requiresRet, nonContributor: false })
const csosn = (group: string, codes: readonly string[], segments: readonly IcmsSegment[], opts: { requiresRet?: boolean; nonContributor?: boolean } = {}): IcmsGroupSpec =>
  ({ group, side: 'CSOSN', codes, segments, requiresRet: opts.requiresRet === true, nonContributor: opts.nonContributor === true })

/** ST com o FCP-ST só se > 0 — o mesmo trecho no 10, 30, 70, 201, 202 e 203. */
const ST_REQUIRED: readonly IcmsSegment[] = [seg('ST', ST), seg('FCPST', FCPST, 'fcpst')]
/** ST do 90 e do 900: o bloco inteiro só se vBCST ou vICMSST > 0. */
const ST_IF_ANY: readonly IcmsSegment[] = [seg('ST', ST, 'st'), seg('FCPST', FCPST, 'st', 'fcpst')]

/**
 * A TABELA (ficha §5.2). A L4 fica vazia de propósito: o 30 foi para a L3, junto do 10 e do 201 a 203, e o número não é reusado para não
 * renumerar o levantamento da NFE.E7.P1.T2.
 */
export const ICMS_LINES: readonly IcmsLine[] = [
  { line: 'L1', groups: [cst('ICMS00', ['00'], [seg('BC', BC), seg('FCP', FCP_00, 'fcp')])] },
  { line: 'L2', groups: [cst('ICMS20', ['20'], [seg('BC', BC_REDUCED), seg('FCP', FCP, 'fcp')])] },
  { line: 'L3', groups: [
    cst('ICMS10', ['10'], [seg('BC', BC), seg('FCP', FCP, 'fcp'), ...ST_REQUIRED]),
    cst('ICMS30', ['30'], ST_REQUIRED),
    csosn('ICMSSN201', ['201'], [...ST_REQUIRED, seg('CRED', CRED)]),
    csosn('ICMSSN202', ['202', '203'], ST_REQUIRED),
  ] },
  { line: 'L4', groups: [] },
  { line: 'L5', groups: [cst('ICMS70', ['70'], [seg('BC', BC_REDUCED), seg('FCP', FCP, 'fcp'), ...ST_REQUIRED])] },
  { line: 'L6', groups: [
    cst('ICMS90', ['90'], [seg('BC', BC_OPEN, 'bc'), seg('DIF', DIF, 'bc', 'dif'), seg('BC', BC_CLOSE, 'bc'), seg('FCP', FCP, 'bc', 'fcp'), ...ST_IF_ANY]),
    csosn('ICMSSN900', ['900'], [seg('BC', BC_OPEN, 'bc'), seg('BC', BC_CLOSE, 'bc'), ...ST_IF_ANY, seg('CRED', CRED, 'cred')]),
  ] },
  { line: 'L7', groups: [cst('ICMS40', ['40', '41', '50'], []), csosn('ICMSSN102', ['102', '103', '300', '400'], [], { nonContributor: true })] },
  { line: 'L8', groups: [csosn('ICMSSN101', ['101'], [seg('CRED', CRED)])] },
  { line: 'L9', groups: [cst('ICMS51', ['51'], [seg('BC', BC_DEFERRED), seg('FCP', FCP, 'fcp')])] },
  { line: 'L10', groups: [cst('ICMS60', ['60'], [seg('RET', RET)], true), csosn('ICMSSN500', ['500'], [seg('RET', RET)], { requiresRet: true, nonContributor: true })] },
]

/** 1 e 4 escrevem CSOSN; 2 e 3 escrevem CST (RF-NFE-96). CRT fora do domínio = `null` (quem recusa o CRT é o campo dele). */
export const icmsSideOf = (crt: unknown): IcmsSide | null => (crt === '1' || crt === '4' ? 'CSOSN' : crt === '2' || crt === '3' ? 'CST' : null)

export type IcmsLookup =
  | { ok: true; line: string; spec: IcmsGroupSpec }
  /** `empty` = sem código; `no-regime` = CRT fora do domínio; `other-side` = código do outro regime; `unknown` = fora da tabela. */
  | { ok: false; reason: 'empty' | 'no-regime' | 'other-side' | 'unknown'; side: IcmsSide | null }

const INDEX: ReadonlyMap<string, { line: string; spec: IcmsGroupSpec }> = new Map(
  ICMS_LINES.flatMap(l => l.groups.flatMap(spec => spec.codes.map(code => [`${spec.side}|${code}`, { line: l.line, spec }] as const))))

/** A linha e o grupo do código, no lado que o CRT manda. Nunca tenta o outro lado. */
export function icmsGroupOf(crt: unknown, code: unknown): IcmsLookup {
  const side = icmsSideOf(crt)
  if (code === null || code === undefined || code === '') return { ok: false, reason: 'empty', side }
  if (side === null) return { ok: false, reason: 'no-regime', side }
  if (typeof code !== 'string') return { ok: false, reason: 'unknown', side }
  const found = INDEX.get(`${side}|${code}`)
  if (found) return { ok: true, line: found.line, spec: found.spec }
  return { ok: false, reason: INDEX.has(`${side === 'CST' ? 'CSOSN' : 'CST'}|${code}`) ? 'other-side' : 'unknown', side }
}
