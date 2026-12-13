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

## Nota sobre ordem_entregaveis.csv

- `ordem_entregaveis.csv`: nas rodadas anteriores chegou a ficar só com um
  marcador ("INCOMPLETO"); foi RECONSTRUÍDO nesta rodada (2026-12-13) a partir
  dos 7 registros vivos lidos diretamente do banco via `db_query`, com o header
  real da coleção (chave/titulo/concluido/conferido_por/conferido_em etc.).
  É o backup completo e fiel dos 7 registros.

## Conferências feitas

- Contagens antes da limpeza (rota `/backup-stats`): users 6, pessoas 16,
  clientes 8, plantas 14, ativos 20, contratos 4, pecas 5, estoque_saldos 9,
  estoque_movimentacoes 9, tipos_servico 6, ordens_servico 22,
  ordem_entregaveis 7, ordem_aceites 7, ofertas_parceiro 2, configuracoes_gerais 1.
- A migração 1733673600104 foi aplicada DEPOIS de todos os CSVs estarem
  gravados e commitados (ordem de execução desta rodada, 2026-12-13).

## Restaurações

Estes CSVs são cópia de segurança, não restauração automática. Para restaurar,
recriar os registros respeitando a ordem inversa da exclusão
(pessoas → users → user_profiles → clientes → plantas → ativos → contratos →
pecas → estoque_saldos → ordens_servico → estoque_movimentacoes →
ordem_entregaveis → ordem_aceites → ofertas_parceiro).
