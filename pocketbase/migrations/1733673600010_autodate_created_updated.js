/// Migracao 1733673600010 — adiciona autodate created/updated a todas as
/// colecoes de negocio que nao as tem (base collections criadas sem elas),
/// e preenche os registros existentes: data de hoje; nas OS prefere aberta_em.
/// Idempotente: pula colecoes que ja tem os campos; backfill so toca nulos.
migrate(
  (app) => {
    const colecoes = [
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

    // Colecoes que devem ser IGNORADAS (base do sistema, nao devem ser tocadas).
    const proibidas = ['users', 'user_profiles', 'sync_log', 'offline_media']

    var hoje = new Date()
    var dataHoje = hoje.toISOString()

    for (const nome of colecoes) {
      if (proibidas.indexOf(nome) !== -1) {
        continue
      }
      if (!app.hasTable(nome)) {
        console.log('skip (sem tabela): ' + nome)
        continue
      }

      const col = app.findCollectionByNameOrId(nome)

      let adicionou = false
      if (!col.fields.getByName('created')) {
        col.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
        adicionou = true
      }
      if (!col.fields.getByName('updated')) {
        col.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
        adicionou = true
      }
      if (adicionou) {
        app.save(col)
        console.log('autodate criado em: ' + nome)
      }

      // Backfill: registros existentes ficam com NULL nos autodates recem-criados.
      // Preenche com aberta_em (OS) ou data de hoje; so toca o que esta NULL.
      const campoData = nome === 'ordens_servico' ? 'COALESCE(aberta_em, {:hoje})' : '{:hoje}'
      app
        .db()
        .newQuery(
          'UPDATE ' +
            nome +
            ' SET created = ' +
            campoData +
            ', updated = ' +
            campoData +
            ' WHERE created IS NULL',
        )
        .bind({ hoje: dataHoje })
        .execute()

      // Caso raro de updated nulo com created preenchido.
      app
        .db()
        .newQuery('UPDATE ' + nome + ' SET updated = created WHERE updated IS NULL')
        .execute()
    }
  },
  (app) => {
    // down: remove os autodates adicionados (nao tenta restaurar datas perdidas)
    const colecoes = [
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
    for (const nome of colecoes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        let removeu = false
        const fCreated = col.fields.getByName('created')
        if (fCreated && fCreated.type === 'autodate') {
          col.fields.removeByName('created')
          removeu = true
        }
        const fUpdated = col.fields.getByName('updated')
        if (fUpdated && fUpdated.type === 'autodate') {
          col.fields.removeByName('updated')
          removeu = true
        }
        if (removeu) {
          app.save(col)
        }
      } catch (_) {
        // colecao nao existe — nada a fazer no down
      }
    }
  },
)
