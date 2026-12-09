/**
 * Coleção `offline_media`: arquivos (fotos, assinaturas, PDFs) gerados no
 * aparelho do técnico e enviados pela fila offline. Cada item da fila
 * (`itemId`) tem no máximo um registro — índice único dá a idempotência do
 * reenvio (rede caiu depois do POST, duas abas sincronizando).
 *
 * Regras: qualquer usuário autenticado grava e lê; atualização/exclusão
 * ficam só para superusuário (o arquivo é imutável depois de enviado).
 */
migrate(
  (app) => {
    // Idempotente: se já existir (retry da migração), sai sem recriar.
    try {
      app.findCollectionByNameOrId('offline_media')
      return
    } catch (_) {
      // não existe ainda — cria abaixo
    }

    const collection = new Collection({
      name: 'offline_media',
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
        {
          name: 'file',
          type: 'file',
          maxSelect: 1,
          maxSize: 10485760,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_offline_media_item ON offline_media (itemId)',
        'CREATE INDEX idx_offline_media_order ON offline_media (orderId)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('offline_media')
      app.delete(collection)
    } catch (_) {
      // nada a reverter
    }
  },
)
