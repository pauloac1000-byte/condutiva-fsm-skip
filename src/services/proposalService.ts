import { exampleData, type Proposal, type ProposalStage } from '@/data/exampleData'
import type { ServiceOrder } from '@/services/orderService'
import { currentAccessContext, stripFinancial, type AccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Proposal, ProposalStage }

/**
 * Indica se a proposta já teve uma OS aberta a partir dela.
 * A abertura é registrada pelo orderService na descrição/notas internas da ordem.
 */
export function proposalHasOpenOrder(proposalId: string): boolean {
  return exampleData.orders.some(
    (order) =>
      order.internalNotes?.includes(`proposta ${proposalId}`) ||
      order.description?.includes(`proposta ${proposalId}`),
  )
}

const stages: ProposalStage[] = [
  'Contato',
  'Qualificação',
  'Proposta Enviada',
  'Negociação',
  'Fechada',
]

/**
 * Propostas visíveis por perfil:
 * - comercial: apenas as próprias propostas
 * - gestor: todas
 * - lider/tecnico/parceiro: nenhuma (o funil comercial não faz parte da operação de campo)
 */
function visibleProposals(context: AccessContext): Proposal[] {
  if (context.profile === 'comercial') {
    return exampleData.proposals.filter((proposal) => proposal.owner === context.userName)
  }
  if (context.profile === 'gestor') return exampleData.proposals
  return []
}

export const proposalService = {
  async list(): Promise<Proposal[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleProposals(context)).map((proposal) => ({
      ...stripFinancial(proposal, context),
      hasOpenedOrder: proposalHasOpenOrder(proposal.id),
    }))
  },

  async getFunnel(): Promise<Array<{ stage: ProposalStage; count: number; value: number }>> {
    await simulateLatency()
    const context = currentAccessContext()
    const proposals = visibleProposals(context.profile)
    return stages.map((stage) => {
      const matching = proposals.filter((proposal) => proposal.stage === stage)
      const value = matching.reduce((total, proposal) => total + proposal.value, 0)
      return {
        stage,
        count: matching.length,
        value: context.access.financial ? value : 0,
      }
    })
  },
}
