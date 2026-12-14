/**
 * Coleção exportacoes_backup: log de cada exportação do backup completo
 * (quem exportou, quando, quantas coleções). Nenhum arquivo é gravado aqui —
 * o .zip vai na resposta da rota /backend/v1/condutiva/backup/exportar.
 *
 * Regras de API TODAS null: leitura/escrita só pelo hook (com sessão de
 * gestor resolvida no servidor) ou superusuário.
 *
 * Armadilhas conhecidas respeitadas: campos adicionados com construtores
 * tipados (RelationField etc. — objeto puro falha); filtro não aceita NOT IN.
 */

migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('exportacoes_backup')
      return // já existe — idempotente
    } catch (_) {
      // não existe ainda — cria abaixo
    }

    const colecao = new Collection({
      type: 'base',
      name: 'exportacoes_backup',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    })
    colecao.fields.add(
      new RelationField({
        name: 'user',
        required: true,
        collectionId: '_pb_users_auth_',
        maxSelect: 1,
        cascadeDelete: true,
      }),
    )
    colecao.fields.add(new TextField({ name: 'nome_gestor', max: 200 }))
    colecao.fields.add(new EmailField({ name: 'email_gestor' }))
    colecao.fields.add(new NumberField({ name: 'total_colecoes', onlyInt: true, min: 0 }))
    colecao.fields.add(new AutodateField({ name: 'created', onCreate: true }))
    colecao.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
    app.save(colecao)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('exportacoes_backup')
      app.delete(col)
    } catch (_) {}
  },
)
