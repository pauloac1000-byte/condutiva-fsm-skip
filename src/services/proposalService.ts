import { exampleData, type Proposal, type ProposalStage } from '@/data/exampleData'
import { currentAccessContext, stripFinancial } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Proposal, ProposalStage }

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
function visibleProposals(profile: string): Proposal[] {
  if (profile === 'comercial') {
    return exampleData.proposals.filter(
      (proposal) => proposal.owner === exampleData.users[profile].name,
    )
  }
  if (profile === 'gestor') return exampleData.proposals
  return []
}

export const proposalService = {
  async list(): Promise<Proposal[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleProposals(context.profile)).map((proposal) =>
      stripFinancial(proposal, context),
    )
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
