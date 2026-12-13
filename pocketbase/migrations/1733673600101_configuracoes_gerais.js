/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 1733673600101 — coleção "configuracoes_gerais" (tela Configurações).
 *
 * Registro único (id "padrao"): nome e logo da empresa + prazo de SLA (dias)
 * por prioridade, usado na criação de OS novas. O registro é criado aqui com
 * os valores padrão; a tela salva por cima dele (update). Idempotente: só
 * cria a coleção/registro quando ainda não existem.
 *
 * Regras de API:
 *   - list/view: qualquer autenticado (os prazos de SLA são lidos na
 *     criação de OS pelo Comercial/Gestor);
 *   - create/update: só Gestor (o teste de perfil é resolvido pelo
 *     PocketBase na regra — nunca confiado ao cliente);
 *   - delete: permanece só superusuário (null).
 */
migrate(
  (app) => {
    // ---- Coleção (idempotente) ------------------------------------------
    let col = null
    try {
      col = app.findCollectionByNameOrId('configuracoes_gerais')
    } catch (_) {
      col = null
    }
    if (!col) {
      col = new Collection({
        type: 'base',
        name: 'configuracoes_gerais',
        fields: [
          { type: 'text', name: 'nome_empresa', required: true },
          {
            type: 'file',
            name: 'logo',
            maxSelect: 1,
            maxSize: 2097152,
            mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
          },
          { type: 'number', name: 'sla_baixa', onlyInt: true, min: 0 },
          { type: 'number', name: 'sla_media', onlyInt: true, min: 0 },
          { type: 'number', name: 'sla_alta', onlyInt: true, min: 0 },
          { type: 'number', name: 'sla_critica', onlyInt: true, min: 0 },
        ],
        indexes: [],
      })
      app.save(col)
    }

    // ---- Regras de API (idempotente: sempre reafirma) --------------------
    col = app.findCollectionByNameOrId('configuracoes_gerais')
    const AUTENTICADO = '@request.auth.id != ""'
    col.listRule = AUTENTICADO
    col.viewRule = AUTENTICADO
    col.createRule = AUTENTICADO + ' && @request.auth.profile.role = "gestor"'
    col.updateRule = AUTENTICADO + ' && @request.auth.profile.role = "gestor"'
    // deleteRule: null — só superusuário.
    app.save(col)

    // ---- Registro único (idempotente) ------------------------------------
    let existente = null
    try {
      existente = app.findFirstRecordByFilter('configuracoes_gerais', 'chave = {:chave}', {
        chave: 'padrao',
      })
    } catch (_) {
      existente = null
    }
    if (!existente) {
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
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('configuracoes_gerais')
      app.delete(col)
    } catch (_) {
      // já não existe — rollback idempotente
    }
  },
)
