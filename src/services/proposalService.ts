import { exampleData, type Proposal, type ProposalStage } from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Proposal, ProposalStage }

const stages: ProposalStage[] = [
  'Contato',
  'Qualificação',
  'Proposta Enviada',
  'Negociação',
  'Fechada',
]

export const proposalService = {
  async list(): Promise<Proposal[]> {
    await simulateLatency()
    return cloneValue(exampleData.proposals)
  },

  async getFunnel(): Promise<Array<{ stage: ProposalStage; count: number; value: number }>> {
    await simulateLatency()
    return stages.map((stage) => {
      const proposals = exampleData.proposals.filter((proposal) => proposal.stage === stage)
      return {
        stage,
        count: proposals.length,
        value: proposals.reduce((total, proposal) => total + proposal.value, 0),
      }
    })
  },
}
