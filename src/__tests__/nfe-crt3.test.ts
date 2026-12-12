/**
 * NFE.E7.P3.T1 (mudanças 2 e 3 da ficha `ficha-nfe-e7-p3-crt3-pis-cofins.md`, §5.3 e §5.4) — a NF-e de emitente do regime normal (CRT 3):
 * o CRT no emitente, o ICMS por CST e o PIS/COFINS com alíquota; a venda que o fisco rejeitaria sem o grupo de IBS/CBS do regime regular
 * (rej. 1115 — `NFE-API#11`, RF-CAL-10) e a operação que pede o `ICMSUFDest` (rej. 694 — `NFE-API#5`, RF-NFE-105) recusadas antes do fisco.
 * Datas FIXAS, nunca o relógio. O caso PCG-009 é o do vetor `nfe-pis-cofins-grupos.json` do Vault.
 */
import { validateMessage } from '../authority/xsd'
import { numberItems } from '../nfe/item-numbering'
import { assertLayer1, validateCandidate, type Layer1Context, type Layer1Violation } from '../nfe/layer1'
import { buildNfeXml, IBSCBS_REGULAR_FROM, IBSCBS_REGULAR_ORIGIN_FROM, ICMS_UF_DEST_EXEMPT_CFOP, ICMS_UF_DEST_EXEMPT_CST, type NfeInput, type NfeItemInput } from '../nfe/nfe-builder'
import { ALNUM_CNPJ, crt3Item, crt3Return, crt3Sale, saleInput, saleItem, saleKey, SETES_CNPJ, signNfe, simplesFor, supplierKey, supplierReturnInput } from './nfe-fixtures'

jest.setTimeout(120_000)

const fieldsOf = (s: { input: NfeInput; key: string }): string[] => {
  try { buildNfeXml(s.input, s.key) } catch (e: any) { return e.statusCode === 422 ? (e.fields ?? []).map((f: any) => `${f.field}: ${f.message}`) : [`NÃO TIPADO: ${e.message}`] }
  return []
}
const one = (xml: string, tag: string): string | null => { const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml); return m ? m[1] : null }
const NO_GROUP = 'emit.CRT: Regime 3 sem o grupo de IBS/CBS do regime regular (rej. 1115) — fora-do-primeiro-release'
const UF_DEST = (id: number): string => `det[${id}].icmsUfDest: Interestadual a consumidor final não contribuinte pede o ICMSUFDest (rej. 694) — fora-do-primeiro-release`
const NT07 = { pis: { CST: '07' }, cofins: { CST: '07' } }
const ORIGIN_2026 = saleKey()                                              // AAMM 2611
const ORIGIN_2027 = saleKey({ emissionDate: '2027-01-10' })                // AAMM 2701
const ORIGIN_2612 = saleKey({ emissionDate: '2026-12-10' })                // AAMM 2612 — a última origem que fica fora da regra

