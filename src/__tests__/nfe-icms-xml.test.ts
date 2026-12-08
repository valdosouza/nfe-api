/**
 * NFE.E7.P4.T1 (mudança 3 da ficha) — o grupo de ICMS de cada CST e de cada CSOSN sai pela tabela, com as tags na ordem do leiaute, e passa
 * no XSD local; as recusas saem com o caminho e o motivo. Os casos são os do vetor `projetos/fiscal-api/SUBJECT/VETORES_TESTE/nfe-icms-grupos.json`
 * do Vault (ICG-001 a ICG-008 e ICG-R01 a ICG-R06), copiados aqui com o id. O lado CST se prova aqui pelo escritor do grupo; a nota inteira
 * de CRT 3 está em `nfe-crt3.test.ts` (NFE.E7.P3) e a de CRT 2 segue recusada até o NFE.E7.P2.
 */
import { validateMessage } from '../authority/xsd'
import { icmsGroupXml, type NfeIcmsInput } from '../nfe/icms-groups'
import { buildNfeXml, type NfeInput, type NfeItemInput } from '../nfe/nfe-builder'
import { returnKey, returnSaleInput, saleInput, saleItem, saleKey, signNfe } from './nfe-fixtures'

jest.setTimeout(120_000)

const KEY = saleKey()
const group = (crt: string, icms: NfeIcmsInput) => {
  const fields: string[] = []
  const sink = {
    fail: (field: string, message: string): '' => { fields.push(`${field}: ${message}`); return '' },
    try: (field: string, fn: () => string): string => { try { return fn() } catch (e: any) { fields.push(`${field}: ${e.reason ?? e.message}`); return '' } },
  }
  const out = icmsGroupXml(sink, 'det[10]', crt, icms)
  return { xml: out.xml, written: out.written, fields }
}
const ZERO = { vBC: 0, vICMS: 0, vBCST: 0, vST: 0, vFCP: 0, vFCPST: 0 }

/** O grupo dentro de uma NF-e inteira e assinada (o XSD não liga o CRT ao grupo): a venda de base com o `ICMS` do 1º item trocado. */
const inXsd = async (groupXml: string) => {
  const built = buildNfeXml(saleInput(), KEY)
  const swapped = built.xml.replace(/<ICMS>.*?<\/ICMS>/, `<ICMS>${groupXml}</ICMS>`)
  expect(swapped).toContain(`<ICMS>${groupXml}</ICMS><PIS>`)
  return validateMessage('NFe', signNfe({ xml: swapped, id: built.id }))
}

// Os blocos de entrada, com os números da ficha §6 item 0 (item de vProd 100,00).
const BC = { modBC: '3', vBC: '100.00', pICMS: '12.00', vICMS: '12.00' }
const ST = { modBCST: '4', vBCST: '140.00', pICMSST: '18.00', vICMSST: '13.20' }
const FCP = { vBCFCP: '100.00', pFCP: '2.00', vFCP: '2.00' }
const FCPST = { vBCFCPST: '140.00', pFCPST: '2.00', vFCPST: '2.80' }
const RET = { vBCSTRet: '140.00', pST: '18.00', vICMSSTRet: '25.20' }
const ST_XML = '<modBCST>4</modBCST><vBCST>140.00</vBCST><pICMSST>18.00</pICMSST><vICMSST>13.20</vICMSST>'
const FCPST_XML = '<vBCFCPST>140.00</vBCFCPST><pFCPST>2.00</pFCPST><vFCPST>2.80</vFCPST>'

