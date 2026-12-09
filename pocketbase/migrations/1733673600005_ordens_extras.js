/// <reference path="../pb_data/types.d.ts" />
// Módulo 6 parte 1: campo `extras` (json) na coleção ordens_servico para os
// dados da OS que não têm coluna própria (dados do cliente aprovados, itens
// adicionais, entregáveis conferidos, checklist, peças usadas etc.).
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('ordens_servico')
    let hasField = false
    try {
      hasField = collection.fields.getByName('extras') != null
    } catch {
      hasField = false
    }
    if (!hasField) {
      collection.fields.add(new JSONField({ name: 'extras' }))
      app.save(collection)
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('ordens_servico')
    let hasField = false
    try {
      hasField = collection.fields.getByName('extras') != null
    } catch {
      hasField = false
    }
    if (hasField) {
      collection.fields.removeByName('extras')
      app.save(collection)
    }
  },
)
