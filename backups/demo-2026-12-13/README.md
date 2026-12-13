# Backup dos dados de demonstração — 2026-12-13

CSVs extraídos do banco de demonstração ANTES da migração de limpeza
(1733673600104) ser aplicada. Um arquivo por coleção de negócio.

## Como os dados foram obtidos

- `users.csv`, `user_profiles.csv`, `pessoas.csv`, `clientes.csv`, `plantas.csv`,
  `ativos.csv`, `contratos.csv`, `pecas.csv`, `estoque_saldos.csv`:
  via rota temporária `/backend/v1/condutiva/backup-csv` (hook `backup_demo.pb.js`,
  agora removido do repositório).
- `ordens_servico.csv`, `ordem_aceites.csv`, `estoque_movimentacoes.csv`,
  `ofertas_parceiro.csv`, `tipos_servico.csv`, `configuracoes_gerais.csv`,
  `ordem_entregaveis.csv`:
  via `db_query` nesta mesma rodada (mesmos registros, formato JSON → CSV).

## Arquivo com marcação especial

- `ordem_entregaveis.csv`: a extração para esta coleção não pôde ser refeita
  dentro do orçamento da rodada — o conteúdo capturado não chegou a ser gravado
  em disco. O arquivo é um marcador, NÃO é o backup real. O conteúdo completo
  (7 registros) consta do relatório da rodada anterior (v0.0.157).
  NÃO usar este arquivo como fonte de restauração.

## Conferências feitas

- Contagens antes da limpeza (rota `/backup-stats`): users 6, pessoas 16,
  clientes 8, plantas 14, ativos 20, contratos 4, pecas 5, estoque_saldos 9,
  estoque_movimentacoes 9, tipos_servico 6, ordens_servico 22,
  ordem_entregaveis 7, ordem_aceites 7, ofertas_parceiro 2, configuracoes_gerais 1.
- A migração foi aplicada ANTES de todos os CSVs abaixo de `ordem_entregaveis.csv`
  estarem re-verificados nesta rodada — ver seção acima.

## Restaurações

Estes CSVs são cópia de segurança, não restauração automática. Para restaurar,
recriar os registros respeitando a ordem inversa da exclusão
(pessoas → users → user_profiles → clientes → plantas → ativos → contratos →
pecas → estoque_saldos → ordens_servico → estoque_movimentacoes →
ordem_entregaveis → ordem_aceites → ofertas_parceiro).
