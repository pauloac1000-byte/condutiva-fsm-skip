export const PROFILE_ROLES = ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro'] as const
export type ProfileRole = (typeof PROFILE_ROLES)[number]

export type OrderStatus =
  | 'Aberta'
  | 'Em triagem'
  | 'Agendada'
  | 'A caminho'
  | 'Em execução'
  | 'Aguardando peça'
  | 'Aguardando entregáveis'
  | 'Em conferência'
  | 'Devolvida para correção'
  | 'Concluída'
  | 'Faturada'
  | 'Cancelada'
export type Priority = 'Baixa' | 'Média' | 'Alta' | 'Crítica'
export type ServiceType =
  | 'Instalação de Sensores'
  | 'Comissionamento de Automação'
  | 'Manutenção de Painel Elétrico'
  | 'Laudo Técnico'
  | 'Calibração'
export type ProposalStage =
  | 'Contato'
  | 'Qualificação'
  | 'Proposta Enviada'
  | 'Negociação'
  | 'Fechada'

/**
 * Origem da abertura da OS (de onde veio o pedido de atendimento).
 */
export type OrderOrigin =
  | 'Proposta aceita'
  | 'E-mail'
  | 'WhatsApp'
  | 'Telefone'
  | 'Portal'
  | 'Preventiva'

/** Opções de origem da OS, na ordem exibida. */
export const ORDER_ORIGIN_OPTIONS: OrderOrigin[] = [
  'Proposta aceita',
  'E-mail',
  'WhatsApp',
  'Telefone',
  'Portal',
  'Preventiva',
]

/**
 * Prazo padrão (em dias) para OS de modalidade "Garantia", contado da abertura.
 * Constante editável: pré-preenche a data na Nova OS e na importação,
 * permitindo ajuste antes de gravar.
 */
export const GARANTIA_DEFAULT_DEADLINE_DAYS = 30

/**
 * Prioridades da OS com o rótulo exibido: a prioridade "Crítica" aparece
 * na operação como "Parada de produção".
 */
export const PRIORITY_OPTIONS: Array<{ value: Priority; label: string }> = [
  { value: 'Baixa', label: 'Baixa' },
  { value: 'Média', label: 'Média' },
  { value: 'Alta', label: 'Alta' },
  { value: 'Crítica', label: 'Parada de produção' },
]

/** Rótulo de exibição da prioridade ("Crítica" → "Parada de produção"). */
export function priorityLabel(priority: Priority): string {
  return PRIORITY_OPTIONS.find((option) => option.value === priority)?.label ?? priority
}

export interface AccessMatrix {
  financial: boolean
  technicalDetails: boolean
  internalNotes: boolean
  canReassign: boolean
  canChangePriority: boolean
  canValidatePartner: boolean
  widgets: string[]
}

export interface SimulatedUser {
  id: string
  profile: ProfileRole
  profileName: string
  name: string
  initials: string
  email: string
  region: string
  technicianId?: string
  description: string
}

export type ClientSegment = 'Concreto' | 'Ração' | 'Cimento' | 'Química' | 'Mineração' | 'Agro'

/** Tipos de ativo Condutiva instalados em campo. */
export type AssetType =
  | 'Sensor de Umidade'
  | 'Controlador'
  | 'Painel Elétrico'
  | 'Supervisório'
  | 'Outro'

/** Opções do formulário de ativo (mesma ordem exibida na tela). */
export const ASSET_TYPE_OPTIONS: AssetType[] = [
  'Sensor de Umidade',
  'Controlador',
  'Painel Elétrico',
  'Supervisório',
  'Outro',
]

/** Segmentos atendidos pela Condutiva (opções do formulário de cliente). */
export const SEGMENT_OPTIONS: ClientSegment[] = [
  'Concreto',
  'Ração',
  'Cimento',
  'Química',
  'Mineração',
  'Agro',
]

export interface Client {
  id: string
  /** Razão social. */
  name: string
  cnpj: string
  /** Código do cliente no ERP M8. */
  erpCode: string
  segment: ClientSegment
  city: string
  state: string
  contact: string
  phone: string
  status: 'Ativo' | 'Prospect' | 'Inativo'
  createdAt: string
}

/** Planta (unidade) onde a Condutiva atende, vinculada a um cliente. */
export interface Plant {
  id: string
  clientId: string
  name: string
  address: string
  city: string
  state: string
  latitude?: number
  longitude?: number
  /** Horário de acesso permitido na unidade. */
  accessHours: string
  /** Exigências de segurança (NRs, integração). */
  securityRequirements: string
  /**
   * E-mail do responsável pela planta — destinatário do aceite por e-mail.
   * Opcional: quando vazio, o técnico informa o e-mail na coleta.
   */
  contactEmail?: string
}

export interface Technician {
  id: string
  name: string
  type: 'Interno' | 'Parceiro'
  specialty: 'Sensores de Umidade' | 'Automação Industrial' | 'Painéis Elétricos'
  region: string
  utilization: number
  activeOrders: number
  email: string
}

export interface HistoryEntry {
  id: string
  date: string
  event: string
  author: string
}

/** UFs brasileiras (estados atendidos e filtros da equipe). */
export const UF_OPTIONS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const

/** Habilidade da matriz técnica: tipo de equipamento dominado. */
export interface TeamSkill {
  type: AssetType
  /** 1 = básico/auxiliar, 2 = pleno/executa, 3 = especialista/lidera. */
  level: 1 | 2 | 3
}

/** Certificação da pessoa, com data de validade. */
export interface TeamCertification {
  id: string
  /** Ex.: NR-10, NR-35, NR-12, Integração de cliente (tipo livre permitido). */
  type: string
  /** Validade, no formato AAAA-MM-DD. */
  expiresAt: string
}

/**
 * Pessoa da equipe de campo: técnico interno ou parceiro terceirizado.
 * O vínculo com o login simulado é feito por loginProfile.
 */
export interface TeamMember {
  id: string
  name: string
  type: 'Interno' | 'Parceiro'
  /** Cidade base de deslocamento. */
  baseCity: string
  /** UFs atendidas. */
  states: string[]
  /** Custo da hora técnica (R$/h) — visível apenas para o gestor. */
  costPerHour?: number
  /** Custo por quilômetro rodado (R$/km) — visível apenas para o gestor. */
  costPerKm?: number
  /** Diária de viagem (R$/dia) — visível apenas para o gestor. */
  travelDayRate?: number
  phone: string
  email: string
  /** Perfil do seletor simulado correspondente a esta pessoa. */
  loginProfile?: ProfileRole
  skills: TeamSkill[]
  certifications: TeamCertification[]
  /** Soft delete: pessoa desativada sai da operação, mas fica no histórico. */
  active: boolean
  createdAt: string
}

/**
 * Ativo Condutiva instalado em um cliente/planta (sensor, controlador,
 * painel elétrico, supervisório ou outro equipamento).
 */
export interface Asset {
  id: string
  plantId: string
  type: AssetType
  /** Modelo e variante, ex.: "SG4200 6 fios cilíndrico". */
  model: string
  serialNumber: string
  installedAt: string
  warrantyUntil?: string
  /** Versão de programa/firmware, ex.: "Consec 7.1". */
  programVersion?: string
  /** Obrigatório para sensor de umidade: onde está instalado na planta. */
  installationPoint?: string
  /** Obrigatório para sensor de umidade: controlador ao qual está ligado. */
  controllerId?: string
  notes?: string
  createdAt: string
}

/**
 * Modalidade do atendimento da OS — separação do atendimento em 8 tipos fixos.
 */
export type ServiceModality =
  | 'Garantia'
  | 'Serviços Extras'
  | 'Instalação Técnica'
  | 'Atendimento Técnico'
  | 'Visita Comercial'
  | 'Homologação & Desenvolvimento'
  | 'Atendimento Remoto'
  | 'Contrato de Serviço'

/** As 8 modalidades, na ordem de exibição. */
export const MODALITY_OPTIONS: ServiceModality[] = [
  'Garantia',
  'Serviços Extras',
  'Instalação Técnica',
  'Atendimento Técnico',
  'Visita Comercial',
  'Homologação & Desenvolvimento',
  'Atendimento Remoto',
  'Contrato de Serviço',
]

/**
 * Modalidades avulsas: o prazo é o combinado com o cliente na proposta,
 * sem SLA contratual.
 */
export const AGREED_DEADLINE_MODALITIES: ServiceModality[] = [
  'Serviços Extras',
  'Instalação Técnica',
  'Atendimento Técnico',
  'Visita Comercial',
  'Homologação & Desenvolvimento',
  'Atendimento Remoto',
]

/** SLA por prioridade, em horas úteis (existe apenas em contratos). */
export interface ContractSla {
  priority: Priority
  /** Primeira resposta, em horas úteis. */
  firstResponseHours: number
  /** Solução, em horas úteis. */
  resolutionHours: number
}

/** Contrato de serviço: nova unidade de negócios da Condutiva. */
export interface Contract {
  id: string
  clientId: string
  /** Plantas do cliente cobertas pelo contrato. */
  plantIds: string[]
  /** Vigência, no formato AAAA-MM-DD. */
  startsAt: string
  endsAt: string
  /** Valor mensal (R$). */
  monthlyValue: number
  /** Visitas preventivas por ano. */
  preventiveVisitsPerYear: number
  /** SLA por prioridade (primeira resposta e solução, em horas úteis). */
  sla: ContractSla[]
  createdAt: string
}

/** Item adicional solicitado fora do escopo contratado da proposta. */
export interface AdditionalItem {
  id: string
  description: string
  /** Horas estimadas do adicional. */
  hours?: number
  /** Valor do adicional (oculto/zerado para perfis sem acesso financeiro). */
  value?: number
  status: 'Pendente de Aprovação' | 'Aprovado' | 'Recusado'
  /** Quem solicitou (técnico/líder). */
  requestedBy: string
  requestedAt: string
  /** Motivo da recusa ou observação da decisão. */
  decisionNote?: string
  decidedBy?: string
  decidedAt?: string
}

/** Estado de um item do quadro de entregáveis da OS. */
export type DeliverableItemStatus = 'Pendente' | 'Anexado' | 'Validado' | 'Devolvido'

/** Item do quadro de entregáveis, persistido na própria OS. */
export interface DeliverableItemState {
  status: DeliverableItemStatus
  attachedBy?: string
  attachedAt?: string
  validatedBy?: string
  validatedAt?: string
  /** Justificativa da devolução (o técnico vê em vermelho o motivo). */
  returnReason?: string
  returnedBy?: string
  returnedAt?: string
}

/** Peça usada na execução da OS, registrada antes do envio para conferência. */
export interface UsedPartItem {
  id: string
  name: string
  quantity: number
}

/* ------------------------------------------------------------------ */
/* Relatório de serviço (RS)                                           */
/* ------------------------------------------------------------------ */

/** Tipo de tempo marcado em cada registro do diário do relatório. */
export type ReportTimeType = 'deslocamento' | 'integração e espera do cliente' | 'execução'

/** Registro de um dia do diário do relatório (com tipo de tempo marcado). */
export interface ReportJournalEntry {
  id: string
  description: string
  timeType: ReportTimeType
}

/** Dia do diário do relatório; exibido como "dd/MM/aaaa (Dia-da-semana)". */
export interface ReportJournalDay {
  id: string
  /** Data do dia, no formato AAAA-MM-DD. */
  date: string
  entries: ReportJournalEntry[]
}

/** Foto/figura do relatório, exibida como "Fig.N: <legenda>". */
export interface ReportFigure {
  id: string
  caption: string
  /** Imagem (dataURL JPEG quando disponível para embutir no PDF). */
  dataUrl?: string
}

/** Estado do Relatório de Serviço na OS. */
export type ServiceReportStatus = 'rascunho' | 'confirmado' | 'devolvido'

/**
 * Modelo do Relatório de Serviço (RS): gerado a partir dos registros da OS
 * ou importado de um relatório feito no Plantec. Confirmado, trava a edição
 * do técnico; correção só via devolução do Líder Técnico.
 */
export interface ServiceReportModel {
  /** Numeração RS-AAAA-0001 (atribuída na geração/declaração). */
  number: string
  /** Origem do conteúdo: gerado pela OS ou importado do Plantec. */
  source: 'gerado' | 'plantec'
  /** Nome do arquivo importado (quando source é "plantec"). */
  importFileName?: string
  /** Considerações registradas pelo cliente no aceite do relatório. */
  clientConsiderations?: string
  /** Nome de quem assina (cliente). */
  signerName?: string
  /** Cargo/Função de quem assina (cliente). */
  signerRole?: string
  title: string
  clientName: string
  plantName: string
  periodStart?: string
  periodEnd?: string
  technicianName: string
  orderNumber: string
  activities: string[]
  equipment: string[]
  journal: ReportJournalDay[]
  figures: ReportFigure[]
  signatureDataUrl?: string
  status: ServiceReportStatus
  confirmedBy?: string
  confirmedAt?: string
  /** Justificativa da devolução pelo Líder Técnico (técnico vê em vermelho). */
  returnReason?: string
  returnedBy?: string
  returnedAt?: string
}

