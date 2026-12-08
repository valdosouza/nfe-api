/**
 * NFE.E7.P3.T1 (mudança 1 da ficha `ficha-nfe-e7-p3-crt3-pis-cofins.md`, §5.2; RF-NFE-112) — o grupo de PIS e o de COFINS saem do CST pela
 * tabela, com o que o faturamento registrou, na ordem do leiaute, e passam no XSD local; as recusas saem com o campo e o motivo literais.
 * Os casos são os do vetor `projetos/fiscal-api/SUBJECT/VETORES_TESTE/nfe-pis-cofins-grupos.json` do Vault (PCG-001 a PCG-008, PCG-010 e
 * PCG-R01 a PCG-R06), copiados aqui com o id; o PCG-009 (os totais da nota de CRT 3) está em `nfe-crt3.test.ts`. O grupo não depende do
 * CRT: aqui a nota inteira é a de CRT 1 do fixture.
 */
import fs from 'fs'
import path from 'path'
import { attrOf, elementsOf, parseXml, type XmlNode } from 'fiscal-api'
import { validateMessage } from '../authority/xsd'
import { buildNfeXml, type NfeInput, type NfePisCofinsInput } from '../nfe/nfe-builder'
import { PIS_COFINS_LINES, pisCofinsGroupXml, pisCofinsLineOf } from '../nfe/pis-cofins-groups'
import { saleInput, saleItem, saleKey, signNfe } from './nfe-fixtures'

jest.setTimeout(120_000)

const KEY = saleKey()
/** O escritor sozinho, com um coletor que só anota o campo e o motivo cru. */
const group = (kind: 'PIS' | 'COFINS', v: NfePisCofinsInput) => {
  const fields: string[] = []
  const sink = {
    fail: (field: string, message: string): '' => { fields.push(`${field}: ${message}`); return '' },
    try: (field: string, fn: () => string): string => { try { return fn() } catch (e: any) { fields.push(`${field}: ${e.reason ?? e.message}`); return '' } },
  }
  const out = pisCofinsGroupXml(sink, `det[10].${kind.toLowerCase()}`, kind, v)
  return { ...out, fields }
}
/** A nota inteira (CRT 1) com o PIS e a COFINS do 1º item trocados — a recusa é a do `Writer` de verdade. */
const note = (pis: NfePisCofinsInput, cofins: NfePisCofinsInput): NfeInput => saleInput({ items: [saleItem(0, { pis, cofins }), saleItem(1)] })
const fieldsOf = (input: NfeInput): string[] => {
  try { buildNfeXml(input, KEY) } catch (e: any) { return e.statusCode === 422 ? (e.fields ?? []).map((f: any) => `${f.field}: ${f.message}`) : [`NÃO TIPADO: ${e.message}`] }
  return []
}
const row = (CST: string, vBC: string | null, pAliq: string | null, value: string | null): NfePisCofinsInput => ({ CST, vBC, pAliq, value })
const NT07 = row('07', '0.00', '0.00', '0.00')

describe('NFE.E7.P3.T1 — a tabela de PIS e COFINS cobre o que o XSD enumera (RF-NFE-112)', () => {
  const xsd = parseXml(fs.readFileSync(path.resolve(__dirname, '..', '..', 'acervo', 'xsd', 'PL_010h_v1.03', 'NFe', 'leiauteNFe_v4.00.xsd'), 'utf8'))
  const local = (e: XmlNode): string => e.localName ?? e.nodeName
  const named = (scope: XmlNode, name: string): XmlNode[] => elementsOf(scope, false).filter(e => local(e) === 'element' && attrOf(e, 'name') === name)
  /** Os CST que o XSD enumera no grupo (`PISAliq`, `COFINSOutr`…). */
  const enumerated = (groupName: string): string[] => {
    const found = named(xsd, groupName)
    expect([groupName, found.length]).toEqual([groupName, 1])
    const cst = named(found[0], 'CST')
    expect([groupName, cst.length]).toEqual([groupName, 1])
    return elementsOf(cst[0], false).filter(e => local(e) === 'enumeration').map(e => attrOf(e, 'value') as string)
  }

  it.each(PIS_COFINS_LINES.map(l => [l.form, l] as const))('os CST da linha %s são exatamente os do grupo no XSD, no PIS e na COFINS', (form, line) => {
    expect(enumerated(`PIS${form}`)).toEqual(line.codes)
    expect(enumerated(`COFINS${form}`)).toEqual(line.codes)
  })

  it('cada CST aparece uma vez; as quatro formas; o que cada uma leva', () => {
    const all = PIS_COFINS_LINES.flatMap(l => l.codes)
    expect(new Set(all).size).toBe(all.length)
    expect(PIS_COFINS_LINES.map(l => [l.form, l.values])).toEqual([['Aliq', 'required'], ['Qtde', 'refused'], ['NT', 'none'], ['Outr', 'zeroIfAbsent']])
    expect(['01', '02', '03', '04', '09', '49', '99'].map(c => pisCofinsLineOf(c)?.form)).toEqual(['Aliq', 'Aliq', 'Qtde', 'NT', 'NT', 'Outr', 'Outr'])
  })

  it('fora da tabela: CST que nenhum grupo enumera (10, 48, 57, 68, 76, 97), vazio e o que não é texto', () => {
    for (const cst of ['10', '48', '57', '59', '68', '69', '76', '97', '00', '1', '001', '', null, undefined, 7, 1]) expect([cst, pisCofinsLineOf(cst)]).toEqual([cst, null])
  })
})

