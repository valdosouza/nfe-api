/**
 * NFE.E7.P3.T1 (mudanças 2 e 3 da ficha `ficha-nfe-e7-p3-crt3-pis-cofins.md`, §5.3 e §5.4) — a NF-e de emitente do regime normal (CRT 3):
 * o CRT no emitente, o ICMS por CST e o PIS/COFINS com alíquota; a venda que o fisco rejeitaria sem o grupo de IBS/CBS do regime regular
 * (rej. 1115 — `NFE-API#11`, RF-CAL-10) e a operação que pede o `ICMSUFDest` (rej. 694 — `NFE-API#5`, RF-NFE-105) recusadas antes do fisco.
 * Datas FIXAS, nunca o relógio. O caso PCG-009 é o do vetor `nfe-pis-cofins-grupos.json` do Vault.
 */
import { validateMessage } from '../authority/xsd'
import { numberItems } from '../nfe/item-numbering'
import { buildNfeXml, IBSCBS_REGULAR_FROM, IBSCBS_REGULAR_ORIGIN_FROM, ICMS_UF_DEST_EXEMPT_CFOP, ICMS_UF_DEST_EXEMPT_CST, type NfeInput, type NfeItemInput } from '../nfe/nfe-builder'
import { crt3Item, crt3Return, crt3Sale, saleInput, saleItem, saleKey, signNfe, simplesFor } from './nfe-fixtures'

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
    expect(fieldsOf(crt3Return('2026-11-24', ORIGIN_2026, interstate))).toEqual([])
  })

  it('o Simples (CRT 1) fica fora da regra: a mesma operação com itens de CSOSN 102 não é recusada', () => {
    const csosn = { orig: '0', code: '102' }
    const input = saleInput({ ...interstate, items: [saleItem(0, { CFOP: '6108', icms: csosn }), saleItem(1, { CFOP: '6108', icms: csosn })] })
    expect(fieldsOf({ input, key: saleKey() })).toEqual([])
  })

  it('a venda de CRT 3 recusada pelo grupo de IBS/CBS também mostra o que pede o ICMSUFDest: a lista vem inteira', () => {
    expect(fieldsOf(crt3Sale('2026-11-24', interstate, [crt3Item(0, { CFOP: '6108' }), crt3Item(1, { CFOP: '6922' })]))).toEqual([NO_GROUP, UF_DEST(10)])
  })
})