/** Valor de um campo do laudo de calibração: preenchido ou "NA" (não se aplica). */
export interface CalibrationNaValue<T = string> {
  na: boolean
  value: T
}

/** Tipo de sonda coberta pelo laudo: de produto (grãos) ou de concreto. */
export type CalibrationProbeKind = 'sonda' | 'concreto'

/** Alvo da sonda de concreto: misturador ou um agregado específico. */
export type CalibrationProbeTarget = 'misturador' | 'agregado'

/**
 * Laudo de calibração de um sensor da OS (um por sensor calibrado). O técnico
 * anexa o PDF, o texto é extraído client-side e auto-completa os campos num
 * painel de revisão; ao confirmar, fica travado — correção apenas por
 * devolução do Líder Técnico, com justificativa.
 */
export interface CalibrationReportRecord {
  id: string
  /** Entregável correspondente no quadro ("laudo:<assetId>" ou "laudo:geral"). */
  sensorId: string
  sensorLabel: string
  /** Título no padrão "Calibração sonda Ponto - Produto". */
  title: string
  point: string
  product: string
  probeKind: CalibrationProbeKind
  probeTarget?: CalibrationProbeTarget
  /** Quando o alvo é agregado: areia fina, areia grossa, pó de pedra… */
  aggregateType?: string
  /** Método de calibração (ex.: gravimétrica). */
  calibrationMethod?: string
  companyName: string
  unitName: string
  technicianName: string
  periodStart?: string
  periodEnd?: string
  equipmentUsed?: string
  referenceEquipment?: string
  samples: CalibrationNaValue<number>
  humidityMin: CalibrationNaValue<number>
  humidityMax: CalibrationNaValue<number>
  stdDeviation: CalibrationNaValue<number>
  uncertainty: CalibrationNaValue<number>
  gain: CalibrationNaValue<number>
  offset: CalibrationNaValue<number>
  tempFactor: CalibrationNaValue<number>
  warranty: CalibrationNaValue
  observations: CalibrationNaValue
  /** Nome do PDF anexado (origem da extração). */
  fileName?: string
  status: ServiceReportStatus
  confirmedBy?: string
  confirmedAt?: string
  /** Justificativa da devolução pelo Líder Técnico (técnico vê em vermelho). */
  returnReason?: string
  returnedBy?: string
  returnedAt?: string
  createdAt: string
  createdBy: string
  /** Divergências apontadas na conferência (empresa/unidade x OS). */
  warnings: string[]
}

/**
 * Opção de aceite incontestável do cliente: assinatura direta no aparelho
 * (primeira opção, sem internet) ou aceite por e-mail (segunda opção, quando
 * não houve assinatura — risco maior e exige aprovação do Líder Técnico).
 */
export type AcceptanceMethod = 'assinatura' | 'email'

/** Estado de aprovação do aceite por e-mail (alçada do Líder Técnico). */
export type AcceptanceEmailApproval = 'pendente' | 'aprovado' | 'reprovado'

/** @deprecated Legado de nomenclatura — usar OrderPendency (mesma forma). */
export type AcceptancePendency = OrderPendency

/**
 * Registro de aceite do cliente na OS (histórico imutável de tentativas).
 * Guarda quem, quando, qual opção, motivo, ressalvas, documentos e versão.
 */
export interface AcceptanceRecord {
  id: string
  method: AcceptanceMethod
  collectedBy: string
  collectedAt: string
  /** Considerações do cliente (texto livre do bloco final do relatório). */
  clientConsiderations?: string
  /** Nome e cargo de quem assinou (aceite por assinatura). */
  signerName?: string
  signerRole?: string
  /** DataURL da assinatura desenhada (canvas). */
  signatureDataUrl?: string
  /** Momento do registro (data + hora), em ISO. */
  timestamp: string
  /** Localização GPS capturada no aceite (ou "localização não disponível"). */
  locationText: string
  locationLat?: number
  locationLng?: number
  /** Aceite por e-mail: motivo de não ter colhido a assinatura. */
  emailReason?: string
  /** Aceite por e-mail: destinatário (contato da planta ou informado). */
  recipientEmail?: string
  /** Aceite por e-mail: token único do link de aceite (simulado localmente). */
  emailToken?: string
  /** Versão/hash simples do conteúdo aceito (relatório + laudos). */
  documentsHash?: string
  /** Documentos enviados/aceitos (ex.: "Relatório de serviço", "Laudo — ..."). */
  documents?: string[]
  /** Risco maior: aceite por e-mail exige aprovação do Líder Técnico. */
  emailApproval?: AcceptanceEmailApproval
  emailApprovedBy?: string
  emailApprovedAt?: string
  /** Ressalva registrada no aceite (vira pendência quando preenchida). */
  reservations?: string
  /** Pendência aberta a partir da ressalva (quando houver). */
  pendencyId?: string
}

/** Pendência operacional da OS (gerada por ressalva de aceite). */
export interface OrderPendency {
  id: string
  /** Origem da pendência (ex.: "Ressalva do aceite do cliente"). */
  source: 'aceite'
  description: string
  openedAt: string
  openedBy: string
  resolvedAt?: string
  resolvedBy?: string
  resolution?: string
  /** true quando a pendência foi tratada e encerrada. */
  resolved: boolean
}

export interface ServiceOrder {
  id: string
  clientId: string
  type: ServiceType
  /** Modalidade do atendimento (uma das 8 opções fixas). */
  modality?: ServiceModality
  /** Contrato de serviço vinculado (apenas modalidade "Contrato de Serviço"). */
  contractId?: string
  /** Prazo combinado com o cliente na proposta (modalidades avulsas). */
  proposalDeadline?: string
  status: OrderStatus
  priority: Priority
  technicianId?: string
  openedAt: string
  scheduledAt?: string
  deadline: string
  concludedAt?: string
  value: number
  location: string
  /** Dados do cliente aprovados do cadastro no momento da abertura da OS. */
  clientName?: string
  clientCnpj?: string
  clientErpCode?: string
  plantId?: string
  plantName?: string
  plantAddress?: string
  /** Ativo Condutiva objeto da OS (histórico do ativo). */
  assetId?: string
  /** Atividades a executar (multi-seleção; tipos fixos do relatório de serviço). */
  activities?: ReportActivityType[]
  /** Produto calibrado quando alguma atividade é calibração (ex.: milho). */
  product?: string
  /** Origem da abertura da OS (proposta aceita, e-mail, WhatsApp…). */
  origin?: OrderOrigin
  /** Proposta comercial que originou a OS (quando aberta por proposta aceita). */
  proposalId?: string
  /** Número da OS no ERP M8. */
  erpOrderNumber?: string
  /** Vendedor responsável pela proposta. */
  salesperson?: string
  /** Escopo contratado na proposta (texto). */
  contractedScope?: string
  /** Horas previstas de serviço. */
  plannedHours?: number
  /** Deslocamento previsto, em horas. */
  plannedTravelHours?: number
  /** Itens adicionais solicitados fora do escopo. */
  additionalItems?: AdditionalItem[]
  description: string
  internalNotes: string
  validationPending: boolean
  history: HistoryEntry[]
  /**
   * Conferência dos entregáveis obrigatórios (relatório de serviço, aceite do
   * cliente e laudo de calibração por sensor quando a OS tem calibração).
   * A conferência é pré-requisito para concluir a OS.
   */
  deliverables?: Partial<
    Record<
      'relatorio-servico' | 'aceite-cliente' | 'laudo-calibracao',
      {
        checked: boolean
        checkedBy?: string
        checkedAt?: string
      }
    >
  >
  /**
   * Quadro de entregáveis da OS: relatório de serviço e evidência de aceite
   * sempre; um laudo por sensor calibrado quando a OS tem calibração. Cada
   * item tem status Pendente, Anexado, Validado ou Devolvido (com motivo).
   */
  deliverableItems?: Record<string, DeliverableItemState>
  /** Peças usadas na execução (registradas antes do envio). */
  partsUsed?: UsedPartItem[]
  /** Horas trabalhadas (registradas antes do envio). */
  workHours?: number
  /** Passos do checklist já concluídos na execução. */
  checklistDone?: string[]
  /**
   * Histórico de aceite incontestável do cliente (assinatura direta ou
   * e-mail com aprovação do Líder). O último registro válido é o aceite.
   */
  acceptanceHistory?: AcceptanceRecord[]
  /** Pendências abertas na OS (ex.: ressalva do aceite) e suas tratativas.
   */
  pendencies?: OrderPendency[]
  /**
   * Relatório de Serviço (RS) da OS: gerado pela OS ou importado do Plantec.
   * Confirmado, é anexado ao entregável "Relatório de serviço" e trava a
   * edição; correção somente via devolução do Líder Técnico.
   */
  serviceReport?: ServiceReportModel
  /**
   * Laudos de calibração da OS (um por sensor calibrado). Anexados como PDF,
   * texto extraído client-side e confirmados pelo técnico; ficam travados —
   * correção apenas por devolução do Líder Técnico.
   */
  calibrationReports?: CalibrationReportRecord[]
  /** Resultado da triagem remota, quando a OS passou por ela. */
  remoteTriage?: RemoteTriageRecord
  /**
   * Conferência do Líder Técnico (reviewService): registro do envio de
   * relatório, laudos e aceite ao contato da planta na conclusão; e o aval
   * opcional do Gestor (não bloqueia o fechamento).
   */
  review?: OrderReviewRecord
}

/**
 * Registro da conferência do Líder Técnico: documentos enviados ao contato da
 * planta (registro no sistema — não há backend de e-mail neste projeto), aval
 * opcional do Gestor e o fechamento da OS.
 */
export interface OrderReviewRecord {
  /** Quando todos os entregáveis foram validados (fechamento automático). */
  concludedAt?: string
  concludedBy?: string
  /** Registro do envio dos documentos ao contato da planta cadastrado. */
  documentsSentAt?: string
  documentsSentTo?: string
  documentsSentBy?: string
  documents?: string[]
  /** Aval do Gestor: opcional, registrado quando o Líder pede. */
  managerReview?: {
    requestedAt: string
    requestedBy: string
    givenAt?: string
    givenBy?: string
    comment?: string
  }
}

export interface Proposal {
  id: string
  clientId: string
  title: string
  value: number
  stage: ProposalStage
  probability: number
  owner: string
  date: string
  /** Escopo contratado descrito na proposta. */
  scope?: string
  /** Horas previstas de serviço. */
  plannedHours?: number
  /** Deslocamento previsto, em horas. */
  plannedTravelHours?: number
}

export interface ScheduleItem {
  id: string
  orderId: string
  technicianId: string
  date: string
  shift: 'Manhã' | 'Tarde'
  startTime: string
  durationHours: number
}

export interface OperationalAlert {
  id: string
  type: 'SLA' | 'Estoque' | 'Garantia' | 'Equipe' | 'Proposta' | 'Conflito' | 'Laudo'
  severity: 'info' | 'warning' | 'danger'
  title: string
  description: string
  date: string
  read: boolean
  /** Para alertas de Equipe: perfil de login da pessoa citada. */
  teamProfile?: ProfileRole
}

/**
 * Passo do checklist de execução de um tipo de serviço.
 * Cada passo pode exigir foto e/ou medição como evidência.
 */
export interface ServiceCatalogStep {
  id: string
  /** Descrição do passo (texto livre). */
  text: string
  /** O passo exige foto como evidência? */
  requirePhoto: boolean
  /** O passo exige medição/leitura registrada? */
  requireMeasurement: boolean
}

/** Tipo de serviço do catálogo (não confundir com ServiceType das OS). */
export interface ServiceCatalogItem {
  id: string
  name: string
  /** Descrição curta do escopo do serviço. */
  description: string
  /** Duração padrão, em horas. */
  defaultDurationHours: number
  /** Habilidade exigida — tipo de equipamento da matriz técnica da equipe. */
  requiredSkill: AssetType
  /** Peças típicas consumidas no serviço. */
  typicalParts: string[]
  /** Checklist de execução, editável e reordenável. */
  steps: ServiceCatalogStep[]
  /** Entregáveis obrigatórios (relatório, aceite, laudos…). */
  deliverables: string[]
  /** Tipos de atividade aceitos no relatório de serviço deste tipo. */
  reportActivityTypes: ReportActivityType[]
  /** Perfis de login que executam este tipo em campo (vazio = todos). */
  assignedProfiles?: ProfileRole[]
  /** Arquivado: sai da listagem padrão, mas fica no histórico. */
  archived: boolean
  createdAt: string
}

/** Tipos de atividade do relatório de serviço (fixos, em todo o sistema). */
export type ReportActivityType =
  | 'verificação de funcionamento'
  | 'calibração'
  | 'acompanhamento'
  | 'treinamento'
  | 'manutenção'
  | 'limpeza'

/** Opções de atividade do relatório de serviço, na ordem exibida. */
export const REPORT_ACTIVITY_TYPES: ReportActivityType[] = [
  'verificação de funcionamento',
  'calibração',
  'acompanhamento',
  'treinamento',
  'manutenção',
  'limpeza',
]