describe('NFE.E7.P4.T1 — os casos do vetor nfe-icms-grupos.json: o grupo, as tags na ordem do leiaute, o XSD local', () => {
  const cases: [id: string, crt: string, icms: NfeIcmsInput, xml: string][] = [
    ['ICG-001 (L1, CST 00)', '3', { orig: '0', code: '00', ...BC },
      '<ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS></ICMS00>'],
    ['ICG-002 (L2, CST 20: pRedBC = redução da base — NFE-API#3)', '3', { orig: '0', code: '20', modBC: '3', pRedBC: '33.33', pDif: '0.00', vBC: '66.67', pICMS: '12.00', vICMS: '8.00' },
      '<ICMS20><orig>0</orig><CST>20</CST><modBC>3</modBC><pRedBC>33.33</pRedBC><vBC>66.67</vBC><pICMS>12.00</pICMS><vICMS>8.00</vICMS></ICMS20>'],
    ['ICG-003 (L3, CSOSN 201)', '1', { orig: '0', code: '201', ...ST, pMVAST: null, pRedBCST: null, pCredSN: '2.50', vCredICMSSN: '2.50' },
      `<ICMSSN201><orig>0</orig><CSOSN>201</CSOSN>${ST_XML}<pCredSN>2.50</pCredSN><vCredICMSSN>2.50</vCredICMSSN></ICMSSN201>`],
    ['ICG-004 (L6, CSOSN 900 com alíquota 4)', '1', { orig: '0', code: '900', modBC: '3', vBC: '100.00', pICMS: '4.00', vICMS: '4.00' },
      '<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN><modBC>3</modBC><vBC>100.00</vBC><pICMS>4.00</pICMS><vICMS>4.00</vICMS></ICMSSN900>'],
    ['ICG-005 (L6, CSOSN 900 com alíquota 0: só orig e CSOSN)', '1', { orig: '0', code: '900', modBC: '3', vBC: '0.00', pICMS: '0.00', vICMS: '0.00' },
      '<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN></ICMSSN900>'],
    ['ICG-006 (L6, CST 90: pRedBC 10.00 e pDif 33.33 — NFE-API#3)', '3',
      { orig: '0', code: '90', modBC: '3', pRedBC: '10.00', pDif: '33.33', vBC: '90.00', pICMS: '12.00', vICMSOp: '10.80', vICMSDif: '3.60', vICMS: '7.20' },
      '<ICMS90><orig>0</orig><CST>90</CST><modBC>3</modBC><vBC>90.00</vBC><pRedBC>10.00</pRedBC><pICMS>12.00</pICMS><vICMSOp>10.80</vICMSOp><pDif>33.33</pDif><vICMSDif>3.60</vICMSDif><vICMS>7.20</vICMS></ICMS90>'],
    ['ICG-007 (L9, CST 51 com diferimento total)', '3', { orig: '0', code: '51', modBC: '3', vBC: '100.00', pICMS: '12.00', vICMSOp: '12.00', pDif: '100.00', vICMSDif: '12.00', vICMS: '0.00' },
      '<ICMS51><orig>0</orig><CST>51</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMSOp>12.00</vICMSOp><pDif>100.00</pDif><vICMSDif>12.00</vICMSDif><vICMS>0.00</vICMS></ICMS51>'],
    ['ICG-008 (L10, CSOSN 500 com o ST retido gravado)', '1', { orig: '0', code: '500', ...RET },
      '<ICMSSN500><orig>0</orig><CSOSN>500</CSOSN><vBCSTRet>140.00</vBCSTRet><pST>18.00</pST><vICMSSTRet>25.20</vICMSSTRet></ICMSSN500>'],
  ]

  it.each(cases)('%s', async (_id, crt, icms, xml) => {
    const out = group(crt, icms)
    expect(out.fields).toEqual([])
    expect(out.xml).toBe(xml)
    expect(await inXsd(out.xml)).toEqual({ ok: true })
  })
})

