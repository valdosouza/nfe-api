/**
 * FAIXAS INUTILIZADAS QUE O FISCO ACEITOU — a leitura publicada ao ERP web (NFE.E6.P6, PM-19 — D-NE301, D-NE304, D-NE305, NFE-API#6;
 * migration 003 desta API). A view `vw_invoice_number_voided` publica só a faixa com resposta 102 ou 563, por estabelecimento, modelo,
 * série e ambiente, com a data da resposta (só no 102) e o protocolo; a `vw_invoice_number_void` (pendentes e aceitas) fica como está.
 * Quem LÊ é o ERP web (leitor do núcleo, `fiscal-api:FAMILIA.E5.P9`); a nfe-api não lê esta view — só a CONFERE no boot (NFE-API#8, gate da
 * DEPLOY.E1.P9: o boot confere toda view que o `ops/grants.sql` concede). Quando a nfe-api adotar o núcleo com o leitor, a constante e a
 * sonda daqui dão lugar às do núcleo.
 */
export const NUMBER_VOIDED_VIEW = 'vw_invoice_number_voided'

/** As colunas publicadas, NA ORDEM da view (contrato da ficha §3; `nfe-e6-p6-voided.test.ts` compara com a 003). */
export const NUMBER_VOIDED_COLUMNS: readonly string[] = Object.freeze([
  'tb_institution_id', 'id', 'model', 'serie', 'number_from', 'number_to', 'environment', 'dh_recbto', 'protocol',
])

/** Nome de banco que entra no SQL entre crases — a mesma regra do núcleo (`withdrawnRangesSelect`); nunca concatenar outro texto. */
const DB_NAME = /^[a-z0-9_]+$/

/**
 * Sonda do boot (NFE-API#8): a view responde ao SELECT das colunas publicadas, sem ler linha (`WHERE 1 = 0`), como a
 * `assertWithdrawnRangesViewReadable` do núcleo. Falha ALTO com o diagnóstico: migration 003 não aplicada, coluna faltando ou sem GRANT.
 */
export async function assertNumberVoidedViewReadable(q: { query(sql: string, params?: unknown): Promise<unknown> }, db: string): Promise<void> {
  if (!DB_NAME.test(db)) throw new Error(`Banco fiscal inválido: ${db}`)
  try {
    await q.query(`SELECT ${NUMBER_VOIDED_COLUMNS.map(c => `\`${c}\``).join(', ')} FROM \`${db}\`.\`${NUMBER_VOIDED_VIEW}\` WHERE 1 = 0`)
  } catch (err) {
    const e = err as { code?: string; errno?: number } | undefined
    throw new Error(`A view das faixas inutilizadas que o fisco aceitou (${db}.${NUMBER_VOIDED_VIEW}) não responde ao SELECT publicado `
      + `(${e?.code ?? e?.errno ?? 'erro'}) — migration 003 da nfe-api não aplicada, coluna faltando ou sem GRANT (NFE-API#8)`)
  }
}
