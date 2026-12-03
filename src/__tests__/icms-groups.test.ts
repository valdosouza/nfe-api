/**
 * NFE.E7.P4.T1 — a tabela dos grupos de ICMS (ficha-nfe-e7-p4-grupos-icms.md §5.2 e §5.3): cada CST e cada CSOSN cai na linha e no grupo
 * esperados, pelo CRT do emitente; código do outro regime e código fora da tabela são recusados, sem tentar o outro lado.
 */
import { ICMS_FIELD_TAGS, ICMS_LINES, icmsGroupOf, icmsSideOf, type IcmsGroupSpec } from '../nfe/icms-groups'

const found = (crt: string, code: string): [string, string] | string => {
  const r = icmsGroupOf(crt, code)
  return r.ok ? [r.line, r.spec.group] : r.reason
}
const tagsOf = (spec: IcmsGroupSpec): string[] => spec.segments.flatMap(s => s.fields.map(f => f[0]))
const specOf = (crt: string, code: string): IcmsGroupSpec => { const r = icmsGroupOf(crt, code); if (!r.ok) throw new Error(`${code}: ${r.reason}`); return r.spec }

describe('NFE.E7.P4.T1 — o lado da tabela sai do CRT do emitente (RF-NFE-96)', () => {
  it('1 e 4 → CSOSN; 2 e 3 → CST; fora do domínio → nenhum', () => {
    expect(['1', '4', '2', '3', '5', '', null, undefined, 1].map(icmsSideOf)).toEqual(['CSOSN', 'CSOSN', 'CST', 'CST', null, null, null, null, null])
  })
})

