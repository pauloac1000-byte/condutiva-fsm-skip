/// <reference path="../typings.d.ts" />
/**
 * Migração 1733673600005 — campos de conferência do quadro de entregáveis.
 * A camada de gravação (reviewRemote) grava status, quem anexou/validou e a
 * justificativa de devolução por linha em ordem_entregaveis. Idempotente:
 * só adiciona o campo quando ele ainda não existe na coleção.
 */
migrate(
  (app) => {
    const entregaveis = app.findCollectionByNameOrId('ordem_entregaveis')
    const textFields = [
      'status',
      'anexado_por',
      'anexado_em',
      'conferido_por',
      'conferido_em',
      'motivo_devolucao',
      'devolvido_por',
      'devolvido_em',
    ]
    for (const name of textFields) {
      if (!entregaveis.fields.getByName(name)) {
        entregaveis.fields.add(new TextField({ name }))
      }
    }
    app.save(entregaveis)
  },
  (app) => {
    const entregaveis = app.findCollectionByNameOrId('ordem_entregaveis')
    const textFields = [
      'status',
      'anexado_por',
      'anexado_em',
      'motivo_devolucao',
      'devolvido_por',
      'devolvido_em',
    ]
    for (const name of textFields) {
      const field = entregaveis.fields.getByName(name)
      if (field) entregaveis.fields.removeByName(name)
    }
    app.save(entregaveis)
  },
)
