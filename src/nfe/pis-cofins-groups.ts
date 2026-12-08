/**
 * GRUPOS DE PIS E DE COFINS DA NF-e 4.00 POR UMA TABELA (NFE.E7.P3.T1 — ficha `projetos/nfe-api/SUBJECT/NFE_SEFAZ/ficha-nfe-e7-p3-crt3-pis-cofins.md`
 * §5.2; RF-NFE-112; leiaute PL_010h). Um dado só diz, para cada CST, o grupo do XML e o que ele leva; a mesma tabela serve ao PIS e à COFINS
 * (os dois têm os mesmos CST e a mesma forma no leiaute). Fora desta tabela não há `if` por CST.
 *
 * O grupo sai do CST, nunca do CRT: nenhuma regra de validação do fisco liga os dois (RF-NFE-112).
 *
 * A nfe-api NÃO calcula imposto (D-NE248, D-F10): cada campo é o que o faturamento registrou; não se confere valor = base × alíquota (o
 * fisco também não confere); zero é aceito (RF-NFE-92: em 2027 o PIS e a COFINS saem zerados). O que falta é recusa, nunca conta.
 *
 * Fora da tabela: o cálculo POR QUANTIDADE (`PISQtde`/`COFINSQtde`, CST 03; e o CST de `Aliq` ou de `Outr` com valor e base zero) — o
 * faturamento não grava a quantidade (S3 da ficha) —; e `PISST`/`COFINSST`, sem coluna nem produtor na web.
 */
import { xmlElement, xmlGroup } from 'fiscal-api'
import { OUT_OF_FIRST_RELEASE } from './errors'
import { dec0302a04, dec1302, FormatError, parseDecimal, toCents } from './formats'
import type { IcmsRefusalSink } from './icms-groups'

export type PisCofinsKind = 'PIS' | 'COFINS'

/** O sufixo do grupo no leiaute: `PISAliq`, `PISQtde`, `PISNT`, `PISOutr` (e os de COFINS). */
export type PisCofinsForm = 'Aliq' | 'Qtde' | 'NT' | 'Outr'

/**
 * O que o grupo leva além do CST: `required` = base, alíquota e valor, os três obrigatórios (1-1 no leiaute), do registrado; `zeroIfAbsent`
 * = os mesmos três, e o que o registro não traz sai zero; `none` = só o CST (valor registrado maior que zero é recusa, nunca some calado —
 * S1 da ficha); `refused` = o grupo não é escrito (por quantidade — S3).
 */
export type PisCofinsValues = 'required' | 'zeroIfAbsent' | 'none' | 'refused'

export interface PisCofinsLine { readonly form: PisCofinsForm; readonly codes: readonly string[]; readonly values: PisCofinsValues }

/** A TABELA (ficha §5.2). Os CST de cada linha são os que o XSD enumera no grupo — o `Outr` não é a faixa corrida 49 a 99. */
export const PIS_COFINS_LINES: readonly PisCofinsLine[] = [
  { form: 'Aliq', codes: ['01', '02'], values: 'required' },
  { form: 'Qtde', codes: ['03'], values: 'refused' },
  { form: 'NT', codes: ['04', '05', '06', '07', '08', '09'], values: 'none' },
  { form: 'Outr', codes: ['49', '50', '51', '52', '53', '54', '55', '56', '60', '61', '62', '63', '64', '65', '66', '67', '70', '71', '72', '73', '74', '75', '98', '99'], values: 'zeroIfAbsent' },
]

const INDEX: ReadonlyMap<string, PisCofinsLine> = new Map(PIS_COFINS_LINES.flatMap(line => line.codes.map(code => [code, line] as const)))

/** A linha do CST; `null` = fora da tabela (CST que nenhum grupo do leiaute enumera, ou que não é texto). */
export const pisCofinsLineOf = (cst: unknown): PisCofinsLine | null => (typeof cst === 'string' ? INDEX.get(cst) ?? null : null)

/** O PIS ou a COFINS do item como o builder o recebe: o CST e o registrado pelo faturamento, em texto decimal. */
export interface NfePisCofinsInput {
  CST: string | null
  /**
   * Base, alíquota e valor. Nos CST 01 e 02 (`…Aliq`) os três são obrigatórios; nos 49 a 99 (`…Outr`) ausente = zero; nos 04 a 09 (`…NT`)
   * não vão ao XML (a base registrada é normal; valor diferente de zero é recusa).
   */
  vBC?: string | null; pAliq?: string | null; value?: string | null
}