describe('NFE.E7.P4.T1 — cada código cai na linha e no grupo da ficha §5.2', () => {
  const CST: [string, string, string][] = [
    ['00', 'L1', 'ICMS00'], ['20', 'L2', 'ICMS20'], ['10', 'L3', 'ICMS10'], ['30', 'L3', 'ICMS30'], ['70', 'L5', 'ICMS70'], ['90', 'L6', 'ICMS90'],
    ['40', 'L7', 'ICMS40'], ['41', 'L7', 'ICMS40'], ['50', 'L7', 'ICMS40'], ['51', 'L9', 'ICMS51'], ['60', 'L10', 'ICMS60'],
  ]
  const CSOSN: [string, string, string][] = [
    ['101', 'L8', 'ICMSSN101'], ['102', 'L7', 'ICMSSN102'], ['103', 'L7', 'ICMSSN102'], ['300', 'L7', 'ICMSSN102'], ['400', 'L7', 'ICMSSN102'],
    ['201', 'L3', 'ICMSSN201'], ['202', 'L3', 'ICMSSN202'], ['203', 'L3', 'ICMSSN202'], ['500', 'L10', 'ICMSSN500'], ['900', 'L6', 'ICMSSN900'],
  ]

  it.each(CST)('CST %s com CRT 3 e com CRT 2 → %s, %s', (code, line, group) => {
    expect(found('3', code)).toEqual([line, group])
    expect(found('2', code)).toEqual([line, group])
  })

  it.each(CSOSN)('CSOSN %s com CRT 1 e com CRT 4 → %s, %s', (code, line, group) => {
    expect(found('1', code)).toEqual([line, group])
    expect(found('4', code)).toEqual([line, group])
  })

  it('código do OUTRO regime é recusado, nunca tentado do outro lado (rej. 590 e 591)', () => {
    for (const [code] of CST) expect(found('1', code)).toBe('other-side')
    for (const [code] of CSOSN) expect(found('3', code)).toBe('other-side')
  })

  it('fora da tabela: os monofásicos (02, 15, 53, 61), código inexistente, número em vez de texto', () => {
    for (const code of ['02', '15', '53', '61', '99', '0', '000', '1010']) expect(found('3', code)).toBe('unknown')
    for (const code of ['02', '61', '100', '501', '9000']) expect(found('1', code)).toBe('unknown')
    expect(icmsGroupOf('1', 101)).toMatchObject({ ok: false, reason: 'unknown' })
  })

  it('sem código → `empty`; CRT fora do domínio → `no-regime`', () => {
    for (const code of [null, undefined, '']) expect(icmsGroupOf('1', code)).toMatchObject({ ok: false, reason: 'empty' })
    expect(icmsGroupOf('9', '101')).toMatchObject({ ok: false, reason: 'no-regime', side: null })
    expect(icmsGroupOf(null, '00')).toMatchObject({ ok: false, reason: 'no-regime' })
  })

  it('a tabela cobre exatamente os 11 CST e os 10 CSOSN do passo, cada um uma vez; a L4 está vazia', () => {
    const all = ICMS_LINES.flatMap(l => l.groups.flatMap(g => g.codes.map(c => `${g.side}|${c}`)))
    expect(new Set(all).size).toBe(all.length)
    expect(all.sort()).toEqual([...CST.map(c => `CST|${c[0]}`), ...CSOSN.map(c => `CSOSN|${c[0]}`)].sort())
    expect(ICMS_LINES.map(l => l.line)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'])
    expect(ICMS_LINES.find(l => l.line === 'L4')!.groups).toEqual([])
  })
})

describe('NFE.E7.P4.T1 — os campos de cada grupo, na ordem do leiaute (PL_010h)', () => {
  const BC = ['modBC', 'vBC', 'pICMS', 'vICMS'], ST = ['modBCST', 'pMVAST', 'pRedBCST', 'vBCST', 'pICMSST', 'vICMSST'], FCPST = ['vBCFCPST', 'pFCPST', 'vFCPST']
  const FCP = ['vBCFCP', 'pFCP', 'vFCP'], CRED = ['pCredSN', 'vCredICMSSN'], RET = ['vBCSTRet', 'pST', 'vICMSSTRet']

  it('lado CST', () => {
    expect(tagsOf(specOf('3', '00'))).toEqual([...BC, 'pFCP', 'vFCP'])
    expect(tagsOf(specOf('3', '10'))).toEqual([...BC, ...FCP, ...ST, ...FCPST])
    expect(tagsOf(specOf('3', '20'))).toEqual(['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMS', ...FCP])
    expect(tagsOf(specOf('3', '30'))).toEqual([...ST, ...FCPST])
    expect(tagsOf(specOf('3', '40'))).toEqual([])
    expect(tagsOf(specOf('3', '51'))).toEqual(['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMSOp', 'pDif', 'vICMSDif', 'vICMS', ...FCP])
    expect(tagsOf(specOf('3', '60'))).toEqual(RET)
    expect(tagsOf(specOf('3', '70'))).toEqual(['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMS', ...FCP, ...ST, ...FCPST])
    expect(tagsOf(specOf('3', '90'))).toEqual(['modBC', 'vBC', 'pRedBC', 'pICMS', 'vICMSOp', 'pDif', 'vICMSDif', 'vICMS', ...FCP, ...ST, ...FCPST])
  })

  it('lado CSOSN', () => {
    expect(tagsOf(specOf('1', '101'))).toEqual(CRED)
    expect(tagsOf(specOf('1', '102'))).toEqual([])
    expect(tagsOf(specOf('1', '201'))).toEqual([...ST, ...FCPST, ...CRED])
    expect(tagsOf(specOf('1', '202'))).toEqual([...ST, ...FCPST])
    expect(tagsOf(specOf('1', '500'))).toEqual(RET)
    expect(tagsOf(specOf('1', '900'))).toEqual(['modBC', 'vBC', 'pRedBC', 'pICMS', 'vICMS', ...ST, ...FCPST, ...CRED])
  })

  it('os pares usam os MESMOS blocos (o mesmo dado, não cópia): ST do 10, 30, 70, 201 e 202; ST do 90 e do 900; RET do 60 e do 500; CRED do 101, 201 e 900', () => {
    const block = (crt: string, code: string, name: string) => specOf(crt, code).segments.find(s => s.block === name)!.fields
    for (const [crt, code] of [['3', '30'], ['3', '70'], ['1', '201'], ['1', '202']]) expect(block(crt, code, 'ST')).toBe(block('3', '10', 'ST'))
    expect(block('1', '900', 'ST')).toBe(block('3', '90', 'ST'))
    expect(block('1', '900', 'ST')).toBe(block('3', '10', 'ST'))
    expect(block('1', '500', 'RET')).toBe(block('3', '60', 'RET'))
    expect(block('1', '201', 'CRED')).toBe(block('1', '101', 'CRED'))
    expect(block('1', '900', 'CRED')).toBe(block('1', '101', 'CRED'))
    expect(block('1', '900', 'BC')).toBe(block('3', '90', 'BC'))
    expect(specOf('1', '202')).toBe(specOf('1', '203'))
    expect(specOf('3', '40')).toBe(specOf('3', '50'))
  })

  it('o que é condicional ("só se > 0") e o que é obrigatório no grupo', () => {
    const when = (crt: string, code: string) => specOf(crt, code).segments.map(s => `${s.block}:${s.when.join('+')}`)
    expect(when('3', '00')).toEqual(['BC:', 'FCP:fcp'])
    expect(when('3', '10')).toEqual(['BC:', 'FCP:fcp', 'ST:', 'FCPST:fcpst'])
    expect(when('3', '90')).toEqual(['BC:bc', 'DIF:bc+dif', 'BC:bc', 'FCP:bc+fcp', 'ST:st', 'FCPST:st+fcpst'])
    expect(when('1', '900')).toEqual(['BC:bc', 'BC:bc', 'ST:st', 'FCPST:st+fcpst', 'CRED:cred'])
    expect(when('1', '201')).toEqual(['ST:', 'FCPST:fcpst', 'CRED:'])
    expect(when('3', '51')).toEqual(['BC:', 'FCP:fcp'])
  })

  it('o pRedBC é obrigatório no 20 e no 70 e só vai com valor no 51, no 90 e no 900 (RF-NFE-101); o pDif é campo próprio (RF-NFE-102)', () => {
    const kind = (crt: string, code: string, tag: string) => specOf(crt, code).segments.flatMap(s => s.fields).find(f => f[0] === tag)?.[1]
    expect([kind('3', '20', 'pRedBC'), kind('3', '70', 'pRedBC')]).toEqual(['rate', 'rate'])
    expect([kind('3', '51', 'pRedBC'), kind('3', '90', 'pRedBC'), kind('1', '900', 'pRedBC')]).toEqual(['rateOpt', 'rateOpt', 'rateOpt'])
    expect([kind('3', '51', 'pDif'), kind('3', '90', 'pDif'), kind('1', '900', 'pDif')]).toEqual(['rateMax100', 'rateMax100', undefined])
  })

  it('ST retido obrigatório só no 60 e no 500 (NFE-API#5); rej. 600: só 102, 103, 300, 400 e 500 vão a não contribuinte', () => {
    const groups = ICMS_LINES.flatMap(l => l.groups)
    expect(groups.filter(g => g.requiresRet).map(g => g.group)).toEqual(['ICMS60', 'ICMSSN500'])
    expect(groups.filter(g => g.nonContributor).flatMap(g => g.codes).sort()).toEqual(['102', '103', '300', '400', '500'])
  })

  it('todo campo da tabela está na lista de tags, e toda tag é usada', () => {
    const used = new Set(ICMS_LINES.flatMap(l => l.groups.flatMap(tagsOf)))
    expect([...used].sort()).toEqual([...ICMS_FIELD_TAGS].sort())
  })
})
