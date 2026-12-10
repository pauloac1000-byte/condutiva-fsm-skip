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