describe('NFE.E7.P4.T1 — as outras linhas da tabela, com todos os blocos', () => {
  const cases: [id: string, crt: string, icms: NfeIcmsInput, xml: string][] = [
    ['L1 — CST 00 com FCP (sem vBCFCP no leiaute)', '3', { orig: '1', code: '00', ...BC, ...FCP },
      '<ICMS00><orig>1</orig><CST>00</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS><pFCP>2.00</pFCP><vFCP>2.00</vFCP></ICMS00>'],
    ['L3 — CST 10 com BC, FCP, ST (MVA e redução) e FCP-ST', '3', { orig: '0', code: '10', ...BC, ...FCP, ...ST, pMVAST: '40.00', pRedBCST: '5.00', ...FCPST },
      `<ICMS10><orig>0</orig><CST>10</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS><vBCFCP>100.00</vBCFCP><pFCP>2.00</pFCP><vFCP>2.00</vFCP>`
      + `<modBCST>4</modBCST><pMVAST>40.00</pMVAST><pRedBCST>5.00</pRedBCST><vBCST>140.00</vBCST><pICMSST>18.00</pICMSST><vICMSST>13.20</vICMSST>${FCPST_XML}</ICMS10>`],
    ['L3 — CST 30: só o ST', '3', { orig: '0', code: '30', ...ST }, `<ICMS30><orig>0</orig><CST>30</CST>${ST_XML}</ICMS30>`],
    ['L3 — CSOSN 202 com FCP-ST', '1', { orig: '0', code: '202', ...ST, ...FCPST }, `<ICMSSN202><orig>0</orig><CSOSN>202</CSOSN>${ST_XML}${FCPST_XML}</ICMSSN202>`],
    ['L3 — CSOSN 203: o mesmo grupo do 202', '1', { orig: '0', code: '203', ...ST }, `<ICMSSN202><orig>0</orig><CSOSN>203</CSOSN>${ST_XML}</ICMSSN202>`],
    ['L5 — CST 70 com pRedBC, ST e FCP-ST', '3', { orig: '0', code: '70', ...BC, pRedBC: '20.00', ...ST, ...FCPST },
      `<ICMS70><orig>0</orig><CST>70</CST><modBC>3</modBC><pRedBC>20.00</pRedBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS>${ST_XML}${FCPST_XML}</ICMS70>`],
    ['L6 — CST 90 com BC, FCP e ST, sem diferimento', '3', { orig: '0', code: '90', ...BC, ...FCP, ...ST, pDif: '0.00', vICMSOp: '12.00' },
      `<ICMS90><orig>0</orig><CST>90</CST><modBC>3</modBC><vBC>100.00</vBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS><vBCFCP>100.00</vBCFCP><pFCP>2.00</pFCP><vFCP>2.00</vFCP>${ST_XML}</ICMS90>`],
    ['L6 — CST 90 sem valor nenhum: só orig e CST', '3', { orig: '0', code: '90', modBC: '3', vBC: '0.00', pICMS: '0.00', vICMS: '0.00' }, '<ICMS90><orig>0</orig><CST>90</CST></ICMS90>'],
    ['L6 — CSOSN 900 com BC reduzida, ST, FCP-ST e crédito', '1', { orig: '0', code: '900', ...BC, pRedBC: '10.00', ...ST, ...FCPST, pCredSN: '2.50', vCredICMSSN: '2.50' },
      `<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN><modBC>3</modBC><vBC>100.00</vBC><pRedBC>10.00</pRedBC><pICMS>12.00</pICMS><vICMS>12.00</vICMS>${ST_XML}${FCPST_XML}<pCredSN>2.50</pCredSN><vCredICMSSN>2.50</vCredICMSSN></ICMSSN900>`],
    ['L7 — CST 40, 41 e 50: só orig e CST', '3', { orig: '0', code: '41', modBC: '3', vBC: '0.00', vICMS: '0.00' }, '<ICMS40><orig>0</orig><CST>41</CST></ICMS40>'],
    ['L7 — CSOSN 102, 103, 300 e 400: só orig e CSOSN', '1', { orig: '2', code: '400', pCredSN: '0', vCredICMSSN: '0' }, '<ICMSSN102><orig>2</orig><CSOSN>400</CSOSN></ICMSSN102>'],
    ['L8 — CSOSN 101: o crédito', '1', { orig: '0', code: '101', pCredSN: '2.86', vCredICMSSN: '85.800000' },
      '<ICMSSN101><orig>0</orig><CSOSN>101</CSOSN><pCredSN>2.86</pCredSN><vCredICMSSN>85.80</vCredICMSSN></ICMSSN101>'],
    ['L9 — CST 51 com redução da base e FCP', '3', { orig: '0', code: '51', modBC: '3', pRedBC: '10.00', vBC: '90.00', pICMS: '12.00', vICMSOp: '10.80', pDif: '50.00', vICMSDif: '5.40', vICMS: '5.40', vBCFCP: '90.00', pFCP: '2.00', vFCP: '1.80' },
      '<ICMS51><orig>0</orig><CST>51</CST><modBC>3</modBC><pRedBC>10.00</pRedBC><vBC>90.00</vBC><pICMS>12.00</pICMS><vICMSOp>10.80</vICMSOp><pDif>50.00</pDif><vICMSDif>5.40</vICMSDif><vICMS>5.40</vICMS>'
      + '<vBCFCP>90.00</vBCFCP><pFCP>2.00</pFCP><vFCP>1.80</vFCP></ICMS51>'],
    ['L10 — CST 60 com o ST retido gravado', '3', { orig: '0', code: '60', ...RET }, '<ICMS60><orig>0</orig><CST>60</CST><vBCSTRet>140.00</vBCSTRet><pST>18.00</pST><vICMSSTRet>25.20</vICMSSTRet></ICMS60>'],
  ]

  it.each(cases)('%s', async (_id, crt, icms, xml) => {
    const out = group(crt, icms)
    expect(out.fields).toEqual([])
    expect(out.xml).toBe(xml)
    expect(await inXsd(out.xml)).toEqual({ ok: true })
  })

  it('o mesmo registro escreve o MESMO bloco no par CST × CSOSN: ST do 10 e do 201; BC do 90 e do 900; RET do 60 e do 500', () => {
    const inner = (xml: string, from: string, to: string): string => xml.slice(xml.indexOf(from), xml.indexOf(to) + to.length)
    const rec = { orig: '0', ...BC, ...ST, ...RET, pCredSN: '2.50', vCredICMSSN: '2.50' }
    expect(inner(group('3', { ...rec, code: '10' }).xml, '<modBCST>', '</vICMSST>')).toBe(inner(group('1', { ...rec, code: '201' }).xml, '<modBCST>', '</vICMSST>'))
    expect(inner(group('3', { ...rec, code: '90' }).xml, '<modBC>', '</vICMS>')).toBe(inner(group('1', { ...rec, code: '900' }).xml, '<modBC>', '</vICMS>'))
    expect(inner(group('3', { ...rec, code: '60' }).xml, '<vBCSTRet>', '</vICMSSTRet>')).toBe(inner(group('1', { ...rec, code: '500' }).xml, '<vBCSTRet>', '</vICMSSTRet>'))
  })

  it('o que o grupo ESCREVEU vai ao total; o que não escreveu fica zero', () => {
    expect(group('3', { orig: '0', code: '10', ...BC, ...FCP, ...ST, ...FCPST }).written).toEqual({ vBC: 10000, vICMS: 1200, vBCST: 14000, vST: 1320, vFCP: 200, vFCPST: 280 })
    expect(group('1', { orig: '0', code: '900', modBC: '3', vBC: '100.00', pICMS: '4.00', vICMS: '4.00' }).written).toEqual({ ...ZERO, vBC: 10000, vICMS: 400 })
    expect(group('1', { orig: '0', code: '900', modBC: '3', vBC: '0.00', pICMS: '0.00', vICMS: '0.00' }).written).toEqual(ZERO)
    expect(group('1', { orig: '0', code: '101', vBC: '100.00', pCredSN: '2.86', vCredICMSSN: '2.86' }).written).toEqual(ZERO)        // a base registrada do 101 não vai ao XML nem ao total
    expect(group('1', { orig: '0', code: '500', ...RET }).written).toEqual(ZERO)                                                  // o retido não compõe vBCST nem vST
    expect(group('3', { orig: '0', code: '51', modBC: '3', vBC: '100.00', pICMS: '12.00', vICMSOp: '12.00', pDif: '100.00', vICMSDif: '12.00', vICMS: '0.00' }).written).toEqual({ ...ZERO, vBC: 10000 })
  })
})

