/// <reference path="../pb_data/types.d.ts" />
/**
 * Regras de API das 13 coleções do negócio — correção do 403 no Painel.
 *
 * As coleções foram criadas na migração 1733673600003 sem nenhuma regra, o que
 * no PocketBase significa "somente superusuário" — toda leitura do app
 * respondia 403 "Only superusers can perform this action" e o Painel (Index)
 * não renderizava.
 *
 * Aqui as regras passam a espelhar sync_log e offline_media (migrações
 * 1733673600001/2), que já funcionavam: qualquer usuário AUTENTICADO pode
 * listar/ver/criar; a exclusão de registros de negócio fica só para
 * superusuário. Update: autenticado para todas — telas como conferência,
 * catálogo, estoque e rede de parceiros editam esses registros.
 *
 * intocadas: users, user_profiles, sync_log, offline_media.
 */
migrate(
  (app) => {
    const names = [
      'ordens_servico',
      'clientes',
      'plantas',
      'ativos',
      'pessoas',
      'tipos_servico',
      'contratos',
      'ordem_entregaveis',
      'ordem_aceites',
      'pecas',
      'estoque_saldos',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ]

    const auth = "@request.auth.id != ''"
    const apply = (name) => {
      const col = app.findCollectionByNameOrId(name)
      if (col.listRule === null) col.listRule = auth
      if (col.viewRule === null) col.viewRule = auth
      if (col.createRule === null) col.createRule = auth
      if (col.updateRule === null) col.updateRule = auth
      // deleteRule permanece null (só superusuário) — não alteramos.
      app.save(col)
    }

    names.forEach(apply)
  },
  (app) => {
    // Rollback: volta ao estado anterior (null = só superusuário).
    const names = [
      'ordens_servico',
      'clientes',
      'plantas',
      'ativos',
      'pessoas',
      'tipos_servico',
      'contratos',
      'ordem_entregaveis',
      'ordem_aceites',
      'pecas',
      'estoque_saldos',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ]
    names.forEach((name) => {
      try {
        const col = app.findCollectionByNameOrId(name)
        col.listRule = null
        col.viewRule = null
        col.createRule = null
        col.updateRule = null
        app.save(col)
      } catch (_) {
        // já não existe — rollback idempotente
      }
    })
  },
)
