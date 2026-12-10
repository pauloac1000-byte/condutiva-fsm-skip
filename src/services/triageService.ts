import { exampleData } from '@/data/demoData'
import {
  TRIAGE_SCRIPTS,
  type Asset,
  type AssetTriageSolution,
  type AssetType,
  type RemoteTriageRecord,
  type ServiceOrder,
  type TriageOutcome,
  type TriageQuestion,
} from '@/services/domainTypes'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { TriageOutcome, TriageQuestion }

/** OS anterior que já passou pelo ativo — linha do tempo para a triagem. */
export interface AssetTriageHistoryItem {
  id: string
  number: string
  type: ServiceOrder['type']
  status: ServiceOrder['status']
  openedAt: string
  description: string
  /** Último evento do histórico da OS anterior, quando houver. */
  lastEvent?: string
}

/** Ativo + histórico + soluções semelhantes para a tela de triagem. */
export interface TriageContextData {
  asset: {
    id: string
    type: AssetType
    model: string
    serialNumber: string
    installationPoint?: string
    controllerModel?: string
  }
  history: AssetTriageHistoryItem[]
  matches: AssetTriageSolution[]
  script: TriageQuestion[]
  scriptType: AssetType
}

const STOP_WORDS = new Set([
  'a',
  'à',
  'ao',
  'aos',
  'as',
  'às',
  'com',
  'como',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'ou',
  'para',
  'que',
  'se',
  'sem',
  'um',
  'uma',
  'uns',
  'durante',
  'após',
  'depois',
  'sobre',
  'por',
  'pelo',
  'pela',
  'esta',
  'este',
  'está',
  'estava',
  'foi',
  'relata',
  'relato',
  'cliente',
  'operador',
  'ativo',
  'equipamento',
  'fios',
])

const MIN_TERM_LENGTH = 4

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Palavras-chave do sintoma atual: termos relevantes da descrição + modelo. */
function symptomKeywords(description: string, model?: string): string[] {
  const modelTerms = (model ?? '')
    .split(/[^a-z0-9]+/i)
    .map(normalize)
    .filter((term) => term.length >= MIN_TERM_LENGTH && !/^\d+$/.test(term))
  const descriptionTerms = normalize(description)
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= MIN_TERM_LENGTH && !STOP_WORDS.has(term))
  return [...new Set([...modelTerms, ...descriptionTerms])]
}

/** Quantos termos do sintoma atual aparecem no sintoma anterior. */
function symptomOverlap(keywords: string[], previousSymptom: string): number {
  const normalizedPrevious = normalize(previousSymptom)
  return keywords.filter((keyword) => normalizedPrevious.includes(keyword)).length
}

function findAsset(assetId: string): Asset {
  const asset = exampleData.assets.find((item) => item.id === assetId)
  if (!asset) throw new ValidationError('A ordem de serviço não tem ativo vinculado.')
  return asset
}

