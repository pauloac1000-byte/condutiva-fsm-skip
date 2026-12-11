/// Migracao 1733673600011 — backfill de created/updated nas colecoes de negocio.
/// Complementa a 1733673600010 (criou os autodates): preenche registros existentes
/// com data de hoje; nas OS prefere aberta_em. Idempotente (so toca NULL).
migrate(
  (app) => {
    var hoje = new Date().toISOString()

    var colecoes = [
      'clientes',
      'plantas',
      'ativos',
      'pessoas',
      'tipos_servico',
      'contratos',
      'ordens_servico',
      'ordem_entregaveis',
      'ordem_aceites',
      'pecas',
      'estoque_saldos',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ]

    for (var i = 0; i < colecoes.length; i++) {
      var nome = colecoes[i]
      if (!app.hasTable(nome)) {
        continue
      }

      var campoData
      if (nome === 'ordens_servico') {
        campoData = 'COALESCE(aberta_em, {:hoje})'
      } else {
        campoData = '{:hoje}'
      }

      app
        .db()
        .newQuery(
          'UPDATE ' +
            nome +
            ' SET created = ' +
            campoData +
            ', updated = ' +
            campoData +
            " WHERE created IS NULL OR created = ''",
        )
        .bind({ hoje: hoje })
        .execute()

      app
        .db()
        .newQuery('UPDATE ' + nome + " SET updated = created WHERE updated IS NULL OR updated = ''")
        .execute()

      console.log('backfill ok: ' + nome)
    }
  },
  (app) => {
    // down: nada — backfill de dados nao precisa de reversao
  },
)