describe('NFE.E7.P3 — a venda de CRT 3 anterior a 01/07/2026 monta inteira (PCG-009)', () => {
  const sale = crt3Sale('2026-06-15')

  it('PCG-009: CRT 3 no emitente, ICMS00, PISAliq e COFINSAliq nos dois itens; vPIS 3.75 e vCOFINS 17.50; assinada, passa no XSD', async () => {
    const built = buildNfeXml(sale.input, sale.key)
    expect(one(built.xml, 'CRT')).toBe('3')
    expect(built.xml).toContain('<ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS></ICMS00></ICMS>'
      + '<PIS><PISAliq><CST>01</CST><vBC>100.00</vBC><pPIS>1.65</pPIS><vPIS>1.65</vPIS></PISAliq></PIS>'
      + '<COFINS><COFINSAliq><CST>01</CST><vBC>100.00</vBC><pCOFINS>7.60</pCOFINS><vCOFINS>7.60</vCOFINS></COFINSAliq></COFINS></imposto>')
    expect(built.xml).toContain('<PIS><PISAliq><CST>02</CST><vBC>100.00</vBC><pPIS>2.10</pPIS><vPIS>2.10</vPIS></PISAliq></PIS>'
      + '<COFINS><COFINSAliq><CST>02</CST><vBC>100.00</vBC><pCOFINS>9.90</pCOFINS><vCOFINS>9.90</vCOFINS></COFINSAliq></COFINS></imposto>')
    expect(built.xml).toContain('<ICMSTot><vBC>200.00</vBC><vICMS>24.00</vICMS>')
    expect(built.xml).toContain('<vPIS>3.75</vPIS><vCOFINS>17.50</vCOFINS><vOutro>0.00</vOutro><vNF>200.00</vNF>')
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('PCG-009: o vNF é o mesmo da nota com PIS/COFINS de CST 07 — PIS e COFINS próprios não entram no vNF (RF-NFE-28)', () => {
    const taxed = buildNfeXml(sale.input, sale.key).xml
    const exempt = crt3Sale('2026-06-15', {}, [crt3Item(0, NT07), crt3Item(1, NT07)])
    const plain = buildNfeXml(exempt.input, exempt.key).xml
    expect([one(taxed, 'vNF'), one(plain, 'vNF')]).toEqual(['200.00', '200.00'])
    expect(plain).toContain('<vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS>')
  })

  it('a nota de CRT 3 não leva o grupo de IBS/CBS, o total de IBS/CBS, o `cAtivSN` nem os dizeres do Simples', () => {
    const xml = buildNfeXml(sale.input, sale.key).xml
    for (const absent of ['IBSCBS', 'cAtivSN', 'gTribSN', 'SIMPLES NACIONAL', 'CSOSN', 'ICMSUFDest']) expect([absent, xml.includes(absent)]).toEqual([absent, false])
    expect(xml).toContain('<infCpl>Pedido 5001</infCpl>')
  })

  it('o CSOSN numa nota de CRT 3 é recusa de regime (RF-NFE-96), e só ela', () => {
    expect(fieldsOf(crt3Sale('2026-06-15', {}, [crt3Item(0, { icms: { orig: '0', code: '102' } }), crt3Item(1)])))
      .toEqual(['det[10].icms.code: Código 102 não é do regime do emitente (CRT 3 usa CST) — codigo-icms-fora-do-regime'])
  })
})

describe('NFE.E7.P3 — a nota de CRT 3 que o fisco rejeitaria sem o grupo de IBS/CBS é recusada com UMA linha (NFE-API#11, rej. 1115)', () => {
  it('a data da regra é 01/07/2026: no dia 30/06 a venda monta; de 01/07 em diante é recusada', () => {
    expect(IBSCBS_REGULAR_FROM).toBe('2026-07-01')
    expect(fieldsOf(crt3Sale('2026-06-30'))).toEqual([])
    expect(fieldsOf(crt3Sale('2026-07-01'))).toEqual([NO_GROUP])
  })

  it.each(['2026-11-24', '2027-01-15'])('a venda de %s é recusada só pela linha do grupo — uma linha, não uma por item', date => {
    expect(fieldsOf(crt3Sale(date))).toEqual([NO_GROUP])
  })

  it('a recusa do grupo convive com outro campo ruim: a lista vem inteira', () => {
    expect(fieldsOf(crt3Sale('2026-11-24', { natOp: '' }))).toEqual(['ide.natOp: Campo obrigatório vazio', NO_GROUP])
  })

  it('em 2027 o item de CRT 3 não leva o grupo do Simples; dado do Simples na entrada é recusado', () => {
    const s = crt3Sale('2027-01-15', {}, [crt3Item(0, { simples: simplesFor(0) }), crt3Item(1, { simples: null })])
    expect(fieldsOf(s)).toEqual([NO_GROUP, 'det[10].simples: IBS/CBS do Simples em nota de emitente do regime normal'])
  })

  it('em 2026 o dado do Simples numa nota de CRT 3 segue recusado pela regra de antes de 2027 (RF-NFE-69)', () => {
    const s = crt3Sale('2026-06-15', {}, [crt3Item(0, { simples: simplesFor(0) }), crt3Item(1)])
    expect(fieldsOf(s)).toEqual(['det[10].simples: IBS/CBS do Simples não vai em nota anterior a 01/01/2027 (RF-NFE-69)'])
  })

  it('CRT 2 e CRT 4 seguem recusados como antes (são do NFE.E7.P2)', () => {
    const base = saleInput()
    const regime = (crt: string): string[] => fieldsOf({ input: saleInput({ emit: { ...base.emit, CRT: crt } }), key: saleKey() })
    expect(regime('4')).toEqual(['emit.CRT: Regime 4 — fora-do-primeiro-release'])
    expect(regime('2')).toEqual(['emit.CRT: Regime 2 — fora-do-primeiro-release',
      ...[10, 30].map(id => `det[${id}].icms.code: Código 101 não é do regime do emitente (CRT 2 usa CST) — codigo-icms-fora-do-regime`)])
    expect(regime('5')).toEqual(['emit.CRT: Valor fora do domínio do leiaute', 'emit.CRT: Regime 5 — fora-do-primeiro-release'])
  })

  it('o CRT é lido uma vez para decidir e escrever: um acessor que muda de valor não escreve um CRT e decide por outro', () => {
    const flip = (first: string, later: string, items: NfeItemInput[], date: string) => {
      const s = crt3Sale(date, {}, items)
      let reads = 0
      const emit = { ...s.input.emit }
      Object.defineProperty(emit, 'CRT', { enumerable: true, get: () => (++reads <= 2 ? first : later) })   // 1ª leitura: a forma da entrada; 2ª: a do builder
      return { input: { ...s.input, emit }, key: s.key }
    }
    // escrito como CRT 1 (itens de CSOSN): nenhuma leitura posterior vira "3"
    const asSimples = flip('1', '3', [saleItem(0), saleItem(1)], '2026-11-24')
    asSimples.input.erpTotalCents = 400000
    asSimples.input.payments = [{ tPag: '01', cents: 400000 }]
    expect(one(buildNfeXml(asSimples.input, asSimples.key).xml, 'CRT')).toBe('1')
    // decidido como CRT 3: a recusa do grupo sai, mesmo que leituras posteriores digam "1"
    expect(fieldsOf(flip('3', '1', [crt3Item(0), crt3Item(1)], '2026-11-24'))).toEqual([NO_GROUP])
  })
})

describe('NFE.E7.P3 — a devolução de CRT 3 (S5): de nota anterior a 2027 sai sem o grupo; de nota de 2027 em diante é recusada', () => {
  it.each(['2026-11-24', '2027-01-15'])('devolução de %s com origem de 2026 (AAMM 2611): monta, sem grupo de IBS/CBS, assinada, passa no XSD', async date => {
    const s = crt3Return(date, ORIGIN_2026)
    expect(ORIGIN_2026.slice(2, 6)).toBe('2611')
    const built = buildNfeXml(s.input, s.key)
    expect([one(built.xml, 'CRT'), one(built.xml, 'finNFe'), one(built.xml, 'tpNF')]).toEqual(['3', '4', '0'])
    expect(built.xml).toContain(`<DFeReferenciado><chaveAcesso>${ORIGIN_2026}</chaveAcesso><nItem>1</nItem></DFeReferenciado>`)
    expect(built.xml).toContain('<PIS><PISOutr><CST>50</CST><vBC>1000.00</vBC><pPIS>1.65</pPIS><vPIS>16.50</vPIS></PISOutr></PIS>')
    expect(built.xml).toContain('<vPIS>16.50</vPIS><vCOFINS>76.00</vCOFINS><vOutro>0.00</vOutro><vNF>2500.00</vNF>')
    expect(built.xml.includes('IBSCBS')).toBe(false)
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('devolução de 15/02/2027 com origem de 2027 (AAMM 2701): só a linha do grupo', () => {
    expect([IBSCBS_REGULAR_ORIGIN_FROM, ORIGIN_2027.slice(2, 6)]).toEqual(['2701', '2701'])
    expect(fieldsOf(crt3Return('2027-02-15', ORIGIN_2027))).toEqual([NO_GROUP])
  })

  it('gate (A4): a fronteira da chave de origem no builder — 12/2026 monta; 01/2027 é recusada', () => {
    expect([ORIGIN_2612.slice(2, 6), fieldsOf(crt3Return('2027-02-15', ORIGIN_2612))]).toEqual(['2612', []])
    expect(fieldsOf(crt3Return('2027-02-15', ORIGIN_2027))).toEqual([NO_GROUP])
  })

  it('basta UM item referenciar nota de 2027 para a devolução ser recusada; a linha sai uma vez', () => {
    const s = crt3Return('2027-02-15', ORIGIN_2026)
    s.input.items = [s.input.items[0], { ...s.input.items[1], origin: { accessKey: ORIGIN_2027, numbered: s.input.items[1].origin!.numbered } }]
    expect(fieldsOf(s)).toEqual([NO_GROUP])
  })

  it('devolução de 15/01/2027 de origem de 2026 com dado do Simples num item: só a recusa do dado do Simples', () => {
    const s = crt3Return('2027-01-15', ORIGIN_2026)
    s.input.items = [{ ...s.input.items[0], simples: simplesFor(0) }, s.input.items[1]]
    expect(fieldsOf(s)).toEqual(['det[1].simples: IBS/CBS do Simples em nota de emitente do regime normal'])
  })

  it('chave de origem fora da forma: a recusa é a do item, sem a linha do grupo por engano', () => {
    const s = crt3Return('2026-11-24', ORIGIN_2026)
    s.input.items = [{ ...s.input.items[0], origin: { accessKey: 'x'.repeat(44), numbered: s.input.items[0].origin!.numbered } }, s.input.items[1]]
    expect(fieldsOf(s)).toEqual(['det[1].origin: Valor inválido (texto-invalido: chave da nota de origem fora da forma)'])
  })

  // NFE.E8.P1: a trava olha também a chave DIGITADA no cabeçalho (`refNFe`) e aceita o CNPJ alfanumérico.
  const typed = (date: string, refNFe: string): { input: NfeInput; key: string } => {
    const s = crt3Return(date, ORIGIN_2026)
    return { ...s, input: { ...s.input, refNFe, items: s.input.items.map(it => ({ ...it, origin: null })) } }
  }
  /** A devolução a fornecedor de CRT 3 (nota de SAÍDA, CFOP 5202) com a chave digitada do fornecedor de CNPJ alfanumérico. */
  const toSupplier = (date: string, refNFe: string): { input: NfeInput; key: string } => {
    const s = typed(date, refNFe)
    return { ...s, input: { ...s.input, tpNF: '1', dest: { ...supplierReturnInput().dest, CNPJ: ALNUM_CNPJ }, items: s.input.items.map(it => ({ ...it, CFOP: '5202' })) } }
  }

  it('NFE.E8.P1: devolução de ENTRADA de CRT 3 com o refNFe de 2027 do nosso CNPJ → só a linha do grupo; de 12/2026 monta', () => {
    expect(fieldsOf(typed('2027-02-15', ORIGIN_2027))).toEqual([NO_GROUP])
    expect(fieldsOf(typed('2027-02-15', ORIGIN_2612))).toEqual([])
  })

  it('NFE.E8.P1: devolução de SAÍDA de CRT 3 com o refNFe alfanumérico de 2027 do destinatário → só a linha do grupo; de 2026 monta e passa no XSD', async () => {
    expect(fieldsOf(toSupplier('2027-02-15', supplierKey({ cnpj: ALNUM_CNPJ, emissionDate: '2027-01-10' })))).toEqual([NO_GROUP])
    const s2026 = toSupplier('2027-02-15', supplierKey({ cnpj: ALNUM_CNPJ, emissionDate: '2026-12-10' }))
    expect(fieldsOf(s2026)).toEqual([])
    expect(await validateMessage('NFe', signNfe(buildNfeXml(s2026.input, s2026.key)))).toEqual({ ok: true })
  })

  it('gate socrático: a entrada que não é devolução de CRT 3 (finNFe 1, tpNF 0) cai na mesma trava da venda, de 01/07/2026 em diante', () => {
    const entry3 = (date: string): { input: NfeInput; key: string } => {
      const s = crt3Sale(date)
      return { ...s, input: { ...s.input, tpNF: '0', natOp: 'Outra entrada de mercadoria', items: s.input.items.map(it => ({ ...it, CFOP: '1949' })) } }
    }
    expect(fieldsOf(entry3('2026-07-01'))).toEqual([NO_GROUP])
    expect(fieldsOf(entry3('2026-06-30'))).toEqual([])
  })
})

describe('NFE.E7.P3 — a operação que pede o ICMSUFDest é recusada por item (NFE-API#5, RF-NFE-105, rej. 694)', () => {
  const person = { CPF: '52998224725', xNome: 'Fulano de Tal', indIEDest: '9', ender: { ...saleInput().dest.ender, cMun: '3550308', xMun: 'São Paulo', UF: 'SP', CEP: '01001000' } }
  const interstate = { idDest: '2' as const, indFinal: '1' as const, dest: person }
  const three = numberItems([10, 30, 50]).items
  const isento = { orig: '0', code: '40' }

  it('as listas da regra: CFOP 6552, 6922 e 6929; CST 40 e 41', () => {
    expect([ICMS_UF_DEST_EXEMPT_CFOP, ICMS_UF_DEST_EXEMPT_CST]).toEqual([['6552', '6922', '6929'], ['40', '41']])
  })

  it('interestadual a consumidor final não contribuinte, três itens: só o item de CST 00 fora dos CFOP da exceção é recusado', () => {
    const items = [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6108', icms: isento }), crt3Item(0, { numbered: three[2], CFOP: '6922' })]
    expect(fieldsOf(crt3Sale('2026-06-15', interstate, items))).toEqual([UF_DEST(10)])
  })

  it('uma linha por item que pede o grupo; CST 41 e os CFOP 6552 e 6929 também ficam fora', () => {
    expect(fieldsOf(crt3Sale('2026-06-15', interstate, [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6108' })]))).toEqual([UF_DEST(10), UF_DEST(30)])
    const out = [crt3Item(0, { CFOP: '6552' }), crt3Item(1, { CFOP: '6929' }), crt3Item(0, { numbered: three[2], CFOP: '6108', icms: { orig: '0', code: '41' } })]
    expect(fieldsOf(crt3Sale('2026-06-15', interstate, out))).toEqual([])
  })

  it('só com os itens da exceção a nota monta e passa no XSD — sem ICMSUFDest', async () => {
    const s = crt3Sale('2026-06-15', interstate, [crt3Item(0, { CFOP: '6108', icms: isento }), crt3Item(1, { CFOP: '6922' })])
    const built = buildNfeXml(s.input, s.key)
    expect([one(built.xml, 'idDest'), one(built.xml, 'indFinal'), one(built.xml, 'indIEDest')]).toEqual(['2', '1', '9'])
    expect(built.xml.includes('ICMSUFDest')).toBe(false)
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('fora da condição da nota não há recusa: interna, a contribuinte, sem consumidor final (a contribuinte)', () => {
    const cfop = [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6108' })]
    expect(fieldsOf(crt3Sale('2026-06-15', { ...interstate, idDest: '1' }, cfop))).toEqual([])
    expect(fieldsOf(crt3Sale('2026-06-15', { idDest: '2', indFinal: '1' }, cfop))).toEqual([])                       // destinatário contribuinte (indIEDest 1)
    expect(fieldsOf(crt3Sale('2026-06-15', { idDest: '2', indFinal: '0' }, cfop))).toEqual([])
    // não contribuinte sem consumidor final: a recusa é a da rej. 696, não a do ICMSUFDest
    expect(fieldsOf(crt3Sale('2026-06-15', { ...interstate, indFinal: '0' }, cfop))).toEqual(['ide.indFinal: Destinatário não contribuinte exige consumidor final (rej. 696)'])
  })

  it('a devolução (nota de entrada) fica fora: tpNF 0', () => {
    // NFE.E8.P1: a nota que não é venda confere o CFOP com o destino (rej. 733) — a devolução interestadual leva o CFOP 2201.
    const s = crt3Return('2026-11-24', ORIGIN_2026, interstate)
    s.input.items = s.input.items.map(it => ({ ...it, CFOP: '2201' }))
    expect(fieldsOf(s)).toEqual([])
  })

  it('o Simples (CRT 1) fica fora da regra: a mesma operação com itens de CSOSN 102 não é recusada', () => {
    const csosn = { orig: '0', code: '102' }
    const input = saleInput({ ...interstate, items: [saleItem(0, { CFOP: '6108', icms: csosn }), saleItem(1, { CFOP: '6108', icms: csosn })] })
    expect(fieldsOf({ input, key: saleKey() })).toEqual([])
  })

  it('gate (L7): o CRT 2 na mesma operação sai com a linha do regime e a do ICMSUFDest de cada item (a lista inteira)', () => {
    const s = crt3Sale('2026-06-15', interstate, [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6108' })])
    s.input.emit = { ...s.input.emit, CRT: '2' }
    expect(fieldsOf(s)).toEqual(['emit.CRT: Regime 2 — fora-do-primeiro-release', UF_DEST(10), UF_DEST(30)])
  })

  it('gates (L1/A1): o que decide as duas recusas é lido UMA vez — com um acessor que muda de valor, ou o builder recusa, ou a nota montada não tem o que a camada 1 recusaria', async () => {
    /** Cópia do objeto com um campo que devolve `first` nas `k` primeiras leituras e `later` depois. */
    const flipping = <T extends object>(o: T, name: keyof T, first: unknown, later: unknown, k: number): T => {
      let reads = 0
      const copy = { ...o }
      Object.defineProperty(copy, name, { enumerable: true, get: () => (reads++ < k ? first : later) })
      return copy
    }
    const CTX: Layer1Context = { environment: 'H', emitterUf: 'PR', emitterCnpj: SETES_CNPJ, authorizerUf: 'PR', now: new Date('2026-06-15T12:00:00-03:00'), erpTotalCents: 20000, csrtRequired: true }
    const dirty: string[] = []
    let builtCount = 0, refusedCount = 0
    /** Monta; se montou, a R15 da camada 1 sobre o XML tem de estar calada (o que foi conferido é o que foi escrito). */
    const check = async (label: string, s: { input: NfeInput; key: string }): Promise<void> => {
      let xml: string
      try { xml = buildNfeXml(s.input, s.key).xml } catch (e: any) { expect([label, e.statusCode]).toEqual([label, 422]); refusedCount++; return }
      builtCount++
      const r15 = (await validateCandidate(xml, CTX)).filter(v => v.rule === 'R15').map(v => `${v.rejection} ${v.field}`)
      if (r15.length) dirty.push(`${label}: ${r15.join(', ')}`)
    }
    const items6108 = (): NfeItemInput[] => [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6108' })]
    for (let k = 0; k <= 10; k++) {
      // a chave da nota de origem: 12/2026 ↔ 01/2027 (rej. 1115 na devolução)
      for (const [a, b] of [[ORIGIN_2612, ORIGIN_2027], [ORIGIN_2027, ORIGIN_2612]]) {
        const s = crt3Return('2027-02-15', ORIGIN_2612)
        s.input.items = s.input.items.map(it => ({ ...it, origin: flipping(it.origin!, 'accessKey', a, b, k) }))
        await check(`origem ${a.slice(2, 6)}→${b.slice(2, 6)} k=${k}`, s)
      }
      // o CFOP do item: isento (6922) ↔ não isento (6108) (rej. 694)
      for (const [a, b] of [['6922', '6108'], ['6108', '6922']]) {
        await check(`CFOP ${a}→${b} k=${k}`, crt3Sale('2026-06-15', interstate, items6108().map(it => flipping(it, 'CFOP', a, b, k))))
      }
      // o cabeçalho que faz a condição da 694
      for (const [name, a, b] of [['tpNF', '0', '1'], ['tpNF', '1', '0'], ['idDest', '1', '2'], ['idDest', '2', '1'], ['indFinal', '0', '1'], ['indFinal', '1', '0']] as const) {
        const s = crt3Sale('2026-06-15', interstate, items6108())
        await check(`${name} ${a}→${b} k=${k}`, { input: flipping(s.input, name, a, b, k), key: s.key })
      }
      // a finalidade, que escolhe entre a regra da venda e a da devolução (rej. 1115)
      for (const [a, b] of [['1', '4'], ['4', '1']]) {
        const s = crt3Sale('2026-11-24')
        await check(`finNFe ${a}→${b} k=${k}`, { input: flipping(s.input, 'finNFe', a, b, k), key: s.key })
      }
    }
    expect(dirty).toEqual([])
    // a sonda não passa vazia: houve nota montada (lida do lado bom) e nota recusada (lida do lado ruim)
    expect([builtCount > 0, refusedCount > 0]).toEqual([true, true])
  })

  it('a venda de CRT 3 recusada pelo grupo de IBS/CBS também mostra o que pede o ICMSUFDest: a lista vem inteira', () => {
    expect(fieldsOf(crt3Sale('2026-11-24', interstate, [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6922' })]))).toEqual([NO_GROUP, UF_DEST(10)])
  })
})

describe('NFE.E7.P3 — a camada 1 sobre a nota de CRT 3 (R4 aceita o regime; R15 espelha as duas recusas no XML)', () => {
  /** O relógio da nota de junho (a R2 recusa `dhEmi` com mais de 30 dias: a venda de CRT 3 anterior a 01/07/2026 só existe em teste). */
  const JUNE: Layer1Context = { environment: 'H', emitterUf: 'PR', emitterCnpj: SETES_CNPJ, authorizerUf: 'PR', now: new Date('2026-06-15T12:00:00-03:00'), erpTotalCents: 20000, csrtRequired: true }
  const june = (items?: NfeItemInput[]): string => { const s = crt3Sale('2026-06-15', {}, items); return buildNfeXml(s.input, s.key).xml }
  const swap = (xml: string, from: string, to: string): string => {
    expect(xml.split(from).length - 1).toBe(1)
    return xml.replace(from, to)
  }
  /** A nota de junho virada, NO XML, em interestadual a consumidor final não contribuinte (o builder a recusaria: o segundo olhar lê o XML). */
  const toNonContributor = (xml: string): string => swap(swap(swap(xml, '<idDest>1</idDest>', '<idDest>2</idDest>'), '<indFinal>0</indFinal>', '<indFinal>1</indFinal>'), '<indIEDest>1</indIEDest>', '<indIEDest>9</indIEDest>')
  const of = (v: Layer1Violation[], rule: string): Layer1Violation[] => v.filter(x => x.rule === rule)
  const NO_UF_DEST = 'Interestadual a consumidor final não contribuinte: item sem o ICMSUFDest'
  const RF15 = ['RF-CAL-10', 'RF-NFE-105', 'RF-NFE-96']
  const ufDest = (n: number) => ({ rule: 'R15', rf: RF15, rejection: 694, field: `det[${n}]/imposto/ICMSUFDest`, message: NO_UF_DEST })
  const ibscbs = (n: number) => ({ rule: 'R15', rf: RF15, rejection: 1115, field: `det[${n}]/imposto/IBSCBS`, message: 'Emitente do regime normal (CRT 3): item sem o grupo de IBS/CBS' })

  it('(a) a venda de CRT 3 de 15/06/2026 do builder passa nas 15 regras, e assertLayer1 não lança', async () => {
    expect(await validateCandidate(june(), JUNE)).toEqual([])
    await expect(assertLayer1(june(), JUNE)).resolves.toBeUndefined()
  })

  it('a fronteira da data no XML: 30/06/2026 passa; 01/07/2026 acende a R15 (1115) nos dois itens', async () => {
    // a data é trocada NO XML (o builder recusa a venda de julho): a chave segue a de junho, e em julho o R1 acusa o mês — a asserção é da R15
    const at = (date: string): Promise<Layer1Violation[]> => validateCandidate(june().split('2026-06-15T').join(`${date}T`), { ...JUNE, now: new Date(`${date}T12:00:00-03:00`) })
    expect(await at('2026-06-30')).toEqual([])
    expect(of(await at('2026-07-01'), 'R15')).toEqual([ibscbs(1), ibscbs(2)])
    expect(of(await at('2026-12-31'), 'R15')).toEqual([ibscbs(1), ibscbs(2)])
  })

  it('gate (A4): a devolução de CRT 3 que o builder monta (S5) passa nas 15 regras — em 2026 e em 2027, com origem de 11 e de 12/2026', async () => {
    for (const [date, origin] of [['2026-11-24', ORIGIN_2026], ['2027-01-15', ORIGIN_2026], ['2027-01-15', ORIGIN_2612]] as const) {
      const s = crt3Return(date, origin)
      const v = await validateCandidate(buildNfeXml(s.input, s.key).xml, { ...JUNE, now: new Date(`${date}T09:05:00-03:00`), erpTotalCents: 250000 })
      expect([date, origin.slice(2, 6), v]).toEqual([date, origin.slice(2, 6), []])
    }
  })

  it('(c) a nota de junho como interestadual a consumidor final não contribuinte: 694 por item, nenhuma 1115', async () => {
    const v = await validateCandidate(toNonContributor(june()), JUNE)
    expect(of(v, 'R15')).toEqual([ufDest(1), ufDest(2)])
    expect(v.filter(x => x.rejection === 1115)).toEqual([])
  })

  it('fora da condição da nota a 694 não acende: falta um dos três (idDest, indFinal, indIEDest)', async () => {
    const xml = june()
    const two = [
      swap(swap(xml, '<indFinal>0</indFinal>', '<indFinal>1</indFinal>'), '<indIEDest>1</indIEDest>', '<indIEDest>9</indIEDest>'),     // interna
      swap(swap(xml, '<idDest>1</idDest>', '<idDest>2</idDest>'), '<indIEDest>1</indIEDest>', '<indIEDest>9</indIEDest>'),             // sem consumidor final
      swap(swap(xml, '<idDest>1</idDest>', '<idDest>2</idDest>'), '<indFinal>0</indFinal>', '<indFinal>1</indFinal>'),                 // a contribuinte
    ]
    for (const x of two) expect(of(await validateCandidate(x, JUNE), 'R15')).toEqual([])
    // nota de entrada (tpNF 0) na mesma condição: fora
    expect(of(await validateCandidate(swap(toNonContributor(xml), '<tpNF>1</tpNF>', '<tpNF>0</tpNF>'), JUNE), 'R15')).toEqual([])
  })

  it('o item de CST 40 ou 41, o de CFOP 6552, 6922 ou 6929 e o que TRAZ o ICMSUFDest ficam fora; os outros acendem', async () => {
    for (const code of ICMS_UF_DEST_EXEMPT_CST) {
      const xml = toNonContributor(june([crt3Item(0, { icms: { orig: '0', code } }), crt3Item(1)]))
      expect([code, of(await validateCandidate(xml, { ...JUNE, erpTotalCents: 20000 }), 'R15')]).toEqual([code, [ufDest(2)]])
    }
    for (const cfop of ICMS_UF_DEST_EXEMPT_CFOP) {
      const xml = toNonContributor(june([crt3Item(0), crt3Item(1, { CFOP: cfop })]))
      expect([cfop, of(await validateCandidate(xml, JUNE), 'R15')]).toEqual([cfop, [ufDest(1)]])
    }
    // CST 50 (suspensão) e CFOP vizinho não são exceção
    const others = toNonContributor(june([crt3Item(0, { icms: { orig: '0', code: '50' } }), crt3Item(1, { CFOP: '6923' })]))
    expect(of(await validateCandidate(others, JUNE), 'R15')).toEqual([ufDest(1), ufDest(2)])
    // o item 1 com o grupo no XML (só a forma: o conteúdo é do NFE.E7.P6): não acende
    const withGroup = swap(toNonContributor(june()), '</COFINS></imposto></det><det nItem="2">', '</COFINS><ICMSUFDest><vBCUFDest>100.00</vBCUFDest></ICMSUFDest></imposto></det><det nItem="2">')
    expect(of(await validateCandidate(withGroup, JUNE), 'R15')).toEqual([ufDest(2)])
  })

  it('o Simples (CRT 1) na mesma operação não acende a R15; o CRT 2 acende a 694 (e o R4, que o tira do perfil)', async () => {
    const base = toNonContributor(june())
    expect(of(await validateCandidate(swap(base, '<CRT>3</CRT>', '<CRT>1</CRT>'), JUNE), 'R15')).toEqual([])
    const v2 = await validateCandidate(swap(base, '<CRT>3</CRT>', '<CRT>2</CRT>'), JUNE)
    expect([of(v2, 'R15'), of(v2, 'R4').map(x => x.field)]).toEqual([[ufDest(1), ufDest(2)], ['emit/CRT']])
  })

  it('as duas juntas: a venda de 24/11/2026 de CRT 3, interestadual a não contribuinte, sai com a 1115 e a 694 de cada item', async () => {
    const s = saleInput()
    const xml = toNonContributor(swap(buildNfeXml(s, saleKey()).xml, '<CRT>1</CRT>', '<CRT>3</CRT>'))
    const v = of(await validateCandidate(xml, { ...JUNE, now: new Date('2026-11-24T10:20:00-03:00'), erpTotalCents: 400000 }), 'R15')
    expect(v.map(x => [x.rejection, x.field])).toEqual([
      [1115, 'det[1]/imposto/IBSCBS'], [1115, 'det[2]/imposto/IBSCBS'], [694, 'det[1]/imposto/ICMSUFDest'], [694, 'det[2]/imposto/ICMSUFDest'],
      [591, 'det[1]/imposto/ICMS'], [591, 'det[2]/imposto/ICMS'],                             // a venda é a do Simples (CSOSN) com o CRT trocado
    ])
  })
})