/** Entregáveis obrigatórios em TODOS os tipos de serviço. */
export const BASE_DELIVERABLES = ['Relatório de serviço', 'Evidência de aceite do cliente'] as const

/* ------------------------------------------------------------------ */
/* Triagem remota                                                      */
/* ------------------------------------------------------------------ */

/** Resultado possível da triagem remota de uma OS. */
export type TriageOutcome = 'Resolvido remotamente' | 'Precisa de visita' | 'Precisa de peça'

/** Registro do resultado da triagem remota gravado na OS. */
export interface RemoteTriageRecord {
  outcome: TriageOutcome
  recordedAt: string
  recordedBy: string
  /** Respostas do roteiro marcadas como respondidas. */
  answers?: Array<{ question: string; answer: string }>
  /** Observações gerais da triagem. */
  note?: string
}

/** Pergunta do roteiro de triagem por tipo de equipamento. */
export interface TriageQuestion {
  id: string
  question: string
  /** Texto de ajuda/resposta esperada, para conduzir a ligação com o cliente. */
  help: string
  kind: 'sim-nao' | 'multipla-escolha' | 'texto'
  /** Opções quando kind é "multipla-escolha". */
  options?: string[]
}

/** Pergunta de triagem sim/não (atalho de criação). */
function simNao(id: string, question: string, help: string): TriageQuestion {
  return { id, question, help, kind: 'sim-nao' }
}

/**
 * Roteiro de perguntas de triagem remota por tipo de equipamento, para o
 * cliente responder por telefone ou vídeo.
 */
export const TRIAGE_SCRIPTS: Record<AssetType, TriageQuestion[]> = {
  'Sensor de Umidade': [
    {
      id: 'su-1',
      question: 'Qual valor o controlador está exibindo para este sensor?',
      help: 'Peça para o operador ler a tela do controlador e comparar com o valor esperado do produto.',
      kind: 'multipla-escolha',
      options: [
        'Leitura fixa em 0%',
        'Leitura fixa em 100%',
        'Leitura oscilando',
        'Leitura plausível',
      ],
    },
    simNao(
      'su-2',
      'O conector do sensor está firmemente encaixado, sem oxidação visível?',
      'Ajude o cliente a localizar o conector na sonda; folga ou oxidação costuma causar leitura fixa em 0%.',
    ),
    simNao(
      'su-3',
      'A leitura de outro sensor ligado ao mesmo controlador está normal?',
      'Isolamento do problema: se outro sensor está normal, a causa tende a ser do sensor ou do cabo, não do controlador.',
    ),
    simNao(
      'su-4',
      'Há resíduo de produto, umidade em excesso ou dano visível na sonda?',
      'Resíduo na sonda é causa frequente de leitura congelada; pode ser resolvido com orientação de limpeza por vídeo.',
    ),
  ],
  Controlador: [
    {
      id: 'ctl-1',
      question: 'Qual mensagem ou código de alarme aparece no display do controlador?',
      help: 'Anote o código exibido — ele indica o bloco de falha (comunicação, sensor ou saída).',
      kind: 'texto',
    },
    simNao(
      'ctl-2',
      'O controlador reiniciou sozinho nas últimas 24 horas?',
      'Reinícios indicam queda de alimentação ou falha de programa; confira também a versão do programa exibida.',
    ),
    {
      id: 'ctl-3',
      question: 'Qual versão de programa está exibida no controlador?',
      help: 'Ex.: "Consec 7.1". Versão defasada explica falhas de comunicação já corrigidas pela fábrica.',
      kind: 'texto',
    },
    simNao(
      'ctl-4',
      'Há falha de comunicação registrada com sensores ou com o supervisório?',
      'Falha de barramento (Modbus) costuma afetar vários sensores ao mesmo tempo.',
    ),
  ],
  'Painel Elétrico': [
    simNao(
      'pe-1',
      'O disjuntor geral ou alguma proteção do painel desarmou?',
      'O rearme só deve ser tentado após confirmar ausência de cheiro de queimado ou ruído anormal.',
    ),
    simNao(
      'pe-2',
      'Há cheiro de queimado, ruído ou aquecimento visível no painel?',
      'Com qualquer sinal de superaquecimento, NÃO religue: encaminhe visita imediatamente.',
    ),
    {
      id: 'pe-3',
      question: 'Quais equipamentos ficaram sem alimentação após o evento?',
      help: 'Mapear a carga afetada dimensiona a urgência e a equipe necessária para a visita.',
      kind: 'texto',
    },
    simNao(
      'pe-4',
      'O painel é redundante e a carga já foi transferida para o painel reserva?',
      'Com redundância ativa, a visita pode ser programada sem parada de produção.',
    ),
  ],
  Supervisório: [
    simNao(
      'sc-1',
      'As telas do supervisório carregam normalmente?',
      'Se não carregam, o problema pode ser na estação local (rede ou PC) e não no servidor de telemetria.',
    ),
    {
      id: 'sc-2',
      question: 'A telemetria está offline para todos os pontos ou apenas para alguns?',
      help: 'Todos offline indica falha de comunicação central; pontos isolados indicam falha de campo.',
      kind: 'multipla-escolha',
      options: ['Todos os pontos', 'Apenas alguns pontos', 'Não sei informar'],
    },
    {
      id: 'sc-3',
      question: 'Houve atualização de programa, firmware ou mudança na rede recentemente?',
      help: 'Mudanças recentes na rede (roteador, firewall) costumam derrubar a telemetria.',
      kind: 'texto',
    },
    simNao(
      'sc-4',
      'Outros sistemas na mesma rede continuam funcionando?',
      'Se a rede local está no ar, teste reiniciar o serviço de telemetria com supervisão remota.',
    ),
  ],
  Outro: [
    {
      id: 'ou-1',
      question: 'Descreva com suas palavras o sintoma observado.',
      help: 'Peça detalhes: quando começou, com que frequência e em qual condição de operação.',
      kind: 'texto',
    },
    simNao(
      'ou-2',
      'O problema começou após alguma intervenção, queda de energia ou atualização?',
      'Eventos recentes quase sempre apontam a causa raiz.',
    ),
    {
      id: 'ou-3',
      question: 'Há código de erro ou alarme visível no equipamento?',
      help: 'Anote o código exatamente como aparece no painel ou na tela.',
      kind: 'texto',
    },
    simNao(
      'ou-4',
      'O equipamento ainda executa a função principal?',
      'Se opera com restrição, a visita pode ser programada; se parou por completo, avalie urgência.',
    ),
  ],
}

/**
 * Solução aplicada em uma OS anterior — base de conhecimento da triagem
 * remota (mesmo modelo de equipamento + sintoma semelhante).
 */
export interface AssetTriageSolution {
  id: string
  /** Número da OS anterior que originou a solução. */
  orderNumber: string
  assetType: AssetType
  model: string
  /** Sintoma relatado na OS anterior. */
  symptom: string
  /** Solução aplicada e verificada. */
  appliedSolution: string
  /** A OS anterior foi resolvida sem deslocamento? */
  resolvedRemotely: boolean
  resolvedAt: string
}

