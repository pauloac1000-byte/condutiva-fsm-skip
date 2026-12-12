/// <reference path="../typings.d.ts" />
/**
 * Migração 1733673600023 — redução do conjunto de status da OS para 7:
 * Aberta, Agendada, Em execução, Aguardando peça, Concluída, Faturada, Cancelada.
 *
 * Remapeamento (o campo status de ordens_servico é texto simples, sem enum):
 *   'Em triagem'              → 'Aberta'
 *   'A caminho'               → 'Agendada'
 *   'Aguardando entregáveis'  → 'Em execução'
 *   'Devolvida para correção' → 'Em execução'
 *   'Em conferência'          → 'Concluída' (com validacao_pendente=true:
 *                               a conferência do Gestor/Líder vira o selo
 *                               "Validada" quando validationPending=false)
 *
 * Idempotente: só grava quando o registro ainda tem um status antigo.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('ordens_servico')

    const remap = {
      'Em triagem': 'Aberta',
      'A caminho': 'Agendada',
      'Aguardando entregáveis': 'Em execução',
      'Devolvida para correção': 'Em execução',
      'Em conferência': 'Concluída',
    }
    const oldStatuses = Object.keys(remap)

    const records = app.findRecordsByFilter(collection.id, 'status ?!= ""', '', 0, 0)
    for (const record of records) {
      const current = record.getString('status')
      if (!oldStatuses.includes(current)) continue

      record.set('status', remap[current])
      // OS que vieram de 'Em conferência' permanecem aguardando a validação
      // (selo "Validada" só depois da conferência do Gestor/Líder).
      if (current === 'Em conferência') {
        record.set('validacao_pendente', true)
      }
      app.save(record)
    }
  },
  (app) => {
    // Reverso: retorna apenas os remapeamentos não ambíguos. OS movidas para
    // 'Em execução' não têm origem única ('Aguardando entregáveis' ou
    // 'Devolvida para correção'), então ficam onde estão.
    const collection = app.findCollectionByNameOrId('ordens_servico')
    const records = app.findRecordsByFilter(collection.id, 'status ?!= ""', '', 0, 0)
    const reverse = {
      Aberta: 'Em triagem',
      Agendada: 'A caminho',
      Concluída: 'Em conferência',
    }
    for (const record of records) {
      const current = record.getString('status')
      if (!(current in reverse)) continue
      record.set('status', reverse[current])
      if (current === 'Concluída') {
        record.set('validacao_pendente', true)
      }
      app.save(record)
    }
  },
)
