-- nfe-api 003 — a leitura publicada das faixas INUTILIZADAS que o fisco ACEITOU (NFE.E6.P6, PM-19 — D-NE301, D-NE304, D-NE305, NFE-API#6;
-- ficha `projetos/nfe-api/SUBJECT/NFE_SEFAZ/ficha-nfe-e6-p6-faixas-inutilizadas-aceitas.md` no Vault).
--
-- Por quê: o ERP web grava a inutilizada na tabela de controle de sequência SÓ com o aceite do fisco (D-NE301), e a `vw_invoice_number_void`
-- (001, 4.3) publica igual a faixa aceita e a pedida sem resposta — é a que a própria nfe-api lê para achar buraco, e FICA COMO ESTÁ (D-NE304;
-- recusada a coluna nova nela). Esta view publica só a faixa com resposta 102 ou 563 (RF-NFE-81, RF-NFE-23): a mesma regra ÚNICA da coluna
-- gerada `withdrawn` (S = sem resposta, 102 ou 563) MENOS a pendente (`authority_code IS NOT NULL`) — nada se recalcula aqui.
--
-- Colunas (contrato da ficha §3): as da `vw_invoice_number_void`, com `dh_recbto` no lugar de `created_at`, e o protocolo no fim (D-NE305).
--  - `dh_recbto` (instante UTC) SÓ no 102: no 563 o fisco devolve o `nProt` do pedido ORIGINAL e o `dhRecbto` do REENVIO (MOC 7.00 VG
--    L5177-5181; `leiauteInutNFe_v4.00.xsd` do PL_010d L157-161) — a data gravada não é a da inutilização, então sai NULA (NFE-API#6).
--  - `protocol` como gravado: no 102 sempre; no 563 o do pedido original, ou nulo se o fisco não mandou (`src/authority/responses.ts`).
--  - Fora: `reason`, `message`, `authority_code` (o código cru — NFE-API#6), `created_at`, `void_id`, `authorizer`, `tb_user_id` (a coluna
--    entra na view só com leitor — D-IB78).
-- Leitor: `fiscal-api:FAMILIA.E5.P9` (o ERP web, `setes-api:NFE.E1.P8`); GRANT em `ops/grants.sql` §2. O boot desta API confere a view
-- (`assertNumberVoidedViewReadable`, NFE-API#8). Fundível: nenhuma subconsulta na lista, sem GROUP BY/DISTINCT/LIMIT (001, seção 4).
--
-- RE-EXECUTÁVEL: CREATE OR REPLACE VIEW.
CREATE OR REPLACE VIEW `vw_invoice_number_voided` AS
SELECT v.`tb_institution_id`, v.`id`, v.`model`, v.`serie`, v.`number_from`, v.`number_to`, v.`environment`,
       IF(v.`authority_code` COLLATE utf8mb4_bin = '102', v.`dh_recbto`, NULL) AS `dh_recbto`, v.`protocol`
  FROM `tb_invoice_number_void` v
 WHERE v.`deleted` = 'N' AND v.`withdrawn` = 'S' AND v.`authority_code` IS NOT NULL;