function localDate(daysFromToday = 0): string {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + daysFromToday)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function localDateTime(daysFromToday: number, hour: number, minute = 0): string {
  return `${localDate(daysFromToday)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
}

const history = (order: string, entries: Array<[number, number, string, string]>): HistoryEntry[] =>
  entries.map(([day, hour, event, author], index) => ({
    id: `${order}-H${index + 1}`,
    date: localDateTime(day, hour),
    event,
    author,
  }))

export const exampleData: {
  users: Record<ProfileRole, SimulatedUser>
  access: Record<ProfileRole, AccessMatrix>
  clients: Client[]
  plants: Plant[]
  technicians: Technician[]
  orders: ServiceOrder[]
  proposals: Proposal[]
  schedule: ScheduleItem[]
  alerts: OperationalAlert[]
  assets: Asset[]
  team: TeamMember[]
  serviceCatalog: ServiceCatalogItem[]
  contracts: Contract[]
  /** Base de conhecimento da triagem remota: soluções de OS anteriores. */
  triageSolutions: AssetTriageSolution[]
} = {
  users: {
    gestor: {
      id: 'u-gestor',
      profile: 'gestor',
      profileName: 'Gestor',
      name: 'Renato Alves',
      initials: 'RA',
      email: 'renato@condutiva.com.br',
      region: 'Brasil',
      description: 'visão completa da operação e financeiro',
    },
    lider: {
      id: 'u-lider',
      profile: 'lider',
      profileName: 'Líder Técnico',
      name: 'Marina Costa',
      initials: 'MC',
      email: 'marina@condutiva.com.br',
      region: 'Sudeste',
      technicianId: 'tec-08',
      description: 'equipe técnica, ordens e agenda',
    },
    comercial: {
      id: 'u-comercial',
      profile: 'comercial',
      profileName: 'Comercial',
      name: 'Paula Nunes',
      initials: 'PN',
      email: 'paula@condutiva.com.br',
      region: 'Brasil',
      description: 'propostas, clientes e receita',
    },
    tecnico: {
      id: 'u-tecnico',
      profile: 'tecnico',
      profileName: 'Técnico',
      name: 'Carlos Mendes',
      initials: 'CM',
      email: 'carlos@condutiva.com.br',
      region: 'Campinas e região',
      technicianId: 'tec-01',
      description: 'apenas as minhas ordens e agenda',
    },
    parceiro: {
      id: 'u-parceiro',
      profile: 'parceiro',
      profileName: 'Parceiro Externo',
      name: 'Bruno Rocha',
      initials: 'BR',
      email: 'bruno@eletropar.com.br',
      region: 'Sul',
      technicianId: 'tec-06',
      description: 'ordens designadas, visão restrita',
    },
  },
  access: {
    gestor: {
      financial: true,
      technicalDetails: true,
      internalNotes: true,
      canReassign: true,
      canChangePriority: true,
      canValidatePartner: false,
      widgets: [
        'kpis',
        'fluxo',
        'status',
        'tipos',
        'receita',
        'equipe',
        'alertas',
        'atividade',
        'atencao',
      ],
    },
    lider: {
      financial: false,
      technicalDetails: true,
      internalNotes: true,
      canReassign: true,
      canChangePriority: true,
      canValidatePartner: true,
      widgets: ['kpis', 'fila', 'agenda', 'validacoes'],
    },
    comercial: {
      financial: true,
      technicalDetails: false,
      internalNotes: false,
      canReassign: false,
      canChangePriority: false,
      canValidatePartner: false,
      widgets: ['kpis', 'funil', 'propostas', 'segmentos'],
    },
    tecnico: {
      financial: false,
      technicalDetails: true,
      internalNotes: false,
      canReassign: false,
      canChangePriority: false,
      canValidatePartner: false,
      widgets: ['kpis', 'minha-agenda', 'minhas-ordens'],
    },
    parceiro: {
      financial: false,
      technicalDetails: false,
      internalNotes: false,
      canReassign: false,
      canChangePriority: false,
      canValidatePartner: false,
      widgets: ['ordens-designadas', 'contato-lider'],
    },
  },
  clients: [
    {
      id: 'cli-01',
      name: 'AgroVale Sementes S.A.',
      cnpj: '12.345.678/0001-90',
      erpCode: 'M8-0121',
      segment: 'Agro',
      city: 'Rio Verde',
      state: 'GO',
      contact: 'Luciana Prado',
      phone: '(64) 99231-4012',
      status: 'Ativo',
      createdAt: localDate(-120),
    },
    {
      id: 'cli-02',
      name: 'NutriFoods Brasil Ltda.',
      cnpj: '23.456.789/0001-01',
      erpCode: 'M8-1042',
      segment: 'Ração',
      city: 'Campinas',
      state: 'SP',
      contact: 'Eduardo Lima',
      phone: '(19) 99876-2101',
      status: 'Ativo',
      createdAt: localDate(-32),
    },
    {
      id: 'cli-03',
      name: 'Pedra Forte Mineração Ltda.',
      cnpj: '34.567.890/0001-23',
      erpCode: 'M8-2087',
      segment: 'Mineração',
      city: 'Sorocaba',
      state: 'SP',
      contact: 'Marta Dias',
      phone: '(15) 99123-8877',
      status: 'Ativo',
      createdAt: localDate(-18),
    },
    {
      id: 'cli-04',
      name: 'Águas do Cerrado Tratamento Químico Ltda.',
      cnpj: '45.678.901/0001-34',
      erpCode: 'M8-3110',
      segment: 'Química',
      city: 'Uberlândia',
      state: 'MG',
      contact: 'Felipe Teles',
      phone: '(34) 99655-2040',
      status: 'Ativo',
      createdAt: localDate(-80),
    },
    {
      id: 'cli-05',
      name: 'Cooperativa Agroindustrial Horizonte',
      cnpj: '56.789.012/0001-45',
      erpCode: 'M8-4125',
      segment: 'Agro',
      city: 'Cascavel',
      state: 'PR',
      contact: 'Sérgio Mota',
      phone: '(45) 99841-7733',
      status: 'Ativo',
      createdAt: localDate(-6),
    },
    {
      id: 'cli-06',
      name: 'Doce Serra Alimentos e Nutrição Animal Ltda.',
      cnpj: '67.890.123/0001-56',
      erpCode: 'M8-5133',
      segment: 'Ração',
      city: 'Jundiaí',
      state: 'SP',
      contact: 'Bianca Luz',
      phone: '(11) 98123-4500',
      status: 'Prospect',
      createdAt: localDate(-4),
    },
    {
      id: 'cli-07',
      name: 'Cimento Vale do Sul S.A.',
      cnpj: '78.901.234/0001-67',
      erpCode: 'M8-6148',
      segment: 'Cimento',
      city: 'Joinville',
      state: 'SC',
      contact: 'Roberto Sá',
      phone: '(47) 99612-3388',
      status: 'Ativo',
      createdAt: localDate(-210),
    },
    {
      id: 'cli-08',
      name: 'Pré-Moldados Cerrado Concreto Ltda.',
      cnpj: '89.012.345/0001-78',
      erpCode: 'M8-7156',
      segment: 'Concreto',
      city: 'Londrina',
      state: 'PR',
      contact: 'Cíntia Ramos',
      phone: '(43) 99674-1122',
      status: 'Prospect',
      createdAt: localDate(-12),
    },
  ],
  plants: [
    {
      id: 'plt-014',
      clientId: 'cli-01',
      name: 'Fazenda Boa Safra — Sorriso',
      address: 'Rodovia BR-163, km 212, Zona Rural',
      city: 'Sorriso',
      state: 'MT',
      latitude: -12.5453,
      longitude: -55.7113,
      accessHours: 'Seg a Sáb, 6h às 18h',
      securityRequirements: 'NR-10; NR-35; integração de prestadores na portaria',
      contactEmail: 'campo@boasafra.com.br',
    },
    {
      id: 'plt-001',
      clientId: 'cli-01',
      name: 'Unidade de Beneficiamento de Sementes',
      address: 'Rodovia BR-060, km 397, Distrito Industrial',
      city: 'Rio Verde',
      state: 'GO',
      latitude: -17.7923,
      longitude: -50.9256,
      accessHours: 'Seg a Sex, 7h às 17h',
      securityRequirements: 'NR-12; integração de visitantes na portaria; EPI obrigatório',
    },
    {
      id: 'plt-002',
      clientId: 'cli-01',
      name: 'Silos Centro-Oeste',
      address: 'Rodovia GO-174, km 12, Zona Rural',
      city: 'Rio Verde',
      state: 'GO',
      latitude: -17.6102,
      longitude: -50.9931,
      accessHours: 'Seg a Sáb, 6h às 20h',
      securityRequirements: 'NR-33 para trabalho em silo; integração de prestadores; bloqueio LOTO',
    },
    {
      id: 'plt-003',
      clientId: 'cli-02',
      name: 'Planta Campinas — Fabril',
      address: 'Av. das Nações Unidas, 12400, Distrito Industrial',
      city: 'Campinas',
      state: 'SP',
      latitude: -22.9056,
      longitude: -47.0608,
      accessHours: 'Seg a Sex, 8h às 18h',
      securityRequirements: 'NR-10 para painéis; NR-35 quando em altura; crachá temporário',
    },
    {
      id: 'plt-004',
      clientId: 'cli-02',
      name: 'Laboratório Campinas',
      address: 'Rua das Palmeiras, 210, Nova Campinas',
      city: 'Campinas',
      state: 'SP',
      latitude: -22.9211,
      longitude: -47.0539,
      accessHours: 'Seg a Sex, 9h às 17h',
      securityRequirements: 'NR-32; integração no laboratório com responsável designado',
    },
    {
      id: 'plt-005',
      clientId: 'cli-03',
      name: 'Usina de Britagem Pedra Forte',
      address: 'Estrada Municipal SME-010, km 4, Zona Rural',
      city: 'Sorocaba',
      state: 'SP',
      latitude: -23.5475,
      longitude: -47.3972,
      accessHours: 'Seg a Sex, 7h às 16h',
      securityRequirements: 'NR-22 mineração; integração obrigatória; capacete e colete',
    },
    {
      id: 'plt-006',
      clientId: 'cli-04',
      name: 'ETA Norte',
      address: 'Av. Rondon Pacheco, 4600, Copacabana',
      city: 'Uberlândia',
      state: 'MG',
      latitude: -18.9186,
      longitude: -48.2831,
      accessHours: '24 horas, com agendamento prévio',
      securityRequirements: 'NR-33 espaço confinado; NR-10; integração na portaria norte',
    },
    {
      id: 'plt-007',
      clientId: 'cli-04',
      name: 'Laboratório Central de Análises',
      address: 'Rua Bernardo Guimarães, 1150, Santa Mônica',
      city: 'Uberlândia',
      state: 'MG',
      latitude: -18.8932,
      longitude: -48.2578,
      accessHours: 'Seg a Sex, 8h às 17h',
      securityRequirements: 'NR-32; acompanhamento de responsável do laboratório',
    },
    {
      id: 'plt-008',
      clientId: 'cli-05',
      name: 'Armazém Graneleiro Horizonte',
      address: 'Rodovia PR-317, km 88, Parque Industrial',
      city: 'Cascavel',
      state: 'PR',
      latitude: -24.9555,
      longitude: -53.4552,
      accessHours: 'Seg a Sáb, 6h às 19h',
      securityRequirements: 'NR-12; integração de motoristas e prestadores',
    },
    {
      id: 'plt-009',
      clientId: 'cli-06',
      name: 'Fábrica Jundiaí — Linhas de Ração',
      address: 'Rodovia Anhanguera, km 58, Distrito Industrial',
      city: 'Jundiaí',
      state: 'SP',
      latitude: -23.1857,
      longitude: -46.8971,
      accessHours: 'Seg a Sex, 7h às 16h',
      securityRequirements: 'NR-12; NR-10; integração com registro na portaria',
    },
    {
      id: 'plt-010',
      clientId: 'cli-06',
      name: 'Centro de Distribuição Jundiaí',
      address: 'Av. Antônio Frederico Ozanan, 6600, Distrito Industrial',
      city: 'Jundiaí',
      state: 'SP',
      latitude: -23.2021,
      longitude: -46.8842,
      accessHours: 'Seg a Sex, 6h às 22h',
      securityRequirements: 'Integração de visitantes; NR-11 para empilhadeiras',
    },
    {
      id: 'plt-011',
      clientId: 'cli-06',
      name: 'Usina Doce Serra — Itupeva',
      address: 'Rodovia Dom Gabriel Paulino Bueno Couto, km 32, Itupeva',
      city: 'Itupeva',
      state: 'SP',
      latitude: -23.1551,
      longitude: -47.0789,
      accessHours: 'Seg a Sex, 8h às 17h',
      securityRequirements: 'NR-12; NR-13 caldeiras; EPI nível 2',
    },
    {
      id: 'plt-012',
      clientId: 'cli-07',
      name: 'Planta de Cimento Joinville',
      address: 'Rodovia BR-101, km 62, Boa Vista',
      city: 'Joinville',
      state: 'SC',
      latitude: -26.3045,
      longitude: -48.8487,
      accessHours: 'Seg a Sáb, 7h às 17h',
      securityRequirements:
        'NR-10 e NR-12; integração de prestadores; permissão de trabalho para área quente',
    },
    {
      id: 'plt-013',
      clientId: 'cli-08',
      name: 'Usina de Concreto Londrina',
      address: 'Rodovia PR-323, km 12, Gleba Ipê',
      city: 'Londrina',
      state: 'PR',
      latitude: -23.3045,
      longitude: -51.1696,
      accessHours: 'Seg a Sex, 6h às 18h',
      securityRequirements: 'NR-18 para obra; NR-35 balizamento; integração no acesso',
    },
  ],
  technicians: [
    {
      id: 'tec-01',
      name: 'Carlos Mendes',
      type: 'Interno',
      specialty: 'Sensores de Umidade',
      region: 'Campinas',
      utilization: 82,
      activeOrders: 3,
      email: 'carlos@condutiva.com.br',
    },
    {
      id: 'tec-02',
      name: 'Aline Freitas',
      type: 'Interno',
      specialty: 'Automação Industrial',
      region: 'Sorocaba',
      utilization: 76,
      activeOrders: 3,
      email: 'aline@condutiva.com.br',
    },
    {
      id: 'tec-03',
      name: 'Diego Martins',
      type: 'Interno',
      specialty: 'Painéis Elétricos',
      region: 'Triângulo Mineiro',
      utilization: 91,
      activeOrders: 2,
      email: 'diego@condutiva.com.br',
    },
    {
      id: 'tec-04',
      name: 'Fernanda Reis',
      type: 'Interno',
      specialty: 'Sensores de Umidade',
      region: 'Goiás',
      utilization: 68,
      activeOrders: 2,
      email: 'fernanda@condutiva.com.br',
    },
    {
      id: 'tec-05',
      name: 'Lucas Moura',
      type: 'Interno',
      specialty: 'Automação Industrial',
      region: 'Paraná',
      utilization: 73,
      activeOrders: 2,
      email: 'lucas@condutiva.com.br',
    },
    {
      id: 'tec-06',
      name: 'Bruno Rocha',
      type: 'Parceiro',
      specialty: 'Painéis Elétricos',
      region: 'Sul',
      utilization: 64,
      activeOrders: 2,
      email: 'bruno@eletropar.com.br',
    },
    {
      id: 'tec-07',
      name: 'Camila Duarte',
      type: 'Parceiro',
      specialty: 'Sensores de Umidade',
      region: 'Centro-Oeste',
      utilization: 59,
      activeOrders: 1,
      email: 'camila@fieldpro.com.br',
    },
    {
      id: 'tec-08',
      name: 'Marina Costa',
      type: 'Interno',
      specialty: 'Automação Industrial',
      region: 'Sudeste',
      utilization: 45,
      activeOrders: 0,
      email: 'marina@condutiva.com.br',
    },
  ],
  orders: [
    {
      id: 'OS-2024-041',
      clientId: 'cli-01',
      type: 'Instalação de Sensores',
      modality: 'Instalação Técnica',
      status: 'Aberta',
      priority: 'Alta',
      origin: 'Proposta aceita',
      technicianId: 'tec-01',
      openedAt: localDate(-2),
      scheduledAt: localDate(1),
      deadline: localDate(2),
      value: 9800,
      location: 'Unidade de secagem — Rio Verde/GO',
      description: 'Instalação de oito sensores de umidade no secador principal.',
      internalNotes: 'Confirmar protocolo Modbus antes da visita.',
      validationPending: false,
      assetId: 'ast-001',
      history: history('041', [
        [-2, 9, 'foi aberta', 'Paula N.'],
        [-1, 15, 'foi priorizada como Alta', 'Marina C.'],
      ]),
    },
    {
      id: 'OS-2024-042',
      clientId: 'cli-02',
      type: 'Comissionamento de Automação',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-01',
      status: 'Agendada',
      priority: 'Média',
      origin: 'Preventiva',
      technicianId: 'tec-02',
      openedAt: localDate(-4),
      scheduledAt: localDate(0),
      deadline: localDate(3),
      value: 14600,
      location: 'Planta 2 — Campinas/SP',
      description: 'Comissionamento da nova linha de envase.',
      internalNotes: 'Janela de parada confirmada das 8h às 14h.',
      assetId: 'ast-005',
      validationPending: false,
      history: history('042', [
        [-4, 10, 'foi aberta', 'Paula N.'],
        [-2, 14, 'foi agendada', 'Marina C.'],
      ]),
    },
    {
      id: 'OS-2024-043',
      clientId: 'cli-03',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Atendimento Técnico',
      status: 'Em execução',
      priority: 'Crítica',
      origin: 'Telefone',
      technicianId: 'tec-03',
      openedAt: localDate(-5),
      scheduledAt: localDate(0),
      deadline: localDate(0),
      value: 7200,
      location: 'Galpão B — Sorocaba/SP',
      description: 'Diagnóstico de falha intermitente no CCM.',
      internalNotes: 'Cliente opera com painel redundante até a liberação.',
      assetId: 'ast-006',
      validationPending: false,
      history: history('043', [
        [-5, 8, 'foi aberta', 'Renato A.'],
        [0, 8, 'avançou para Em execução', 'Diego M.'],
      ]),
    },
    {
      id: 'OS-2024-044',
      clientId: 'cli-04',
      type: 'Calibração',
      modality: 'Garantia',
      status: 'Aguardando entregáveis',
      priority: 'Alta',
      origin: 'E-mail',
      technicianId: 'tec-04',
      openedAt: localDate(-8),
      scheduledAt: localDate(-3),
      deadline: localDate(-1),
      value: 5300,
      location: 'ETA Norte — Uberlândia/MG',
      description: 'Calibração de transmissores e troca de sonda.',
      internalNotes: 'Sonda SU-400 reservada no estoque central.',
      assetId: 'ast-007',
      validationPending: false,
      deliverables: {
        'relatorio-servico': { checked: false },
        'aceite-cliente': { checked: false },
        'laudo-calibracao': { checked: false },
      },
      history: history('044', [
        [-8, 11, 'foi aberta', 'Paula N.'],
        [-2, 16, 'avançou para Aguardando entregáveis', 'Fernanda R.'],
      ]),
    },
    {
      id: 'OS-2024-045',
      clientId: 'cli-05',
      type: 'Laudo Técnico',
      modality: 'Serviços Extras',
      proposalDeadline: localDate(-2),
      status: 'Concluída',
      priority: 'Média',
      origin: 'Proposta aceita',
      technicianId: 'tec-01',
      openedAt: localDate(-7),
      scheduledAt: localDate(-4),
      deadline: localDate(-2),
      concludedAt: localDate(-3),
      value: 4800,
      location: 'Armazém 3 — Cascavel/PR',
      description: 'Laudo de conformidade do sistema de medição.',
      internalNotes: 'Laudo enviado ao contato técnico.',
      assetId: 'ast-016',
      validationPending: false,
      deliverables: {
        'relatorio-servico': {
          checked: true,
          checkedBy: 'Carlos M.',
          checkedAt: `${localDate(-3)}T17:00:00`,
        },
        'aceite-cliente': {
          checked: true,
          checkedBy: 'Carlos M.',
          checkedAt: `${localDate(-3)}T17:05:00`,
        },
      },
      history: history('045', [
        [-7, 9, 'foi aberta', 'Paula N.'],
        [-4, 8, 'avançou para Em execução', 'Carlos M.'],
        [-3, 17, 'foi concluída', 'Carlos M.'],
      ]),
    },
    {
      id: 'OS-2024-046',
      clientId: 'cli-07',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-02',
      status: 'Concluída',
      priority: 'Alta',
      technicianId: 'tec-03',
      openedAt: localDate(-16),
      scheduledAt: localDate(-12),
      deadline: localDate(-11),
      concludedAt: localDate(-10),
      value: 11200,
      location: 'Moinho de clínquer — Joinville/SC',
      description: 'Retrofit de proteções do painel do moinho de clínquer.',
      internalNotes: 'Conclusão com um dia de atraso por liberação da planta.',
      assetId: 'ast-008',
      validationPending: false,
      deliverables: {
        'relatorio-servico': {
          checked: true,
          checkedBy: 'Diego M.',
          checkedAt: `${localDate(-10)}T18:00:00`,
        },
        'aceite-cliente': {
          checked: true,
          checkedBy: 'Diego M.',
          checkedAt: `${localDate(-10)}T18:05:00`,
        },
      },
      history: history('046', [
        [-16, 13, 'foi aberta', 'Renato A.'],
        [-10, 18, 'foi concluída', 'Diego M.'],
      ]),
    },
    {
      id: 'OS-2024-047',
      clientId: 'cli-02',
      type: 'Calibração',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-01',
      status: 'Concluída',
      priority: 'Baixa',
      technicianId: 'tec-02',
      openedAt: localDate(-29),
      scheduledAt: localDate(-26),
      deadline: localDate(-23),
      concludedAt: localDate(-25),
      value: 3900,
      location: 'Laboratório — Campinas/SP',
      description: 'Calibração anual de quatro sensores.',
      internalNotes: 'Certificados anexados ao dossiê do cliente.',
      assetId: 'ast-017',
      validationPending: false,
      history: history('047', [
        [-29, 10, 'foi aberta', 'Paula N.'],
        [-25, 15, 'foi concluída', 'Aline F.'],
      ]),
    },
    {
      id: 'OS-2024-048',
      clientId: 'cli-09',
      type: 'Laudo Técnico',
      modality: 'Visita Comercial',
      status: 'Cancelada',
      priority: 'Baixa',
      origin: 'WhatsApp',
      technicianId: 'tec-05',
      openedAt: localDate(-14),
      scheduledAt: localDate(-11),
      deadline: localDate(-8),
      value: 2800,
      location: 'Unidade fabril — Americana/SP',
      description: 'Vistoria preliminar de automação.',
      internalNotes: 'Cancelada a pedido do cliente.',
      validationPending: false,
      history: history('048', [
        [-14, 14, 'foi aberta', 'Paula N.'],
        [-12, 9, 'foi cancelada', 'Paula N.'],
      ]),
    },
    {
      id: 'OS-2024-049',
      clientId: 'cli-06',
      type: 'Comissionamento de Automação',
      modality: 'Atendimento Técnico',
      status: 'Aberta',
      priority: 'Crítica',
      origin: 'Telefone',
      technicianId: 'tec-02',
      openedAt: localDate(-4),
      deadline: localDate(-2),
      value: 18900,
      location: 'Linha de mistura — Jundiaí/SP',
      description: 'Partida assistida do sistema de dosagem.',
      internalNotes: 'Aguardando confirmação de acesso da engenharia.',
      assetId: 'ast-012',
      validationPending: false,
      history: history('049', [
        [-4, 8, 'foi aberta', 'Paula N.'],
        [-3, 17, 'foi priorizada como Crítica', 'Marina C.'],
      ]),
    },
    {
      id: 'OS-2024-050',
      clientId: 'cli-07',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-02',
      status: 'Agendada',
      priority: 'Média',
      origin: 'Preventiva',
      technicianId: 'tec-06',
      openedAt: localDate(-3),
      scheduledAt: localDate(1),
      deadline: localDate(4),
      value: 7600,
      location: 'Forno de clínquer 2 — Joinville/SC',
      description: 'Revisão preventiva de painel elétrico.',
      internalNotes: 'Parceiro autorizado para intervenção supervisionada.',
      assetId: 'ast-009',
      validationPending: false,
      history: history('050', [
        [-3, 11, 'foi aberta', 'Marina C.'],
        [-1, 10, 'foi atribuída a Bruno Rocha', 'Marina C.'],
      ]),
    },
    {
      id: 'OS-2024-051',
      clientId: 'cli-01',
      type: 'Instalação de Sensores',
      modality: 'Instalação Técnica',
      status: 'Aberta',
      priority: 'Média',
      origin: 'WhatsApp',
      technicianId: 'tec-07',
      openedAt: localDate(-6),
      scheduledAt: localDate(0),
      deadline: localDate(1),
      value: 8400,
      location: 'Silo 7 — Rio Verde/GO',
      description: 'Substituição e parametrização de sensores.',
      internalNotes: 'Validar leituras com o laboratório do cliente.',
      assetId: 'ast-002',
      validationPending: false,
      history: history('051', [
        [-6, 9, 'foi aberta', 'Paula N.'],
        [0, 7, 'avançou para Em execução', 'Camila D.'],
      ]),
    },
    {
      id: 'OS-2024-052',
      clientId: 'cli-05',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Atendimento Técnico',
      status: 'Concluída',
      priority: 'Média',
      origin: 'Telefone',
      technicianId: 'tec-06',
      openedAt: localDate(-5),
      scheduledAt: localDate(-2),
      deadline: localDate(0),
      concludedAt: localDate(-1),
      value: 6700,
      location: 'Moega 2 — Cascavel/PR',
      description: 'Correção de aquecimento em barramento.',
      internalNotes: 'Execução do parceiro requer aceite técnico.',
      validationPending: true,
      history: history('052', [
        [-5, 10, 'foi aberta', 'Marina C.'],
        [-1, 16, 'registrou execução; aguardando validação', 'Bruno R.'],
      ]),
    },
    {
      id: 'OS-2024-053',
      clientId: 'cli-04',
      type: 'Comissionamento de Automação',
      modality: 'Homologação & Desenvolvimento',
      status: 'Concluída',
      priority: 'Alta',
      origin: 'E-mail',
      technicianId: 'tec-05',
      openedAt: localDate(-54),
      scheduledAt: localDate(-48),
      deadline: localDate(-44),
      concludedAt: localDate(-45),
      value: 22400,
      location: 'EEE Central — Uberlândia/MG',
      description: 'Comissionamento de telemetria e supervisório.',
      internalNotes: 'Operação assistida concluída.',
      assetId: 'ast-011',
      validationPending: false,
      history: history('053', [
        [-54, 8, 'foi aberta', 'Renato A.'],
        [-45, 18, 'foi concluída', 'Lucas M.'],
      ]),
    },
    {
      id: 'OS-2024-054',
      clientId: 'cli-03',
      type: 'Instalação de Sensores',
      modality: 'Instalação Técnica',
      status: 'Concluída',
      priority: 'Média',
      origin: 'Proposta aceita',
      technicianId: 'tec-01',
      openedAt: localDate(-78),
      scheduledAt: localDate(-73),
      deadline: localDate(-68),
      concludedAt: localDate(-70),
      value: 13600,
      location: 'Forno 2 — Sorocaba/SP',
      description: 'Instrumentação de umidade na matéria-prima.',
      internalNotes: 'Treinamento da operação realizado.',
      assetId: 'ast-018',
      validationPending: false,
      history: history('054', [
        [-78, 9, 'foi aberta', 'Paula N.'],
        [-70, 16, 'foi concluída', 'Carlos M.'],
      ]),
    },
    {
      id: 'OS-2024-055',
      clientId: 'cli-08',
      type: 'Calibração',
      modality: 'Serviços Extras',
      proposalDeadline: localDate(5),
      status: 'Aguardando peça',
      priority: 'Média',
      origin: 'WhatsApp',
      technicianId: 'tec-02',
      openedAt: localDate(-6),
      scheduledAt: localDate(2),
      deadline: localDate(5),
      value: 4100,
      location: 'Usina de concreto — Londrina/PR',
      description: 'Troca de módulo e calibração de leitura.',
      internalNotes: 'Módulo de reposição chega em dois dias.',
      assetId: 'ast-013',
      validationPending: false,
      history: history('055', [
        [-6, 13, 'foi aberta', 'Paula N.'],
        [-1, 11, 'avançou para Aguardando peça', 'Aline F.'],
      ]),
    },
    {
      id: 'OS-2024-056',
      clientId: 'cli-06',
      type: 'Laudo Técnico',
      modality: 'Atendimento Remoto',
      status: 'Aberta',
      priority: 'Baixa',
      origin: 'Portal',
      technicianId: 'tec-05',
      openedAt: localDate(-1),
      deadline: localDate(6),
      value: 3500,
      location: 'Utilidades — Jundiaí/SP',
      description: 'Levantamento técnico para adequação de automação.',
      internalNotes: 'Visita depende de liberação comercial.',
      validationPending: false,
      history: history('056', [[-1, 14, 'foi aberta', 'Paula N.']]),
    },
    {
      id: 'OS-2024-057',
      clientId: 'cli-08',
      type: 'Instalação de Sensores',
      modality: 'Instalação Técnica',
      status: 'Concluída',
      priority: 'Alta',
      origin: 'E-mail',
      technicianId: 'tec-04',
      openedAt: localDate(-11),
      scheduledAt: localDate(-8),
      deadline: localDate(-5),
      concludedAt: localDate(-6),
      value: 9100,
      location: 'Obra do Reservatório Sul — Londrina/PR',
      description: 'Instalação de sensores na usina de concreto.',
      internalNotes: 'Telemetria validada com o centro de controle.',
      assetId: 'ast-013',
      validationPending: false,
      history: history('057', [
        [-11, 9, 'foi aberta', 'Marina C.'],
        [-6, 17, 'foi concluída', 'Fernanda R.'],
      ]),
    },
    {
      // OS que demonstra a triagem remota: sensor SG4200 com leitura travada,
      // ativo ast-002 (histórico próprio na linha do tempo do ativo).
      id: 'OS-2024-059',
      clientId: 'cli-01',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-04',
      status: 'Em triagem',
      priority: 'Alta',
      origin: 'Telefone',
      technicianId: 'tec-01',
      openedAt: localDate(-1),
      deadline: localDate(4),
      value: 3200,
      location: 'Unidade de secagem — Rio Verde/GO',
      description:
        'Sensor de umidade com leitura travada em 0% na entrada do secador; operador relata valor fixo.',
      internalNotes: 'Cliente disponível por telefone e vídeo para triagem remota.',
      assetId: 'ast-002',
      validationPending: false,
      history: history('059', [
        [-1, 8, 'foi aberta', 'Renato A.'],
        [-1, 10, 'entrou em triagem remota', 'Marina C.'],
      ]),
    },
    {
      // OS que demonstra a triagem remota de controlador: reinícios sozinhos.
      id: 'OS-2024-060',
      clientId: 'cli-06',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Contrato de Serviço',
      contractId: 'ctr-04',
      status: 'Em triagem',
      priority: 'Média',
      origin: 'WhatsApp',
      openedAt: localDate(0),
      deadline: localDate(8),
      value: 2700,
      location: 'Linha de ração 2 — Jundiaí/SP',
      description:
        'Controlador da aeração reiniciando sozinho durante a operação das linhas de ração.',
      internalNotes: 'Triagem remota antes de definir visita.',
      assetId: 'ast-012',
      validationPending: false,
      history: history('060', [[0, 9, 'foi aberta e entrou em triagem remota', 'Marina C.']]),
    },
    {
      id: 'OS-2024-058',
      clientId: 'cli-01',
      type: 'Instalação de Sensores',
      modality: 'Serviços Extras',
      proposalDeadline: localDate(13),
      status: 'Aberta',
      priority: 'Média',
      origin: 'Proposta aceita',
      proposalId: 'PROP-110',
      erpOrderNumber: 'M8-2077',
      salesperson: 'Paula Nunes',
      contractedScope:
        'Instalação de 12 sensores de umidade nos silos 3 e 4, incluindo cabeamento, fixação e parametrização inicial.',
      plannedHours: 16,
      plannedTravelHours: 6,
      technicianId: 'tec-01',
      openedAt: localDate(-2),
      scheduledAt: localDate(1),
      deadline: localDate(13),
      value: 24500,
      location: 'Silos 3 e 4 — Rio Verde/GO',
      description: 'Instalação de sensores da expansão do secador — proposta PROP-110.',
      internalNotes: 'Cliente aprovou a proposta; agendar janela com a produção.',
      additionalItems: [
        {
          id: 'OS-2024-058-AI1',
          description: 'Substituição de cabo danificado no silo 3 (fora do escopo).',
          hours: 3,
          value: 950,
          status: 'Pendente de Aprovação',
          requestedBy: 'Carlos Mendes',
          requestedAt: localDateTime(0, 9),
        },
        {
          id: 'OS-2024-058-AI2',
          description: 'Parametrização extra do controlador do silo 4.',
          hours: 2,
          value: 640,
          status: 'Aprovado',
          requestedBy: 'Carlos Mendes',
          requestedAt: localDateTime(-1, 15),
          decidedBy: 'Paula Nunes',
          decidedAt: localDateTime(-1, 17),
          decisionNote: 'Aprovado conforme alinhamento com o cliente.',
        },
      ],
      validationPending: false,
      history: history('058', [
        [-2, 9, 'foi aberta a partir da proposta aceita PROP-110', 'Paula Nunes'],
        [0, 9, 'solicitou item adicional', 'Carlos Mendes'],
      ]),
    },
    {
      // OS sem técnico designado em planta no Mato Grosso — demonstra a
      // Sugestão de técnico: parceiros de MT primeiro (regra regional) e
      // escolha do Líder Técnico em um clique.
      id: 'OS-2024-061',
      clientId: 'cli-01',
      type: 'Calibração',
      modality: 'Serviços Extras',
      proposalDeadline: localDate(10),
      status: 'Aberta',
      priority: 'Alta',
      origin: 'Proposta aceita',
      openedAt: localDate(-1),
      scheduledAt: localDate(2),
      deadline: localDate(10),
      value: 7300,
      location: 'Fazenda Boa Safra — Sorriso/MT',
      plantId: 'plt-014',
      description:
        'Calibração de seis sensores de umidade nos silos da fazenda, com emissão de laudo por sensor.',
      internalNotes: 'Planta nova no MT — sugerir parceiro da região antes de internos.',
      assetId: 'ast-021',
      validationPending: false,
      history: history('061', [[-1, 11, 'foi aberta', 'Paula N.']]),
    },
    {
      // OS sem técnico designado em planta do Sudeste — demonstra a regra
      // regional inversa: técnicos internos primeiro, parceiros depois.
      id: 'OS-2024-062',
      clientId: 'cli-02',
      type: 'Manutenção de Painel Elétrico',
      modality: 'Atendimento Técnico',
      status: 'Aberta',
      priority: 'Crítica',
      origin: 'Telefone',
      openedAt: localDate(0),
      scheduledAt: localDate(1),
      deadline: localDate(3),
      value: 5600,
      location: 'Galpão C — Campinas/SP',
      plantId: 'plt-003',
      description: 'Manutenção corretiva no CCM do galpão de expedição.',
      internalNotes: 'Parada de produção — priorizar interno próximo.',
      assetId: 'ast-005',
      validationPending: false,
      history: history('062', [[0, 10, 'foi aberta', 'Renato A.']]),
    },
  ],
  proposals: [
    {
      id: 'PROP-101',
      clientId: 'cli-06',
      title: 'Automação da linha de mistura',
      value: 68000,
      stage: 'Negociação',
      probability: 70,
      owner: 'Paula Nunes',
      date: localDate(-8),
      scope:
        'Automação da linha de mistura: integração do dosador, ajuste de receitas e supervisório local.',
      plannedHours: 24,
      plannedTravelHours: 4,
    },
    {
      id: 'PROP-102',
      clientId: 'cli-08',
      title: 'Rede de sensores para ETE',
      value: 42500,
      stage: 'Proposta Enviada',
      probability: 55,
      owner: 'Paula Nunes',
      date: localDate(-4),
      scope:
        'Fornecimento e instalação de rede de sensores para a ETE, com cabeamento e integração à telemetria.',
      plannedHours: 20,
      plannedTravelHours: 8,
    },
    {
      id: 'PROP-103',
      clientId: 'cli-01',
      title: 'Expansão do monitoramento de silos',
      value: 89000,
      stage: 'Qualificação',
      probability: 35,
      owner: 'Rafael Gomes',
      date: localDate(-2),
    },
    {
      id: 'PROP-104',
      clientId: 'cli-03',
      title: 'Retrofit de painéis da usinagem',
      value: 126000,
      stage: 'Contato',
      probability: 20,
      owner: 'Paula Nunes',
      date: localDate(-1),
      scope:
        'Retrofit de 6 painéis da usinagem: troca de componentes, re-fiação e testes de proteção.',
      plannedHours: 40,
      plannedTravelHours: 6,
    },
    {
      id: 'PROP-105',
      clientId: 'cli-05',
      title: 'Calibração anual de sensores',
      value: 19800,
      stage: 'Fechada',
      probability: 100,
      owner: 'Rafael Gomes',
      date: localDate(-14),
    },
    {
      id: 'PROP-106',
      clientId: 'cli-02',
      title: 'Supervisório de utilidades',
      value: 94000,
      stage: 'Negociação',
      probability: 80,
      owner: 'Paula Nunes',
      date: localDate(-19),
      scope:
        'Implantação de supervisório das utilidades, com telas, alarmes e relatórios gerenciais.',
      plannedHours: 32,
      plannedTravelHours: 4,
    },
    {
      id: 'PROP-107',
      clientId: 'cli-04',
      title: 'Painel de telemetria da ETA',
      value: 73500,
      stage: 'Proposta Enviada',
      probability: 60,
      owner: 'Rafael Gomes',
      date: localDate(-34),
    },
    {
      id: 'PROP-108',
      clientId: 'cli-07',
      title: 'Adequação NR-10 de painéis',
      value: 51000,
      stage: 'Fechada',
      probability: 100,
      owner: 'Paula Nunes',
      date: localDate(-48),
    },
    {
      id: 'PROP-109',
      clientId: 'cli-09',
      title: 'Diagnóstico de instrumentação',
      value: 16500,
      stage: 'Qualificação',
      probability: 40,
      owner: 'Rafael Gomes',
      date: localDate(-7),
    },
    {
      id: 'PROP-110',
      clientId: 'cli-01',
      title: 'Rede de sensores da expansão do secador',
      value: 24500,
      stage: 'Fechada',
      probability: 100,
      owner: 'Paula Nunes',
      date: localDate(-3),
      scope:
        'Instalação de 12 sensores de umidade nos silos 3 e 4, incluindo cabeamento, fixação e parametrização inicial.',
      plannedHours: 16,
      plannedTravelHours: 6,
    },
  ],
  schedule: [
    {
      id: 'ag-01',
      orderId: 'OS-2024-043',
      technicianId: 'tec-03',
      date: localDate(0),
      shift: 'Manhã',
      startTime: '08:00',
      durationHours: 4,
    },
    {
      id: 'ag-02',
      orderId: 'OS-2024-042',
      technicianId: 'tec-02',
      date: localDate(0),
      shift: 'Manhã',
      startTime: '08:30',
      durationHours: 5,
    },
    {
      id: 'ag-03',
      orderId: 'OS-2024-051',
      technicianId: 'tec-07',
      date: localDate(0),
      shift: 'Manhã',
      startTime: '07:30',
      durationHours: 6,
    },
    {
      id: 'ag-04',
      orderId: 'OS-2024-041',
      technicianId: 'tec-01',
      date: localDate(0),
      shift: 'Tarde',
      startTime: '14:00',
      durationHours: 2,
    },
    {
      id: 'ag-05',
      orderId: 'OS-2024-044',
      technicianId: 'tec-04',
      date: localDate(0),
      shift: 'Tarde',
      startTime: '13:30',
      durationHours: 3,
    },
    {
      id: 'ag-06',
      orderId: 'OS-2024-050',
      technicianId: 'tec-06',
      date: localDate(1),
      shift: 'Manhã',
      startTime: '08:00',
      durationHours: 5,
    },
    {
      id: 'ag-07',
      orderId: 'OS-2024-055',
      technicianId: 'tec-02',
      date: localDate(1),
      shift: 'Tarde',
      startTime: '13:00',
      durationHours: 3,
    },
    {
      id: 'ag-08',
      orderId: 'OS-2024-056',
      technicianId: 'tec-05',
      date: localDate(1),
      shift: 'Tarde',
      startTime: '15:00',
      durationHours: 2,
    },
  ],
  alerts: [
    {
      id: 'al-01',
      type: 'SLA',
      severity: 'danger',
      title: 'SLA estourado',
      description: 'OS-2024-049 está dois dias além do prazo.',
      date: localDateTime(-1, 16),
      read: false,
    },
    {
      id: 'al-02',
      type: 'Estoque',
      severity: 'warning',
      title: 'Estoque crítico de sensores',
      description: 'Restam 4 sondas SU-400 no estoque central.',
      date: localDateTime(-1, 10),
      read: false,
    },
    {
      id: 'al-03',
      type: 'Garantia',
      severity: 'info',
      title: 'Garantia vencendo',
      description: 'Três equipamentos entram no último mês de garantia.',
      date: localDateTime(-2, 9),
      read: false,
    },
    {
      id: 'al-04',
      type: 'SLA',
      severity: 'warning',
      title: 'Prazo em risco',
      description: 'OS-2024-043 vence hoje e segue em execução.',
      date: localDateTime(0, 8),
      read: false,
    },
    {
      id: 'al-05',
      type: 'Estoque',
      severity: 'info',
      title: 'Reposição em trânsito',
      description: 'Módulos analógicos chegam ao estoque amanhã.',
      date: localDateTime(-3, 14),
      read: true,
    },
    {
      id: 'al-06',
      type: 'Garantia',
      severity: 'warning',
      title: 'Revisão preventiva',
      description: 'Painel da AgroVale completa 12 meses nesta semana.',
      date: localDateTime(-4, 11),
      read: false,
    },
  ],
  assets: [
    // AgroVale Sementes (cli-01) — Silos Centro-Oeste, Rio Verde/GO
    {
      id: 'ast-001',
      plantId: 'plt-002',
      type: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      serialNumber: 'CG1300-84120',
      installedAt: '2022-03-14',
      warrantyUntil: '2025-03-14',
      programVersion: 'Consec 7.1',
      notes: 'Controlador do secador principal dos Silos Centro-Oeste.',
      createdAt: '2024-01-10T09:00:00',
    },
    {
      id: 'ast-002',
      plantId: 'plt-002',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SG42-77104',
      installedAt: '2022-03-14',
      warrantyUntil: '2025-03-14',
      installationPoint: 'Entrada do secador',
      controllerId: 'ast-001',
      createdAt: '2024-01-10T09:05:00',
    },
    {
      id: 'ast-003',
      plantId: 'plt-002',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SG42-77118',
      installedAt: '2022-03-14',
      warrantyUntil: '2025-03-14',
      installationPoint: 'Saída do secador',
      controllerId: 'ast-001',
      createdAt: '2024-01-10T09:10:00',
    },
    // NutriFoods Brasil (cli-02) — Planta Campinas — Fabril
    {
      id: 'ast-004',
      plantId: 'plt-003',
      type: 'Painel Elétrico',
      model: 'CCM-320 Auxiliar',
      serialNumber: 'PNE-33019',
      installedAt: '2021-08-02',
      warrantyUntil: '2024-08-02',
      notes: 'Painel de comando da linha de peletização.',
      createdAt: '2024-01-11T10:00:00',
    },
    {
      id: 'ast-005',
      plantId: 'plt-003',
      type: 'Controlador',
      model: 'CG1300 com Consec 6.9',
      serialNumber: 'CG1300-90233',
      installedAt: '2023-02-20',
      warrantyUntil: '2026-02-20',
      programVersion: 'Consec 6.9',
      notes: 'Controlador da linha de envase nova.',
      createdAt: '2024-01-11T10:05:00',
    },
    // Pedra Forte Mineração (cli-03) — Usina de Britagem Pedra Forte, Sorocaba/SP
    {
      id: 'ast-006',
      plantId: 'plt-005',
      type: 'Painel Elétrico',
      model: 'CCM-250 Redundante',
      serialNumber: 'PNE-41877',
      installedAt: '2020-11-30',
      warrantyUntil: '2023-11-30',
      notes: 'CCM com falha intermitente em diagnóstico.',
      createdAt: '2024-01-12T11:00:00',
    },
    // Águas do Cerrado (cli-04) — ETA Norte, Uberlândia/MG
    {
      id: 'ast-007',
      plantId: 'plt-006',
      type: 'Sensor de Umidade',
      model: 'SU-400 Volumétrico',
      serialNumber: 'SU40-55120',
      installedAt: '2023-06-12',
      warrantyUntil: '2026-06-12',
      installationPoint: 'Entrada de água bruta — calha Parshall',
      controllerId: 'ast-011',
      createdAt: '2024-01-12T14:00:00',
    },
    {
      id: 'ast-011',
      plantId: 'plt-006',
      type: 'Supervisório',
      model: 'SC-200 Telemetria',
      serialNumber: 'SC2-40961',
      installedAt: '2023-06-12',
      warrantyUntil: '2026-06-12',
      programVersion: 'Consec 7.1',
      notes: 'Supervisório da ETA Norte com telemetria ativa.',
      createdAt: '2024-01-16T08:30:00',
    },
    // Cimento Vale do Sul (cli-07) — Planta de Cimento Joinville
    {
      id: 'ast-008',
      plantId: 'plt-012',
      type: 'Painel Elétrico',
      model: 'CPT-100BTU Moinho de Clínquer',
      serialNumber: 'PNE-50388',
      installedAt: '2021-04-18',
      warrantyUntil: '2024-04-18',
      notes: 'Proteções adequadas em retrofit NR-10 (OS-2024-046).',
      createdAt: '2024-01-13T09:00:00',
    },
    {
      id: 'ast-009',
      plantId: 'plt-012',
      type: 'Painel Elétrico',
      model: 'CPT-100BTU Forno de Clínquer 2',
      serialNumber: 'PNE-51002',
      installedAt: '2021-04-18',
      warrantyUntil: '2024-04-18',
      notes: 'Forno de clínquer 2 — revisão preventiva semestral.',
      createdAt: '2024-01-13T09:05:00',
    },
    // Doce Serra Alimentos (cli-06) — Fábrica Jundiaí — Linhas de Ração
    {
      id: 'ast-010',
      plantId: 'plt-009',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SG42-80331',
      installedAt: '2023-09-05',
      warrantyUntil: '2026-09-05',
      installationPoint: 'Linha de ração 2 — entrada do secador',
      controllerId: 'ast-012',
      createdAt: '2024-01-16T08:00:00',
    },
    {
      id: 'ast-012',
      plantId: 'plt-009',
      type: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      serialNumber: 'CG1300-77451',
      installedAt: '2023-09-05',
      warrantyUntil: '2026-09-05',
      programVersion: 'Consec 7.1',
      notes: 'Controlador do sistema de aeração das linhas de ração.',
      createdAt: '2024-01-16T08:35:00',
    },
    // Pré-Moldados Cerrado (cli-08) — Usina de Concreto Londrina
    {
      id: 'ast-013',
      plantId: 'plt-013',
      type: 'Sensor de Umidade',
      model: 'SG4200 8 fios plano',
      serialNumber: 'SG42-81440',
      installedAt: '2023-11-28',
      warrantyUntil: '2026-11-28',
      installationPoint: 'Dosagem de areia — caixa de dosagem 2',
      controllerId: 'ast-014',
      createdAt: '2024-01-17T10:00:00',
    },
    {
      id: 'ast-014',
      plantId: 'plt-013',
      type: 'Controlador',
      model: 'CG1300 com Consec 7.0',
      serialNumber: 'CG1300-81007',
      installedAt: '2023-11-28',
      warrantyUntil: '2026-11-28',
      programVersion: 'Consec 7.0',
      notes: 'Controlador da usina de concreto de Londrina.',
      createdAt: '2024-01-17T10:05:00',
    },
    // Cooperativa Horizonte (cli-05) — Armazém Graneleiro Horizonte, Cascavel/PR
    {
      id: 'ast-015',
      plantId: 'plt-008',
      type: 'Outro',
      model: 'Coletor de Dados M8 Connect',
      serialNumber: 'CD8-30041',
      installedAt: '2024-02-01',
      warrantyUntil: '2026-02-01',
      notes: 'Coletor de dados para integração com o ERP M8.',
      createdAt: '2024-02-02T09:00:00',
    },
    {
      id: 'ast-016',
      plantId: 'plt-008',
      type: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      serialNumber: 'CG1300-90811',
      installedAt: '2024-02-01',
      warrantyUntil: '2026-02-01',
      programVersion: 'Consec 7.1',
      notes: 'Controlador da balança rodoviária do armazém.',
      createdAt: '2024-02-02T09:05:00',
    },
    // NutriFoods Brasil (cli-02) — Laboratório Campinas
    {
      id: 'ast-017',
      plantId: 'plt-004',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SG42-83112',
      installedAt: '2023-01-09',
      warrantyUntil: '2026-01-09',
      installationPoint: 'Câmara climática 1 — laboratório',
      controllerId: 'ast-005',
      createdAt: '2024-02-05T10:00:00',
    },
    // Pedra Forte Mineração (cli-03) — Usina de Britagem, Forno 2
    {
      id: 'ast-018',
      plantId: 'plt-005',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SG42-84577',
      installedAt: '2023-05-22',
      warrantyUntil: '2026-05-22',
      installationPoint: 'Forno 2 — entrada do secador',
      controllerId: 'ast-006',
      createdAt: '2024-02-06T11:00:00',
    },
    // Águas do Cerrado (cli-04) — ETA Norte, calibração de sonda
    {
      id: 'ast-019',
      plantId: 'plt-006',
      type: 'Sensor de Umidade',
      model: 'SU-400 Volumétrico',
      serialNumber: 'SU40-55318',
      installedAt: '2024-01-20',
      warrantyUntil: '2027-01-20',
      installationPoint: 'Saída de água tratada',
      controllerId: 'ast-011',
      createdAt: '2024-02-08T14:00:00',
    },
    // Fazenda Boa Safra (plt-014, MT) — sensor calibrado na OS de sugestão.
    {
      id: 'ast-021',
      plantId: 'plt-014',
      type: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      serialNumber: 'SU42-88710',
      installedAt: '2024-03-02',
      warrantyUntil: '2027-03-02',
      installationPoint: 'Silo 3 — entrada do secador',
      controllerId: 'ast-011',
      createdAt: '2024-03-03T09:30:00',
    },
  ],
  // Base de conhecimento da triagem remota: soluções verificadas de OS
  // anteriores, por modelo de equipamento + sintoma semelhante.
  triageSolutions: [
    {
      id: 'sol-001',
      orderNumber: 'OS-2024-031',
      assetType: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      symptom: 'Sensor de umidade com leitura travada em 0% na entrada do secador.',
      appliedSolution:
        'Reencaixe do conector M12 e limpeza da sonda orientada por vídeo; leitura normalizada sem deslocamento.',
      resolvedRemotely: true,
      resolvedAt: localDate(-95),
    },
    {
      id: 'sol-002',
      orderNumber: 'OS-2024-027',
      assetType: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      symptom: 'Leitura do sensor oscilando durante a secagem do lote.',
      appliedSolution:
        'Ajuste de parametrização do filtro de leitura no controlador via acesso remoto; oscilação cessou.',
      resolvedRemotely: true,
      resolvedAt: localDate(-120),
    },
    {
      id: 'sol-003',
      orderNumber: 'OS-2024-019',
      assetType: 'Sensor de Umidade',
      model: 'SG4200 6 fios cilíndrico',
      symptom: 'Sensor com leitura travada em 0% após limpeza do silo.',
      appliedSolution:
        'Substituição da sonda em campo — cabo rompido interno; visita técnica com troca de peça.',
      resolvedRemotely: false,
      resolvedAt: localDate(-150),
    },
    {
      id: 'sol-004',
      orderNumber: 'OS-2024-023',
      assetType: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      symptom: 'Controlador reiniciando sozinho durante a operação do secador.',
      appliedSolution:
        'Atualização de programa para a versão corrente via acesso remoto; falha corrigida sem visita.',
      resolvedRemotely: true,
      resolvedAt: localDate(-75),
    },
    {
      id: 'sol-005',
      orderNumber: 'OS-2024-014',
      assetType: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      symptom: 'Falha de comunicação Modbus com o supervisório.',
      appliedSolution:
        'Reconfiguração do barramento e terminação orientada por telefone; comunicação restabelecida.',
      resolvedRemotely: true,
      resolvedAt: localDate(-110),
    },
    {
      id: 'sol-006',
      orderNumber: 'OS-2024-011',
      assetType: 'Controlador',
      model: 'CG1300 com Consec 7.1',
      symptom: 'Controlador não liga após queda de energia.',
      appliedSolution: 'Fonte de alimentação queimada; troca em campo com peça de reposição.',
      resolvedRemotely: false,
      resolvedAt: localDate(-140),
    },
    {
      id: 'sol-007',
      orderNumber: 'OS-2024-035',
      assetType: 'Painel Elétrico',
      model: 'CCM-250 Redundante',
      symptom: 'Falha intermitente no CCM com desarme aleatório de proteções.',
      appliedSolution:
        'Reaperto de bornes e inspeção térmica em visita programada; pontos de aquecimento corrigidos.',
      resolvedRemotely: false,
      resolvedAt: localDate(-90),
    },
    {
      id: 'sol-008',
      orderNumber: 'OS-2024-022',
      assetType: 'Painel Elétrico',
      model: 'CCM-250 Redundante',
      symptom: 'Disjuntor geral desarmou após pico da bomba principal.',
      appliedSolution:
        'Rearme orientado por telefone após checagem de temperatura e odor; operação normalizada sem visita.',
      resolvedRemotely: true,
      resolvedAt: localDate(-100),
    },
    {
      id: 'sol-009',
      orderNumber: 'OS-2024-016',
      assetType: 'Supervisório',
      model: 'SC-200 Telemetria',
      symptom: 'Telemetria offline para todos os pontos da ETA.',
      appliedSolution:
        'Reinício do serviço de telemetria com supervisão remota e validação de firewall; online em 40 minutos.',
      resolvedRemotely: true,
      resolvedAt: localDate(-85),
    },
  ],
  team: [
    // Internos — Sul e Sudeste
    {
      id: 'tec-01',
      name: 'Carlos Mendes',
      type: 'Interno',
      baseCity: 'Campinas',
      states: ['SP', 'MG'],
      costPerHour: 85,
      costPerKm: 1.2,
      travelDayRate: 320,
      phone: '(19) 99123-4455',
      email: 'carlos@condutiva.com.br',
      loginProfile: 'tecnico',
      skills: [
        { type: 'Sensor de Umidade', level: 3 },
        { type: 'Controlador', level: 2 },
        { type: 'Supervisório', level: 1 },
      ],
      certifications: [
        { id: 'cert-01a', type: 'NR-10', expiresAt: localDate(18) },
        { id: 'cert-01b', type: 'NR-35', expiresAt: '2027-03-14' },
      ],
      active: true,
      createdAt: localDate(-420),
    },
    {
      id: 'tec-08',
      name: 'Marina Costa',
      type: 'Interno',
      baseCity: 'Curitiba',
      states: ['PR', 'SC', 'SP'],
      costPerHour: 96,
      costPerKm: 1.2,
      travelDayRate: 350,
      phone: '(41) 99654-2211',
      email: 'marina@condutiva.com.br',
      loginProfile: 'lider',
      skills: [
        { type: 'Controlador', level: 3 },
        { type: 'Painel Elétrico', level: 3 },
        { type: 'Supervisório', level: 2 },
      ],
      certifications: [
        { id: 'cert-08a', type: 'NR-10', expiresAt: '2027-05-20' },
        { id: 'cert-08b', type: 'NR-12', expiresAt: '2026-11-02' },
      ],
      active: true,
      createdAt: localDate(-610),
    },
    {
      id: 'mem-04',
      name: 'Anderson Luiz Pereira',
      type: 'Interno',
      baseCity: 'Porto Alegre',
      states: ['RS', 'SC'],
      costPerHour: 78,
      costPerKm: 1.1,
      travelDayRate: 300,
      phone: '(51) 99412-7788',
      email: 'anderson@condutiva.com.br',
      skills: [
        { type: 'Painel Elétrico', level: 2 },
        { type: 'Controlador', level: 1 },
      ],
      certifications: [{ id: 'cert-04a', type: 'NR-10', expiresAt: '2027-02-11' }],
      active: true,
      createdAt: localDate(-380),
    },
    {
      id: 'mem-05',
      name: 'Juliana Castro',
      type: 'Interno',
      baseCity: 'Belo Horizonte',
      states: ['MG', 'SP', 'GO'],
      costPerHour: 88,
      costPerKm: 1.15,
      travelDayRate: 330,
      phone: '(31) 98321-4402',
      email: 'juliana@condutiva.com.br',
      skills: [
        { type: 'Supervisório', level: 3 },
        { type: 'Controlador', level: 2 },
        { type: 'Outro', level: 2 },
      ],
      certifications: [
        { id: 'cert-05a', type: 'NR-12', expiresAt: localDate(25) },
        { id: 'cert-05b', type: 'Integração de cliente', expiresAt: '2027-01-30' },
      ],
      active: true,
      createdAt: localDate(-290),
    },
    {
      id: 'mem-08',
      name: 'Diego Fontana',
      type: 'Interno',
      baseCity: 'Sorocaba',
      states: ['SP', 'PR'],
      costPerHour: 82,
      costPerKm: 1.2,
      travelDayRate: 320,
      phone: '(15) 99102-3390',
      email: 'diego@condutiva.com.br',
      skills: [
        { type: 'Painel Elétrico', level: 3 },
        { type: 'Controlador', level: 2 },
      ],
      certifications: [
        { id: 'cert-08a2', type: 'NR-10', expiresAt: '2026-12-08' },
        { id: 'cert-08b2', type: 'NR-12', expiresAt: '2027-04-19' },
      ],
      active: true,
      createdAt: localDate(-210),
    },
    // Parceiros — Centro-Oeste e Norte
    {
      id: 'tec-06',
      name: 'Bruno Rocha',
      type: 'Parceiro',
      baseCity: 'Rondonópolis',
      states: ['MT', 'GO'],
      costPerHour: 110,
      costPerKm: 1.5,
      travelDayRate: 420,
      phone: '(66) 99611-8080',
      email: 'bruno@eletropar.com.br',
      loginProfile: 'parceiro',
      skills: [
        { type: 'Sensor de Umidade', level: 2 },
        { type: 'Controlador', level: 2 },
      ],
      certifications: [
        { id: 'cert-06a', type: 'NR-35', expiresAt: localDate(-12) },
        { id: 'cert-06b', type: 'NR-10', expiresAt: '2027-06-25' },
      ],
      active: true,
      createdAt: localDate(-540),
    },
    {
      id: 'mem-06',
      name: 'Cleber Antunes',
      type: 'Parceiro',
      baseCity: 'Cuiabá',
      states: ['MT', 'RO'],
      costPerHour: 105,
      costPerKm: 1.4,
      travelDayRate: 400,
      phone: '(65) 99245-1177',
      email: 'cleber@agrotecmt.com.br',
      skills: [
        { type: 'Controlador', level: 2 },
        { type: 'Painel Elétrico', level: 1 },
      ],
      certifications: [{ id: 'cert-06c', type: 'NR-35', expiresAt: '2027-08-01' }],
      active: true,
      createdAt: localDate(-330),
    },
    {
      id: 'mem-07',
      name: 'Rafaela Nunes',
      type: 'Parceiro',
      baseCity: 'Goiânia',
      states: ['GO', 'MT', 'MS'],
      costPerHour: 100,
      costPerKm: 1.4,
      travelDayRate: 390,
      phone: '(62) 99814-6061',
      email: 'rafaela@csiautomacao.com.br',
      skills: [
        { type: 'Sensor de Umidade', level: 2 },
        { type: 'Supervisório', level: 1 },
      ],
      certifications: [
        { id: 'cert-07a', type: 'NR-10', expiresAt: '2027-03-03' },
        { id: 'cert-07b', type: 'Integração de cliente', expiresAt: localDate(28) },
      ],
      active: true,
      createdAt: localDate(-160),
    },
    {
      id: 'mem-09',
      name: 'Wesley Prado',
      type: 'Parceiro',
      baseCity: 'Rio Verde',
      states: ['GO'],
      costPerHour: 98,
      costPerKm: 1.35,
      travelDayRate: 380,
      phone: '(64) 99145-2288',
      email: 'wesley@campocerto.com.br',
      skills: [{ type: 'Sensor de Umidade', level: 1 }],
      certifications: [{ id: 'cert-09a', type: 'NR-35', expiresAt: '2026-10-30' }],
      active: false,
      createdAt: localDate(-500),
    },
  ],
  serviceCatalog: [
    {
      id: 'svc-01',
      name: 'Acompanhamento e orientação de montagem',
      description: 'Acompanhamento técnico da montagem de painéis e sensores na planta do cliente.',
      defaultDurationHours: 8,
      requiredSkill: 'Painel Elétrico',
      typicalParts: ['Cabo blindado', 'Conectores', 'Canais e eletrocalhas', 'Abraçadeiras'],
      steps: [
        {
          id: 'step-01-1',
          text: 'Conferir projeto elétrico e lista de materiais',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-01-2',
          text: 'Acompanhar fixação de canais e passagem de cabos',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-01-3',
          text: 'Orientar instalação e conexão dos sensores',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-01-4',
          text: 'Verificar contínuidade e aterramento das malhas',
          requirePhoto: false,
          requireMeasurement: true,
        },
        {
          id: 'step-01-5',
          text: 'Orientar energização e primeiro teste do sistema',
          requirePhoto: false,
          requireMeasurement: true,
        },
      ],
      deliverables: ['Relatório de serviço', 'Evidência de aceite do cliente'],
      reportActivityTypes: ['verificação de funcionamento', 'acompanhamento'],
      assignedProfiles: ['lider'],
      archived: false,
      createdAt: localDate(-400),
    },
    {
      id: 'svc-02',
      name: 'Calibração',
      description:
        'Calibração de sensores de umidade em campo, com laudo individual por sensor calibrado.',
      defaultDurationHours: 4,
      requiredSkill: 'Sensor de Umidade',
      typicalParts: [
        'Padrão de referência (balão calibrador)',
        'Sensores reserva',
        'Lacre de calibração',
      ],
      steps: [
        {
          id: 'step-02-1',
          text: 'Conferir integridade física do sensor e conexões',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-02-2',
          text: 'Registrar leitura do sensor antes da calibração',
          requirePhoto: false,
          requireMeasurement: true,
        },
        {
          id: 'step-02-3',
          text: 'Executar calibração com padrão de referência',
          requirePhoto: false,
          requireMeasurement: true,
        },
        {
          id: 'step-02-4',
          text: 'Fotografar sensor após calibração, com laudo visível',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-02-5',
          text: 'Registrar leitura final e emitir laudo por sensor calibrado',
          requirePhoto: false,
          requireMeasurement: true,
        },
      ],
      deliverables: [
        'Relatório de serviço',
        'Evidência de aceite do cliente',
        'Laudo de calibração',
      ],
      reportActivityTypes: ['calibração'],
      assignedProfiles: ['tecnico', 'parceiro'],
      archived: false,
      createdAt: localDate(-380),
    },
    {
      id: 'svc-03',
      name: 'Treinamento de operadores',
      description: 'Treinamento prático dos operadores da planta no uso do sistema Condutiva.',
      defaultDurationHours: 6,
      requiredSkill: 'Supervisório',
      typicalParts: ['Kit de demonstração', 'Material didático impresso'],
      steps: [
        {
          id: 'step-03-1',
          text: 'Conferir lista de participantes e cargos',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-03-2',
          text: 'Apresentar arquitetura do sistema e supervisório',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-03-3',
          text: 'Treinar operação prática com acompanhamento individual',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-03-4',
          text: 'Aplicar avaliação de aproveitamento',
          requirePhoto: false,
          requireMeasurement: false,
        },
      ],
      deliverables: ['Relatório de serviço', 'Evidência de aceite do cliente'],
      reportActivityTypes: ['treinamento'],
      archived: false,
      createdAt: localDate(-350),
    },
    {
      id: 'svc-04',
      name: 'Manutenção preventiva',
      description:
        'Roteiro periódico de inspeção e manutenção preventiva dos equipamentos instalados.',
      defaultDurationHours: 3,
      requiredSkill: 'Controlador',
      typicalParts: ['Filtro de ar', 'Bateria de backup', 'Contatos e relés', 'Fusíveis'],
      steps: [
        {
          id: 'step-04-1',
          text: 'Inspecionar gabinete, filtros e vedação',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-04-2',
          text: 'Limpar painel e trocar filtros desgastados',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-04-3',
          text: 'Medir tensões e correntes de alimentação',
          requirePhoto: false,
          requireMeasurement: true,
        },
        {
          id: 'step-04-4',
          text: 'Testar comunicação dos sensores com o controlador',
          requirePhoto: false,
          requireMeasurement: true,
        },
      ],
      deliverables: ['Relatório de serviço', 'Evidência de aceite do cliente'],
      reportActivityTypes: ['manutenção', 'verificação de funcionamento'],
      assignedProfiles: ['tecnico', 'parceiro'],
      archived: false,
      createdAt: localDate(-320),
    },
    {
      id: 'svc-05',
      name: 'Manutenção corretiva',
      description:
        'Diagnóstico e correção de falhas em sensores, controladores e painéis em campo.',
      defaultDurationHours: 4,
      requiredSkill: 'Painel Elétrico',
      typicalParts: [
        'Fonte de alimentação',
        'Módulo de comunicação',
        'Contactor',
        'Cabo e conectores',
      ],
      steps: [
        {
          id: 'step-05-1',
          text: 'Levantar histórico da falha com o operador',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-05-2',
          text: 'Diagnosticar falha e fotografar o ponto defeituoso',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-05-3',
          text: 'Substituir componente defeituoso',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-05-4',
          text: 'Medir e registrar parâmetros após a correção',
          requirePhoto: false,
          requireMeasurement: true,
        },
        {
          id: 'step-05-5',
          text: 'Validar funcionamento com o cliente',
          requirePhoto: false,
          requireMeasurement: false,
        },
      ],
      deliverables: ['Relatório de serviço', 'Evidência de aceite do cliente'],
      reportActivityTypes: ['manutenção', 'verificação de funcionamento'],
      assignedProfiles: ['tecnico', 'parceiro'],
      archived: false,
      createdAt: localDate(-300),
    },
    {
      id: 'svc-06',
      name: 'Limpeza',
      description: 'Limpeza técnica de painéis, gabinetes e sensores, com cuidado com eletrônica.',
      defaultDurationHours: 2,
      requiredSkill: 'Outro',
      typicalParts: ['Ar comprimido (cilindro)', 'Álcool isopropílico', 'Panos antiestáticos'],
      steps: [
        {
          id: 'step-06-1',
          text: 'Desenergizar equipamento conforme procedimento de segurança',
          requirePhoto: false,
          requireMeasurement: false,
        },
        {
          id: 'step-06-2',
          text: 'Limpar gabinete e componentes com materiais adequados',
          requirePhoto: true,
          requireMeasurement: false,
        },
        {
          id: 'step-06-3',
          text: 'Reenergizar e conferir funcionamento',
          requirePhoto: false,
          requireMeasurement: true,
        },
      ],
      deliverables: ['Relatório de serviço', 'Evidência de aceite do cliente'],
      reportActivityTypes: ['limpeza'],
      assignedProfiles: ['parceiro'],
      archived: false,
      createdAt: localDate(-280),
    },
  ],
  contracts: [
    {
      id: 'ctr-01',
      clientId: 'cli-02',
      plantIds: ['plt-003', 'plt-004'],
      startsAt: localDate(-150),
      endsAt: localDate(215),
      monthlyValue: 4800,
      preventiveVisitsPerYear: 4,
      sla: [
        { priority: 'Crítica', firstResponseHours: 2, resolutionHours: 8 },
        { priority: 'Alta', firstResponseHours: 4, resolutionHours: 16 },
        { priority: 'Média', firstResponseHours: 8, resolutionHours: 40 },
        { priority: 'Baixa', firstResponseHours: 24, resolutionHours: 80 },
      ],
      createdAt: localDate(-150),
    },
    {
      id: 'ctr-02',
      clientId: 'cli-07',
      plantIds: ['plt-012'],
      startsAt: localDate(-90),
      endsAt: localDate(275),
      monthlyValue: 6200,
      preventiveVisitsPerYear: 6,
      sla: [
        { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 12 },
        { priority: 'Alta', firstResponseHours: 8, resolutionHours: 24 },
        { priority: 'Média', firstResponseHours: 16, resolutionHours: 48 },
        { priority: 'Baixa', firstResponseHours: 32, resolutionHours: 96 },
      ],
      createdAt: localDate(-90),
    },
    {
      id: 'ctr-03',
      clientId: 'cli-01',
      plantIds: ['plt-001', 'plt-002'],
      startsAt: localDate(-40),
      endsAt: localDate(325),
      monthlyValue: 3900,
      preventiveVisitsPerYear: 2,
      sla: [
        { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 24 },
        { priority: 'Alta', firstResponseHours: 8, resolutionHours: 48 },
        { priority: 'Média', firstResponseHours: 24, resolutionHours: 72 },
        { priority: 'Baixa', firstResponseHours: 48, resolutionHours: 120 },
      ],
      createdAt: localDate(-40),
    },
    {
      id: 'ctr-04',
      clientId: 'cli-06',
      plantIds: ['plt-009'],
      startsAt: localDate(-60),
      endsAt: localDate(300),
      monthlyValue: 2700,
      preventiveVisitsPerYear: 4,
      sla: [
        { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 12 },
        { priority: 'Alta', firstResponseHours: 8, resolutionHours: 24 },
        { priority: 'Média', firstResponseHours: 16, resolutionHours: 48 },
        { priority: 'Baixa', firstResponseHours: 32, resolutionHours: 96 },
      ],
      createdAt: localDate(-60),
    },
  ],
}