function assetTriageContext(order: ServiceOrder): TriageContextData {
  const asset = findAsset(order.assetId ?? '')
  const controller = asset.controllerId
    ? exampleData.assets.find((item) => item.id === asset.controllerId)
    : undefined

  // (a) Histórico do ativo: todas as OS anteriores dele, mais recentes primeiro.
  const history: AssetTriageHistoryItem[] = cloneValue(
    exampleData.orders
      .filter((item) => item.assetId === asset.id && item.id !== order.id)
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .map((item) => ({
        id: item.id,
        number: item.id,
        type: item.type,
        status: item.status,
        openedAt: item.openedAt,
        description: item.description,
        lastEvent: item.history.at(-1)?.event,
      })),
  )

  // (b) Soluções de OS anteriores com o MESMO modelo e sintoma semelhante
  // (match simples por palavras-chave do sintoma + modelo; sem IA).
  const keywords = symptomKeywords(order.description, asset.model)
  const matches: AssetTriageSolution[] = exampleData.triageSolutions
    .filter((solution) => solution.model === asset.model)
    .map((solution) => ({ solution, score: symptomOverlap(keywords, solution.symptom) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.solution.resolvedAt.localeCompare(a.solution.resolvedAt))
    .map((entry) => cloneValue(entry.solution))

  return {
    asset: {
      id: asset.id,
      type: asset.type,
      model: asset.model,
      serialNumber: asset.serialNumber,
      installationPoint: asset.installationPoint,
      controllerModel: controller?.model,
    },
    history,
    matches,
    script: TRIAGE_SCRIPTS[asset.type] ?? TRIAGE_SCRIPTS.Outro,
    scriptType: asset.type,
  }
}

/**
 * Resultado da triagem remota registrado na OS, já com o id dela.
 */
export interface TriageResultRecord extends RemoteTriageRecord {
  orderId: string
}

function requireTriageOperator(order: ServiceOrder, context: AccessContext): void {
  if (!canViewOrder(context, order)) {
    throw new PermissionDeniedError('Esta ordem de serviço não está disponível para o seu perfil.')
  }
  // A triagem é operada por Gestor e Líder Técnico; o Comercial visualiza;
  // técnico e parceiro não acessam.
  if (context.profile === 'tecnico' || context.profile === 'parceiro') {
    throw new PermissionDeniedError('A triagem remota não está disponível para o seu perfil.')
  }
  if (order.status !== 'Em triagem') {
    throw new ValidationError('A triagem remota só está disponível para ordens em triagem.')
  }
  if (!order.assetId) {
    throw new ValidationError('Esta ordem de serviço não tem ativo vinculado para triar.')
  }
}

/**
 * Move a OS conforme o resultado da triagem, respeitando a regra de conclusão
 * vigente: "Resolvido remotamente" fecha a OS sem deslocamento — a própria
 * triagem registra a conferência dos entregáveis (a solução remota é o
 * serviço executado), o que permite concluir aqui mesmo, por Gestor/Líder.
 */
function applyOutcomeStatus(
  order: ServiceOrder,
  outcome: TriageOutcome,
  context: AccessContext,
): void {
  if (outcome === 'Resolvido remotamente') {
    if (context.profile !== 'gestor' && context.profile !== 'lider') {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor pode concluir a ordem por triagem remota.',
      )
    }
    const checkedAt = new Date().toISOString()
    const conferido = { checked: true, checkedBy: context.userName, checkedAt }
    order.deliverables = {
      'relatorio-servico': { ...conferido },
      'aceite-cliente': { ...conferido },
      'laudo-calibracao': { ...conferido },
    }
    order.concludedAt = checkedAt.slice(0, 10)
    order.status = 'Concluída'
    return
  }
  if (outcome === 'Precisa de visita') {
    order.status = 'Agendada'
    return
  }
  order.status = 'Aguardando peça'
}

export const triageService = {
  /**
   * Dado o ativo de uma OS, retorna o contexto de triagem remota: histórico
   * do ativo, soluções de OS anteriores com o mesmo modelo e sintoma
   * semelhante e o roteiro de perguntas do tipo de equipamento.
   */
  async getContext(orderId: string): Promise<TriageContextData> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new ValidationError('Ordem de serviço não encontrada.')
    requireTriageOperator(order, context)
    return assetTriageContext(order)
  },

  /**
   * Registra o resultado da triagem remota na OS (histórico com data, hora e
   * usuário) e move a OS conforme a escolha: "Resolvido remotamente" conclui
   * sem deslocamento (Gestor/Líder, com entregáveis conferidos), "Precisa de
   * visita" vai para "Agendada" e "Precisa de peça" para "Aguardando peça".
   */
  async recordResult(
    orderId: string,
    input: {
      outcome: TriageOutcome
      answers?: Array<{ question: string; answer: string }>
      note?: string
    },
  ): Promise<TriageResultRecord> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new ValidationError('Ordem de serviço não encontrada.')
    requireTriageOperator(order, context)
    if (context.profile !== 'gestor' && context.profile !== 'lider') {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor registra o resultado da triagem. O Comercial pode visualizar.',
      )
    }

    const answered = (input.answers ?? []).filter(
      (item) => item.question.trim() !== '' && item.answer.trim() !== '',
    )
    const note = input.note?.trim() || undefined
    const record: RemoteTriageRecord = {
      outcome: input.outcome,
      recordedAt: new Date().toISOString(),
      recordedBy: context.userName,
      answers: answered.length > 0 ? answered : undefined,
      note,
    }

    const previousStatus = order.status
    order.remoteTriage = record
    const answeredSummary =
      answered.length > 0 ? `; roteiro com ${answered.length} pergunta(s) respondida(s)` : ''
    const noteSummary = note ? ` — ${note}` : ''
    order.history.push({
      id: `${order.id}-TH${Date.now()}`,
      date: record.recordedAt,
      event: `registrou o resultado da triagem remota: ${record.outcome}${answeredSummary}${noteSummary}`,
      author: record.recordedBy,
    })

    applyOutcomeStatus(order, input.outcome, context)
    if (order.status !== previousStatus) {
      order.history.push({
        id: `${order.id}-TH${Date.now() + 1}`,
        date: new Date().toISOString(),
        event: `mudou o status de ${previousStatus} para ${order.status}`,
        author: record.recordedBy,
      })
    }
    return { ...cloneValue(record), orderId: order.id }
  },
}