/** Legível e maior que zero / legível e zero: o ilegível não é nenhum dos dois (o campo o recusa ao ser escrito). */
const sign = (text: unknown): 'positive' | 'zero' | 'other' => {
  try { const d = parseDecimal(text); return d.units > 0n ? 'positive' : d.units === 0n ? 'zero' : 'other' } catch (e) { if (e instanceof FormatError) return 'other'; throw e }
}
/** Valor registrado diferente de zero; o negativo e o ilegível contam como "tem valor" (são recusados, nunca somem calados). */
const hasValue = (text: unknown): boolean => text !== null && text !== undefined && text !== '' && sign(text) !== 'zero'

const NOTHING = { xml: '', cents: 0 } as const

/**
 * O grupo `PIS` ou `COFINS` do item (o filho de `imposto`), pela tabela, e o valor escrito em centavos (o `vPIS`/`vCOFINS` do total é a
 * soma disto — D-NE27). `path` = o prefixo da recusa (`det[10].pis`). Recusas (na lista de quem chama; o grupo recusado não devolve XML):
 * CST vazio, fora da tabela ou por quantidade (`<path>.CST`); campo obrigatório vazio ou fora do tipo (`<path>.vBC`, `.pAliq`, `.value`);
 * valor num CST que não leva valor e valor com base zero, a assinatura do cálculo por quantidade (`<path>.value`).
 */
export function pisCofinsGroupXml(sink: IcmsRefusalSink, path: string, kind: PisCofinsKind, v: NfePisCofinsInput): { xml: string; cents: number } {
  const cst = v.CST                                                          // cada campo lido UMA vez: conferir e escrever leem a mesma coisa
  if (cst === null || cst === undefined || cst === '') { sink.fail(`${path}.CST`, 'Campo obrigatório vazio'); return NOTHING }
  const line = pisCofinsLineOf(cst)
  // o texto do CST só entra na mensagem quando É texto (um objeto hostil no lugar dele não pode virar erro sem tipo)
  if (!line) { sink.fail(`${path}.CST`, typeof cst === 'string' ? `CST ${cst.slice(0, 2)} — ${OUT_OF_FIRST_RELEASE}` : 'CST fora da forma (texto de dois dígitos)'); return NOTHING }
  if (line.values === 'refused') { sink.fail(`${path}.CST`, `CST ${cst} (por quantidade) — ${OUT_OF_FIRST_RELEASE}`); return NOTHING }
  const group = `${kind}${line.form}`
  if (line.values === 'none') {
    if (hasValue(v.value)) { sink.fail(`${path}.value`, `CST ${cst} não leva valor de ${kind} (grupo ${group})`); return NOTHING }
    return { xml: xmlGroup(kind, xmlGroup(group, xmlElement('CST', cst))), cents: 0 }
  }
  const absentIsZero = line.values === 'zeroIfAbsent'
  const base = absentIsZero ? v.vBC ?? '0' : v.vBC, rate = absentIsZero ? v.pAliq ?? '0' : v.pAliq, value = absentIsZero ? v.value ?? '0' : v.value
  // Valor com base zero = o cálculo por quantidade do faturamento (base zero, alíquota = valor por unidade): nenhum grupo daqui o leva.
  // A recusa não encerra a conferência: os outros campos do grupo são conferidos do mesmo jeito — a lista sai inteira.
  const byQuantity = sign(value) === 'positive' && sign(base) === 'zero'
  if (byQuantity) sink.fail(`${path}.value`, `${kind} por quantidade — ${OUT_OF_FIRST_RELEASE}`)
  let cents = 0
  const fields = [
    sink.try(`${path}.vBC`, () => xmlElement('vBC', dec1302(toCents(base)))),
    sink.try(`${path}.pAliq`, () => xmlElement(`p${kind}`, dec0302a04(rate))),
    byQuantity ? '' : sink.try(`${path}.value`, () => { cents = toCents(value); return xmlElement(`v${kind}`, dec1302(cents)) }),
  ]
  if (fields.includes('')) return NOTHING                                   // campo recusado: nunca XML incompleto
  return { xml: xmlGroup(kind, xmlGroup(group, xmlElement('CST', cst) + fields.join(''))), cents }
}
