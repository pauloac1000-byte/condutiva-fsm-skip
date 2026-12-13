/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 1733673600102 — conserto da tela Configurações.
 *
 * Os hooks (configuracoes.pb.js) consultam o registro único por
 * `chave = 'padrao'`, mas a coleção criada na 1733673600101 não tinha o
 * campo — toda leitura caía em 503. Aqui:
 *   1. adiciona o campo text `chave`;
 *   2. cria um índice UNIQUE nele (após deduplicar, por segurança);
 *   3. garante o registro único "padrao" com os valores padrão — idempotente.
 *
 * Nunca edita a migração 1733673600101, já aplicada.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('configuracoes_gerais')

    // ---- 1. Campos ausentes (idempotente) ---------------------------------
    // A migração 0101 criou a coleção sem os autodate `created`/`updated`
    // (obrigatórios em toda base) e sem o campo `chave` usado pelos hooks.
    if (!col.fields.getByName('created')) {
      col.fields.add(new AutodateField({ name: 'created', onCreate: true }))
    }
    if (!col.fields.getByName('updated')) {
      col.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
    }
    if (!col.fields.getByName('chave')) {
      col.fields.add(new TextField({ name: 'chave', max: 64 }))
    }
    app.save(col)

    // ---- 2. Índice UNIQUE em `chave` --------------------------------------
    const col2 = app.findCollectionByNameOrId('configuracoes_gerais')
    col2.addIndex('idx_configuracoes_chave', true, 'chave', '')
    app.save(col2)

    // ---- 3. Registro único "padrao" (idempotente) --------------------------
    let existente = null
    try {
      existente = app.findFirstRecordByFilter('configuracoes_gerais', 'chave = {:chave}', {
        chave: 'padrao',
      })
    } catch (_) {
      existente = null
    }
    if (!existente) {
      // Pode haver registros antigos sem `chave` (criados na migração
      // anterior): marca o primeiro como "padrao" em vez de criar um segundo.
      const semChave = app.findRecordsByFilter(
        'configuracoes_gerais',
        'chave = ""',
        '-updated',
        1,
        0,
      )
      if (semChave.length > 0) {
        semChave[0].set('chave', 'padrao')
        if (semChave[0].getInt('sla_baixa') <= 0) semChave[0].set('sla_baixa', 10)
        if (semChave[0].getInt('sla_media') <= 0) semChave[0].set('sla_media', 7)
        if (semChave[0].getInt('sla_alta') <= 0) semChave[0].set('sla_alta', 3)
        if (semChave[0].getInt('sla_critica') <= 0) semChave[0].set('sla_critica', 1)
        app.save(semChave[0])
      } else {
        const collection = app.findCollectionByNameOrId('configuracoes_gerais')
        const registro = new Record(collection)
        registro.set('chave', 'padrao')
        registro.set('nome_empresa', 'Condutiva')
        registro.set('sla_baixa', 10)
        registro.set('sla_media', 7)
        registro.set('sla_alta', 3)
        registro.set('sla_critica', 1)
        app.save(registro)
      }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('configuracoes_gerais')
      col.removeIndex('idx_configuracoes_chave')
      app.save(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('configuracoes_gerais')
      const campo = col.fields.getByName('chave')
      if (campo) col.fields.removeByName('chave')
      app.save(col)
    } catch (_) {}
  },
)