describe('NFE.E7.P3.T1 — os casos do vetor nfe-pis-cofins-grupos.json: o grupo, as tags na ordem do leiaute, o XSD local', () => {
  const cases: [id: string, pis: NfePisCofinsInput, cofins: NfePisCofinsInput, pisXml: string, cofinsXml: string, cents: [number, number]][] = [
    ['PCG-001 (CST 01, os valores da NF-e de CRT 3 do ERP Desktop autorizada em 18/11/2026)', row('01', '26900.00', '0.65', '174.85'), row('01', '26900.00', '3.00', '807.00'),
      '<PIS><PISAliq><CST>01</CST><vBC>26900.00</vBC><pPIS>0.65</pPIS><vPIS>174.85</vPIS></PISAliq></PIS>',
      '<COFINS><COFINSAliq><CST>01</CST><vBC>26900.00</vBC><pCOFINS>3.00</pCOFINS><vCOFINS>807.00</vCOFINS></COFINSAliq></COFINS>', [17485, 80700]],
    ['PCG-002 (CST 01 não cumulativo)', row('01', '100.00', '1.65', '1.65'), row('01', '100.00', '7.60', '7.60'),
      '<PIS><PISAliq><CST>01</CST><vBC>100.00</vBC><pPIS>1.65</pPIS><vPIS>1.65</vPIS></PISAliq></PIS>',
      '<COFINS><COFINSAliq><CST>01</CST><vBC>100.00</vBC><pCOFINS>7.60</pCOFINS><vCOFINS>7.60</vCOFINS></COFINSAliq></COFINS>', [165, 760]],
    ['PCG-003 (CST 02, alíquota diferenciada)', row('02', '100.00', '2.10', '2.10'), row('02', '100.00', '9.90', '9.90'),
      '<PIS><PISAliq><CST>02</CST><vBC>100.00</vBC><pPIS>2.10</pPIS><vPIS>2.10</vPIS></PISAliq></PIS>',
      '<COFINS><COFINSAliq><CST>02</CST><vBC>100.00</vBC><pCOFINS>9.90</pCOFINS><vCOFINS>9.90</vCOFINS></COFINSAliq></COFINS>', [210, 990]],
    ['PCG-004 (CST 01 com tudo zero: 2027, RF-NFE-92)', row('01', '0.00', '0.00', '0.00'), row('01', '0.00', '0.00', '0.00'),
      '<PIS><PISAliq><CST>01</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISAliq></PIS>',
      '<COFINS><COFINSAliq><CST>01</CST><vBC>0.00</vBC><pCOFINS>0.00</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSAliq></COFINS>', [0, 0]],
    ['PCG-005 (CST 06 com a base registrada e valor zero: só o CST)', row('06', '100.00', '0.00', '0.00'), row('06', '100.00', '0.00', '0.00'),
      '<PIS><PISNT><CST>06</CST></PISNT></PIS>', '<COFINS><COFINSNT><CST>06</CST></COFINSNT></COFINS>', [0, 0]],
    ['PCG-006 (CST 07 com tudo zero: o caso do Simples de hoje)', NT07, NT07,
      '<PIS><PISNT><CST>07</CST></PISNT></PIS>', '<COFINS><COFINSNT><CST>07</CST></COFINSNT></COFINS>', [0, 0]],
    ['PCG-007 (CST 49 com zeros)', row('49', '0.00', '0.00', '0.00'), row('49', '0.00', '0.00', '0.00'),
      '<PIS><PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>',
      '<COFINS><COFINSOutr><CST>49</CST><vBC>0.00</vBC><pCOFINS>0.00</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>', [0, 0]],
    ['PCG-008 (CST 99 sobre o valor)', row('99', '100.00', '1.65', '1.65'), row('99', '100.00', '7.60', '7.60'),
      '<PIS><PISOutr><CST>99</CST><vBC>100.00</vBC><pPIS>1.65</pPIS><vPIS>1.65</vPIS></PISOutr></PIS>',
      '<COFINS><COFINSOutr><CST>99</CST><vBC>100.00</vBC><pCOFINS>7.60</pCOFINS><vCOFINS>7.60</vCOFINS></COFINSOutr></COFINS>', [165, 760]],
    ['PCG-010 (alíquota com quatro casas: 0.6500 sai 0.65 e 1.6525 sai 1.6525)', row('01', '100.00', '0.6500', '0.65'), row('01', '100.00', '1.6525', '1.65'),
      '<PIS><PISAliq><CST>01</CST><vBC>100.00</vBC><pPIS>0.65</pPIS><vPIS>0.65</vPIS></PISAliq></PIS>',
      '<COFINS><COFINSAliq><CST>01</CST><vBC>100.00</vBC><pCOFINS>1.6525</pCOFINS><vCOFINS>1.65</vCOFINS></COFINSAliq></COFINS>', [65, 165]],
  ]

  it.each(cases)('%s → o grupo exato, o valor em centavos e nenhuma recusa', (_id, pis, cofins, pisXml, cofinsXml, cents) => {
    expect(group('PIS', pis)).toEqual({ xml: pisXml, cents: cents[0], fields: [] })
    expect(group('COFINS', cofins)).toEqual({ xml: cofinsXml, cents: cents[1], fields: [] })
  })

  it.each(cases)('%s → dentro da NF-e inteira, assinada, passa no XSD; os totais são a soma e o vNF não muda', async (_id, pis, cofins, pisXml, cofinsXml, cents) => {
    const built = buildNfeXml(note(pis, cofins), KEY)
    expect(built.xml).toContain(`</ICMS>${pisXml}${cofinsXml}</imposto>`)
    const money = (c: number): string => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`
    expect(built.xml).toContain(`<vPIS>${money(cents[0])}</vPIS><vCOFINS>${money(cents[1])}</vCOFINS><vOutro>0.00</vOutro><vNF>4000.00</vNF>`)
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })
})

describe('NFE.E7.P3.T1 — as recusas antes do fisco, com o campo e o motivo literais (pelo builder)', () => {
  const refusals: [id: string, bad: NfePisCofinsInput, pisLine: string, cofinsLine: string][] = [
    ['PCG-R01 (CST 03: por quantidade)', row('03', '0.00', '0.50', '5.00'),
      'det[10].pis.CST: CST 03 (por quantidade) — fora-do-primeiro-release', 'det[10].cofins.CST: CST 03 (por quantidade) — fora-do-primeiro-release'],
    ['PCG-R02 (CST 01 com a base vazia)', row('01', null, '1.65', '1.65'),
      'det[10].pis.vBC: Campo obrigatório vazio', 'det[10].cofins.vBC: Campo obrigatório vazio'],
    ['PCG-R03 (CST 06 com valor: o grupo NT não leva valor — S1)', row('06', '100.00', '1.65', '1.65'),
      'det[10].pis.value: CST 06 não leva valor de PIS (grupo PISNT)', 'det[10].cofins.value: CST 06 não leva valor de COFINS (grupo COFINSNT)'],
    ['PCG-R04 (CST 99 com valor e base zero: por quantidade)', row('99', '0.00', '0.50', '5.00'),
      'det[10].pis.value: PIS por quantidade — fora-do-primeiro-release', 'det[10].cofins.value: COFINS por quantidade — fora-do-primeiro-release'],
    ['PCG-R05 (CST 10: fora do domínio do leiaute)', row('10', '0.00', '0.00', '0.00'),
      'det[10].pis.CST: CST 10 — fora-do-primeiro-release', 'det[10].cofins.CST: CST 10 — fora-do-primeiro-release'],
    ['PCG-R06 (CST 01 com valor e base zero: por quantidade)', row('01', '0.00', '1.65', '1.65'),
      'det[10].pis.value: PIS por quantidade — fora-do-primeiro-release', 'det[10].cofins.value: COFINS por quantidade — fora-do-primeiro-release'],
  ]

  it.each(refusals)('%s → a nota é recusada com UMA linha, no PIS e na COFINS', (_id, bad, pisLine, cofinsLine) => {
    expect(fieldsOf(note(bad, NT07))).toEqual([pisLine])
    expect(fieldsOf(note(NT07, bad))).toEqual([cofinsLine])
    expect(fieldsOf(note(bad, bad))).toEqual([pisLine, cofinsLine])
  })

  it('o grupo recusado não devolve XML nem valor (nunca XML incompleto)', () => {
    for (const [, bad] of refusals) {
      const out = group('PIS', bad)
      expect([out.xml, out.cents, out.fields.length]).toEqual(['', 0, 1])
    }
  })

  it('CST 01 e 02: os três valores são obrigatórios — cada um vazio é uma linha; vazio não vira zero', () => {
    expect(fieldsOf(note({ CST: '01' }, NT07))).toEqual(['det[10].pis.vBC: Campo obrigatório vazio', 'det[10].pis.pAliq: Campo obrigatório vazio', 'det[10].pis.value: Campo obrigatório vazio'])
    expect(fieldsOf(note(NT07, row('02', '100.00', null, '7.60')))).toEqual(['det[10].cofins.pAliq: Campo obrigatório vazio'])
    expect(fieldsOf(note(row('02', '100.00', '1.65', null), NT07))).toEqual(['det[10].pis.value: Campo obrigatório vazio'])
    expect(fieldsOf(note(row('01', '', '', ''), NT07))).toHaveLength(3)
  })

  it('formato fora do tipo é recusado pelo campo, nunca arredondado: fração de centavo, negativo, alíquota com 5 casas ou 4 dígitos', () => {
    expect(fieldsOf(note(row('01', '100.00', '1.65', '1.655'), NT07))).toEqual(['det[10].pis.value: Valor inválido (casas-demais: valor monetário com mais de 2 casas)'])
    expect(fieldsOf(note(row('01', '100.005', '1.65', '1.65'), NT07))).toEqual(['det[10].pis.vBC: Valor inválido (casas-demais: valor monetário com mais de 2 casas)'])
    expect(fieldsOf(note(row('01', '-100.00', '1.65', '1.65'), NT07))).toEqual(['det[10].pis.vBC: Valor inválido (negativo: valor monetário negativo)'])
    expect(fieldsOf(note(row('01', '100.00', '1.65432', '1.65'), NT07))).toEqual(['det[10].pis.pAliq: Valor inválido (casas-demais: mais de 4 casas decimais)'])
    expect(fieldsOf(note(row('99', '100.00', '1000', '1.65'), NT07))).toEqual(['det[10].pis.pAliq: Valor inválido (grande-demais: mais de 3 dígitos inteiros)'])
    expect(fieldsOf(note(row('01', '100.00', '1,65', '1.65'), NT07))).toEqual(['det[10].pis.pAliq: Valor inválido (nao-decimal: esperado dígitos com ponto decimal)'])
    expect(fieldsOf(note(row('01', '100.00', '1.65', 'abc'), NT07))).toEqual(['det[10].pis.value: Valor inválido (nao-decimal: esperado dígitos com ponto decimal)'])
  })

  it('CST 04 a 09: a base e a alíquota registradas são ignoradas (S1); valor diferente de zero ou ilegível é recusado, nunca some calado', () => {
    for (const cst of ['04', '05', '06', '07', '08', '09']) {
      expect(group('PIS', row(cst, '100.00', '1.65', '0.00'))).toEqual({ xml: `<PIS><PISNT><CST>${cst}</CST></PISNT></PIS>`, cents: 0, fields: [] })
      expect(group('COFINS', row(cst, '100.00', '7.60', null)).xml).toBe(`<COFINS><COFINSNT><CST>${cst}</CST></COFINSNT></COFINS>`)
      expect(group('PIS', { CST: cst }).fields).toEqual([])
      expect(group('PIS', row(cst, '0.00', '0.00', '0.01')).fields).toEqual([`det[10].pis.value: CST ${cst} não leva valor de PIS (grupo PISNT)`])
      expect(group('PIS', row(cst, null, null, 'abc')).fields).toEqual([`det[10].pis.value: CST ${cst} não leva valor de PIS (grupo PISNT)`])
    }
  })

  it('gates (L3/A2): CST 04 a 09 com valor NEGATIVO também é recusado — só o ausente e o zero legível passam', () => {
    for (const value of ['-1.00', '-0.01', '-1']) {
      expect(group('PIS', row('07', '0.00', '0.00', value)).fields).toEqual(['det[10].pis.value: CST 07 não leva valor de PIS (grupo PISNT)'])
      expect(fieldsOf(note(NT07, row('06', '100.00', '7.60', value)))).toEqual(['det[10].cofins.value: CST 06 não leva valor de COFINS (grupo COFINSNT)'])
    }
    for (const value of ['-0.00', '0', '0.000000', '', null]) expect([value, group('PIS', row('07', '0.00', '0.00', value)).fields]).toEqual([value, []])
  })

  it('gates (L5): a recusa do "por quantidade" não esconde os outros campos do grupo — a lista sai inteira, uma linha por campo', () => {
    expect(fieldsOf(note(row('01', '0', null, '1.65'), NT07))).toEqual(['det[10].pis.value: PIS por quantidade — fora-do-primeiro-release', 'det[10].pis.pAliq: Campo obrigatório vazio'])
    expect(fieldsOf(note(row('99', '0.00', 'abc', '5.00'), NT07))).toEqual([
      'det[10].pis.value: PIS por quantidade — fora-do-primeiro-release', 'det[10].pis.pAliq: Valor inválido (nao-decimal: esperado dígitos com ponto decimal)',
    ])
    const out = group('PIS', row('01', '0', null, '1.65'))
    expect([out.xml, out.cents, out.fields.length]).toEqual(['', 0, 2])
  })

  it('gates (L2): um objeto hostil no lugar do CST é recusado pelo campo, nunca vira erro sem tipo', () => {
    const hostile = [{ toString() { throw new Error('boom') } }, Object.create(null), Symbol('cst'), 7, ['0', '1'], true]
    for (const cst of hostile) {
      const out = group('PIS', { CST: cst as any, vBC: '100.00', pAliq: '1.65', value: '1.65' })
      expect(out).toEqual({ xml: '', cents: 0, fields: ['det[10].pis.CST: CST fora da forma (texto de dois dígitos)'] })
    }
    // texto fora da tabela segue com a mensagem de sempre, cortada em dois caracteres
    expect(group('PIS', row('1000', '0.00', '0.00', '0.00')).fields).toEqual(['det[10].pis.CST: CST 10 — fora-do-primeiro-release'])
  })

  it('por quantidade: valor com base zero — no Outr a base ausente conta como zero; no Aliq a base ausente é campo vazio', () => {
    expect(group('COFINS', row('99', null, '0.50', '5.00')).fields).toEqual(['det[10].cofins.value: COFINS por quantidade — fora-do-primeiro-release'])
    expect(group('PIS', row('49', '0.000000', '0.50', '0.01')).fields).toEqual(['det[10].pis.value: PIS por quantidade — fora-do-primeiro-release'])
    expect(group('PIS', row('02', null, '0.50', '5.00')).fields).toEqual(['det[10].pis.vBC: vazio'])
    // valor zero com base zero e alíquota registrada não é por quantidade: sai com zeros
    expect(group('PIS', row('01', '0.00', '1.65', '0.00'))).toEqual({ xml: '<PIS><PISAliq><CST>01</CST><vBC>0.00</vBC><pPIS>1.65</pPIS><vPIS>0.00</vPIS></PISAliq></PIS>', cents: 0, fields: [] })
    // a nfe-api não confere valor = base × alíquota: copia o registrado
    expect(group('PIS', row('01', '100.00', '1.65', '99.99')).xml).toContain('<vPIS>99.99</vPIS>')
  })

  it('Outr: o que o registro não traz sai zero (como antes do passo); o CST vazio é campo obrigatório', () => {
    expect(group('PIS', { CST: '99' })).toEqual({ xml: '<PIS><PISOutr><CST>99</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>', cents: 0, fields: [] })
    for (const cst of [null, '']) expect(group('COFINS', { CST: cst as any }).fields).toEqual(['det[10].cofins.CST: Campo obrigatório vazio'])
  })

  it('cada campo do registro é lido UMA vez: o que foi conferido é o que foi escrito', () => {
    for (const cst of ['01', '06', '99']) {
      const reads = { CST: 0, vBC: 0, pAliq: 0, value: 0 }
      const v = {
        get CST() { reads.CST++; return cst }, get vBC() { reads.vBC++; return reads.vBC === 1 ? '100.00' : '0.00' },
        get pAliq() { reads.pAliq++; return '1.65' }, get value() { reads.value++; return reads.value === 1 ? '0.00' : '5.00' },
      }
      const out = group('PIS', v)
      expect(out.fields).toEqual([])
      expect(out.cents).toBe(0)
      for (const n of Object.values(reads)) expect(n).toBeLessThanOrEqual(1)
    }
  })
})
