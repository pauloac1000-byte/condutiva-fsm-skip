/**
 * Coleção `sync_log`: registro no servidor de cada item da fila offline já
 * sincronizado. Dá duas garantias:
 *
 * - IDEMPOTÊNCIA: índice único em (orderId, itemId) — se a mesma tentativa de
 *   sincronização chegar duas vezes (rede caiu depois do POST, reenvio de duas
 *   abas), o segundo POST é rejeitado (400) e o cliente trata como "já
 *   enviado", sem duplicar o registro na OS.
 * - RASTREABILIDADE: um evento por item com tipo, autor, OS e momento.
 *
 * Regras de acesso: qualquer usuário autenticado grava os próprios eventos;
 * leitura também autenticada (o filtro por OS do painel já é feito no app).
 */
migrate(
  (app) => {
    // Idempotente: se já existir (retry da migração), sai sem recriar.
    try {
      app.findCollectionByNameOrId('sync_log')
      return
    } catch (_) {
      // não existe ainda — cria abaixo
    }

    const collection = new Collection({
      name: 'sync_log',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'orderId', type: 'text', required: true },
        { name: 'itemId', type: 'text', required: true },
        { name: 'kind', type: 'text', required: true },
        { name: 'savedBy', type: 'text', required: true },
        { name: 'conflict', type: 'bool' },
        { name: 'syncedAt', type: 'date', required: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_sync_log_order_item ON sync_log (orderId, itemId)',
        'CREATE INDEX idx_sync_log_order ON sync_log (orderId)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('sync_log')
      app.delete(collection)
    } catch (_) {
      // nada a reverter
    }
  },
)
