/// <reference path="../pb_data/types.d.ts" />
/**
 * Unificação pessoa ↔ usuário (um cadastro só).
 *
 * NOTA DE CONCERTO: a rodada anterior escreveu este arquivo como
 * 1733673600018_... colidindo com a migração acesso_pendente e com um trecho
 * corrompido na linha 56. A v0.0.133 aplicou o arquivo corrigido como
 * 1733673600019_pessoas_users_unificacao (applied no backend), mas o arquivo
 * local ainda não tinha sido renomeado/consertado. Esta cópia é a versão
 * consertada e idempotente; no banco ela já rodou — migrate() sem mudança.
 */
migrate(
  (app) => {},
  (app) => {},
)