describe('NFE.E7.P4.T1 — recusas do grupo, com o caminho e o motivo (nada vai ao fisco)', () => {
  it('ICG-R03: CST 00 com CRT 1 → recusa de regime, sem tentar o outro lado (rej. 590); e o CSOSN com CRT 3 (rej. 591)', () => {
    expect(group('1', { orig: '0', code: '00', ...BC })).toMatchObject({ xml: '', fields: ['det[10].icms.code: Código 00 não é do regime do emitente (CRT 1 usa CSOSN) — codigo-icms-fora-do-regime'] })
    expect(group('3', { orig: '0', code: '900', ...BC }).fields).toEqual(['det[10].icms.code: Código 900 não é do regime do emitente (CRT 3 usa CST) — codigo-icms-fora-do-regime'])
  })

  it('código vazio, código fora da tabela (monofásico), CRT fora do domínio (sem recusa em dobro)', () => {
    expect(group('1', { orig: '0', code: null }).fields).toEqual(['det[10].icms.code: Campo obrigatório vazio'])
    expect(group('3', { orig: '0', code: '61' }).fields).toEqual(['det[10].icms.code: Código 61 fora da tabela de grupos de ICMS (CST)'])
    expect(group('7', { orig: '0', code: '101' })).toMatchObject({ xml: '', fields: [] })
  })

  it('ICG-R04: ICMS20 sem pRedBC (a redução da base não está no registro) → recusa; a nfe-api não a calcula', () => {
    expect(group('3', { orig: '0', code: '20', modBC: '3', pRedBC: null, vBC: '66.67', pICMS: '12.00', vICMS: '8.00' }).fields).toEqual(['det[10].pRedBC: vazio'])
    expect(group('3', { orig: '0', code: '70', ...BC, ...ST }).fields).toEqual(['det[10].pRedBC: vazio'])
  })

  it('ICG-R05: motivo de desoneração preenchido (discharge 7) → recusa em qualquer código (S1 da ficha, NFE-API#5); zero e nulo não recusam', () => {
    const motive = 'det[10].motDesICMS: Motivo de desoneração no registro sem o valor do ICMS desonerado (NFE-API#5)'
    expect(group('1', { orig: '0', code: '900', modBC: '3', vBC: '100.00', pICMS: '4.00', vICMS: '4.00', motDesICMS: '7' }).fields).toEqual([motive])
    expect(group('3', { orig: '0', code: '40', motDesICMS: '9' }).fields).toEqual([motive])
    for (const motDesICMS of ['0', null, undefined]) expect(group('1', { orig: '0', code: '102', motDesICMS }).fields).toEqual([])
  })

  it('ICG-R06: CSOSN 500 e CST 60 sem o ST retido gravado → recusa (NFE-API#5)', () => {
    expect(group('1', { orig: '0', code: '500', vBCSTRet: null, pST: null, vICMSSTRet: null })).toMatchObject({ xml: '', fields: ['det[10].vICMSSTRet: ICMS ST retido sem registro do faturamento (grupo ICMSSN500; NFE-API#5)'] })
    expect(group('3', { orig: '0', code: '60', vBCSTRet: '0.00', pST: '0.00', vICMSSTRet: '0.00' }).fields).toEqual(['det[10].vICMSSTRet: ICMS ST retido sem registro do faturamento (grupo ICMS60; NFE-API#5)'])
    expect(group('1', { orig: '0', code: '500', vBCSTRet: '140.00', pST: null, vICMSSTRet: '25.20' }).fields).toEqual(['det[10].pST: vazio'])
  })

  it('imposto registrado com valor que o grupo do código não leva → recusa, nunca some calado', () => {
    expect(group('1', { orig: '0', code: '102', vICMS: '36.000000' }).fields).toEqual(['det[10].vICMS: ICMS próprio registrado com valor, e o grupo ICMSSN102 (código 102) não o leva'])
    expect(group('1', { orig: '0', code: '101', pCredSN: '2.86', vCredICMSSN: '2.86', vICMSST: '1.00' }).fields).toEqual(['det[10].vICMSST: ICMS ST registrado com valor, e o grupo ICMSSN101 (código 101) não o leva'])
    expect(group('1', { orig: '0', code: '900', ...BC, ...FCP }).fields).toEqual(['det[10].vFCP: FCP registrado com valor, e o grupo ICMSSN900 (código 900) não o leva'])
    expect(group('3', { orig: '0', code: '40', vICMS: '12.00' }).fields).toEqual(['det[10].vICMS: ICMS próprio registrado com valor, e o grupo ICMS40 (código 40) não o leva'])
    expect(group('3', { orig: '0', code: '00', ...BC, vFCPST: '2.80' }).fields).toEqual(['det[10].vFCPST: FCP-ST registrado com valor, e o grupo ICMS00 (código 00) não o leva'])
  })

  it('campo obrigatório do grupo ausente ou fora do tipo: cada um com o caminho da tag', () => {
    expect(group('3', { orig: '0', code: '00', modBC: null, vBC: null, pICMS: null, vICMS: null }).fields).toEqual(['det[10].modBC: vazio', 'det[10].vBC: vazio', 'det[10].pICMS: vazio', 'det[10].vICMS: vazio'])
    expect(group('3', { orig: '0', code: '00', ...BC, modBC: '4' }).fields).toEqual(['det[10].modBC: texto-invalido'])
    expect(group('3', { orig: '0', code: '10', ...BC, ...ST, modBCST: '7' }).fields).toEqual(['det[10].modBCST: texto-invalido'])
    expect(group('3', { orig: '0', code: '00', ...BC, vICMS: '12.345' }).fields).toEqual(['det[10].vICMS: casas-demais'])
    expect(group('3', { orig: '9', code: '00', ...BC }).fields).toEqual(['det[10].orig: texto-invalido'])
    expect(group('1', { orig: null, code: '102' }).fields).toEqual(['det[10].orig: vazio'])
    expect(group('3', { orig: '0', code: '00', ...BC, vBCFCP: '100.00', pFCP: '0.00', vFCP: '2.00' }).fields).toEqual(['det[10].pFCP: zero'])
    expect(group('3', { orig: '0', code: '51', modBC: '3', vBC: '100.00', pICMS: '12.00', vICMSOp: '12.00', pDif: '100.01', vICMSDif: '12.00', vICMS: '0.00' }).fields).toEqual(['det[10].pDif: texto-invalido'])
    expect(group('1', { orig: '0', code: '201', ...ST, pCredSN: null, vCredICMSSN: null }).fields).toEqual(['det[10].pCredSN: vazio', 'det[10].vCredICMSSN: vazio'])
  })

  it('prova de dente do XSD: o pRedBC do ICMS20 fora de ordem derruba a validação', async () => {
    const good = group('3', { orig: '0', code: '20', modBC: '3', pRedBC: '33.33', vBC: '66.67', pICMS: '12.00', vICMS: '8.00' }).xml
    const bad = good.replace('<pRedBC>33.33</pRedBC><vBC>66.67</vBC>', '<vBC>66.67</vBC><pRedBC>33.33</pRedBC>')
    expect(bad).not.toBe(good)
    expect((await inXsd(bad)).ok).toBe(false)
  })
})

describe('NFE.E7.P4.T1 — na nota inteira do CRT 1: o CSOSN 900 do piloto, os totais e a rej. 600', () => {
  const item900 = (over: Partial<NfeItemInput> = {}): NfeItemInput => saleItem(0, {
    CFOP: '5102', qCom: '1', vUnCom: '100', qTrib: '1', vUnTrib: '100', vProdCents: 10000, vTotTribCents: 0,
    icms: { orig: '0', code: '900', modBC: '3', vBC: '100.00', pICMS: '4.00', vICMS: '4.00', pCredSN: '0', vCredICMSSN: '0' }, ...over,
  })
  const note = (over: Partial<NfeInput> = {}, item: Partial<NfeItemInput> = {}): NfeInput =>
    saleInput({ items: [item900(item)], erpTotalCents: 10000, installments: [], payments: [{ tPag: '01', cents: 10000 }], note: null, ...over })
  const fieldsOf = (input: NfeInput): string[] => { try { buildNfeXml(input, KEY) } catch (e: any) { return (e.fields ?? []).map((f: any) => `${f.field}: ${f.message}`) } return [] }
  const person = { CPF: '52998224725', xNome: 'Fulano de Tal', ender: saleInput().dest.ender, indIEDest: '9' }

  it('ICG-004 na nota: ICMSSN900 com modBC, vBC, pICMS e vICMS; o ICMSTot leva vBC 100.00 e vICMS 4.00; o ICMS próprio NÃO entra no vNF; válida no XSD', async () => {
    const built = buildNfeXml(note(), KEY)
    expect(built.xml).toContain('<ICMS><ICMSSN900><orig>0</orig><CSOSN>900</CSOSN><modBC>3</modBC><vBC>100.00</vBC><pICMS>4.00</pICMS><vICMS>4.00</vICMS></ICMSSN900></ICMS>')
    expect(built.xml).toContain('<ICMSTot><vBC>100.00</vBC><vICMS>4.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST>')
    expect(built.xml).toContain('<vNF>100.00</vNF>')
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('CSOSN 201 na nota: o ST escrito soma no ICMSTot e no vNF (vProd 100,00 + vST 13,20 = 113,20); vNF do ERP sem o ST = defeito do motor', async () => {
    const st = { icms: { orig: '0', code: '201', ...ST, pCredSN: '2.50', vCredICMSSN: '2.50' } }
    const built = buildNfeXml(note({ erpTotalCents: 11320, payments: [{ tPag: '01', cents: 11320 }] }, st), KEY)
    expect(built.xml).toContain('<vBCST>140.00</vBCST><vST>13.20</vST><vFCPST>0.00</vFCPST>')
    expect(built.xml).toContain('<vNF>113.20</vNF>')
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
    try { buildNfeXml(note({}, st), KEY); throw new Error('não recusou') } catch (e: any) { expect(e.code).toBe('FISCAL_TOTALS_MOTOR_DEFECT') }
  })

  it('ICG-R01: CSOSN 900 a não contribuinte com CFOP 5102 → recusa (rej. 600); também o 201, o 202 e o 203', () => {
    const to9 = { indFinal: '1' as const, dest: person }
    expect(fieldsOf(note(to9))).toEqual(['dest.indIEDest: CSOSN 900 não é aceito para destinatário não contribuinte (rej. 600)'])
    for (const code of ['201', '202', '203']) {
      expect(fieldsOf(note({ ...to9, erpTotalCents: 11320, payments: [{ tPag: '01', cents: 11320 }] }, { icms: { orig: '0', code, ...ST, pCredSN: '2.50', vCredICMSSN: '2.50' } })))
        .toEqual([`dest.indIEDest: CSOSN ${code} não é aceito para destinatário não contribuinte (rej. 600)`])
    }
  })

  it('ICG-R02: o mesmo com CFOP 5915 (e 5912, 5913, 5916) → aceito, com o grupo do ICG-004', async () => {
    for (const CFOP of ['5912', '5913', '5915', '5916']) expect(fieldsOf(note({ indFinal: '1', dest: person }, { CFOP }))).toEqual([])
    const built = buildNfeXml(note({ indFinal: '1', dest: person }, { CFOP: '5915' }), KEY)
    expect(built.xml).toContain('<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN><modBC>3</modBC><vBC>100.00</vBC><pICMS>4.00</pICMS><vICMS>4.00</vICMS></ICMSSN900>')
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('rej. 600: o 500 com o retido gravado vai a não contribuinte; a recusa sai uma vez por código, não por item', () => {
    expect(fieldsOf(note({ indFinal: '1', dest: person }, { icms: { orig: '0', code: '500', ...RET } }))).toEqual([])
    const two = saleInput({ indFinal: '1', dest: person, items: [saleItem(0), saleItem(1)] })
    expect(fieldsOf(two)).toEqual(['dest.indIEDest: CSOSN 101 não é aceito para destinatário não contribuinte (rej. 600)'])
  })

  it('NFE.E7.P3: a venda de CRT 3 de 24/11/2026 com CST segue recusada, e a recusa é só a do grupo de IBS/CBS do regime regular (NFE-API#11)', () => {
    const base = saleInput()
    expect(fieldsOf(note({ emit: { ...base.emit, CRT: '3' } }, { icms: { orig: '0', code: '00', ...BC } }))).toEqual(['emit.CRT: Regime 3 sem o grupo de IBS/CBS do regime regular (rej. 1115) — fora-do-primeiro-release'])
  })
})

describe('NFE.E7.P4.T4 — o IPI de saída ad valorem (NFE-API#4): IPITrib entre o ICMS e o PIS, o vIPI no total e no vNF', () => {
  const IPI99 = { CST: '99', cEnq: '999', vBC: '100.00', pIPI: '5.00', vIPI: '5.00' }
  const item = (over: Partial<NfeItemInput> = {}): NfeItemInput => saleItem(0, {
    CFOP: '5101', qCom: '1', vUnCom: '100', qTrib: '1', vUnTrib: '100', vProdCents: 10000, vTotTribCents: 0,
    icms: { orig: '0', code: '900', modBC: '3', vBC: '100.00', pICMS: '4.00', vICMS: '4.00', pCredSN: '0', vCredICMSSN: '0' }, ipi: IPI99, ...over,
  })
  const note = (itemOver: Partial<NfeItemInput> = {}, total = 10500): NfeInput =>
    saleInput({ items: [item(itemOver)], erpTotalCents: total, installments: [], payments: [{ tPag: '01', cents: total }], note: null })
  const fieldsOf = (input: NfeInput, key = KEY): string[] => { try { buildNfeXml(input, key) } catch (e: any) { return (e.fields ?? []).map((f: any) => `${f.field}: ${f.message}`) } return [] }

  it('ICG-009: CSOSN 900 com alíquota 4 e IPI CST 99 — IPI/cEnq e IPITrib (vBC 100.00, pIPI 5.00, vIPI 5.00); ICMSTot/vIPI 5.00; vNF 105.00; válida no XSD', async () => {
    const built = buildNfeXml(note(), KEY)
    expect(built.xml).toContain('</ICMSSN900></ICMS><IPI><cEnq>999</cEnq><IPITrib><CST>99</CST><vBC>100.00</vBC><pIPI>5.00</pIPI><vIPI>5.00</vIPI></IPITrib></IPI><PIS>')
    expect(built.xml).toContain('<vII>0.00</vII><vIPI>5.00</vIPI><vIPIDevol>0.00</vIPIDevol>')
    expect(built.xml).toContain('<vNF>105.00</vNF>')
    expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
  })

  it('o vNF do ERP sem o IPI (100,00) → defeito do motor: o IPI escrito entra na fórmula', () => {
    try { buildNfeXml(note({}, 10000), KEY); throw new Error('não recusou') } catch (e: any) { expect(e.code).toBe('FISCAL_TOTALS_MOTOR_DEFECT') }
  })

  it('CST 00, 49 e 50 saem como o 99; a alíquota leva as casas registradas (até 4)', async () => {
    for (const CST of ['00', '49', '50']) {
      const built = buildNfeXml(note({ ipi: { ...IPI99, CST, cEnq: '1', vBC: '100', pIPI: '5.1234', vIPI: '5.12' } }, 10512), KEY)
      expect(built.xml).toContain(`<IPI><cEnq>1</cEnq><IPITrib><CST>${CST}</CST><vBC>100.00</vBC><pIPI>5.1234</pIPI><vIPI>5.12</vIPI></IPITrib></IPI>`)
      expect(await validateMessage('NFe', signNfe(built))).toEqual({ ok: true })
    }
  })

  it('item sem IPI (ausente ou null) sai sem o grupo, e o vIPI do total é 0.00', () => {
    for (const ipi of [undefined, null]) {
      const built = buildNfeXml(note({ ipi }, 10000), KEY)
      expect(built.xml).not.toContain('<IPI>')
      expect(built.xml).toContain('<vIPI>0.00</vIPI>')
    }
  })

  it('recusas: CST de IPINT, CST fora do leiaute ou vazio, cEnq vazio ou fora da forma, valor ilegível — com o caminho; nunca grupo pela metade', () => {
    expect(fieldsOf(note({ ipi: { ...IPI99, CST: '53' } }))).toEqual(['det[10].ipi.CST: CST 53 é de IPI não tributado (IPINT) — fora-do-primeiro-release'])
    expect(fieldsOf(note({ ipi: { ...IPI99, CST: '10' } }))).toEqual(['det[10].ipi.CST: Valor fora do domínio do leiaute'])
    expect(fieldsOf(note({ ipi: { ...IPI99, CST: null } }))).toEqual(['det[10].ipi.CST: Campo obrigatório vazio'])
    expect(fieldsOf(note({ ipi: { ...IPI99, cEnq: null } })).map(f => f.split(':')[0])).toEqual(['det[10].ipi.cEnq'])
    expect(fieldsOf(note({ ipi: { ...IPI99, cEnq: '9999' } })).map(f => f.split(':')[0])).toEqual(['det[10].ipi.cEnq'])
    expect(fieldsOf(note({ ipi: { ...IPI99, vBC: null, pIPI: 'x', vIPI: '5.001' } })).map(f => f.split(':')[0])).toEqual(['det[10].ipi.vBC', 'det[10].ipi.pIPI', 'det[10].ipi.vIPI'])
    expect(fieldsOf(note({ ipi: 'x' as any }))).toEqual(['det[#1].ipi: Entrada malformada'])
  })

  it('S2: IPI na devolução (finNFe 4) → recusa, mesmo com valor zero; a devolução sem IPI segue montando', () => {
    const base = returnSaleInput()
    const withIpi = { ...base, items: base.items.map((it, n) => (n === 0 ? { ...it, ipi: { ...IPI99, vBC: '0', pIPI: '0', vIPI: '0' } } : it)) }
    expect(fieldsOf(withIpi, returnKey())).toEqual([`det[${base.items[0].numbered.itemId}].ipi: IPI na devolução — fora-do-primeiro-release`])
    expect(fieldsOf(base, returnKey())).toEqual([])
  })
})
