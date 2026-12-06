export const PROFILE_ROLES = ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro'] as const
export type ProfileRole = (typeof PROFILE_ROLES)[number]

export type OrderStatus =
  | 'Aberta'
  | 'Agendada'
  | 'Em Execução'
  | 'Aguardando Peça'
  | 'Concluída'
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

export interface ServiceOrder {
  id: string
  clientId: string
  type: ServiceType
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
  description: string
  internalNotes: string
  validationPending: boolean
  history: HistoryEntry[]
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
  type: 'SLA' | 'Estoque' | 'Garantia'
  severity: 'info' | 'warning' | 'danger'
  title: string
  description: string
  date: string
  read: boolean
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
      status: 'Aberta',
      priority: 'Alta',
      technicianId: 'tec-01',
      openedAt: localDate(-2),
      scheduledAt: localDate(1),
      deadline: localDate(2),
      value: 9800,
      location: 'Unidade de secagem — Rio Verde/GO',
      description: 'Instalação de oito sensores de umidade no secador principal.',
      internalNotes: 'Confirmar protocolo Modbus antes da visita.',
      validationPending: false,
      history: history('041', [
        [-2, 9, 'foi aberta', 'Paula N.'],
        [-1, 15, 'foi priorizada como Alta', 'Marina C.'],
      ]),
    },
    {
      id: 'OS-2024-042',
      clientId: 'cli-02',
      type: 'Comissionamento de Automação',
      status: 'Agendada',
      priority: 'Média',
      technicianId: 'tec-02',
      openedAt: localDate(-4),
      scheduledAt: localDate(0),
      deadline: localDate(3),
      value: 14600,
      location: 'Planta 2 — Campinas/SP',
      description: 'Comissionamento da nova linha de envase.',
      internalNotes: 'Janela de parada confirmada das 8h às 14h.',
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
      status: 'Em Execução',
      priority: 'Crítica',
      technicianId: 'tec-03',
      openedAt: localDate(-5),
      scheduledAt: localDate(0),
      deadline: localDate(0),
      value: 7200,
      location: 'Galpão B — Sorocaba/SP',
      description: 'Diagnóstico de falha intermitente no CCM.',
      internalNotes: 'Cliente opera com painel redundante até a liberação.',
      validationPending: false,
      history: history('043', [
        [-5, 8, 'foi aberta', 'Renato A.'],
        [0, 8, 'avançou para Em Execução', 'Diego M.'],
      ]),
    },
    {
      id: 'OS-2024-044',
      clientId: 'cli-04',
      type: 'Calibração',
      status: 'Aguardando Peça',
      priority: 'Alta',
      technicianId: 'tec-04',
      openedAt: localDate(-8),
      scheduledAt: localDate(-3),
      deadline: localDate(-1),
      value: 5300,
      location: 'ETA Norte — Uberlândia/MG',
      description: 'Calibração de transmissores e troca de sonda.',
      internalNotes: 'Sonda SU-400 reservada no estoque central.',
      validationPending: false,
      history: history('044', [
        [-8, 11, 'foi aberta', 'Paula N.'],
        [-2, 16, 'avançou para Aguardando Peça', 'Fernanda R.'],
      ]),
    },
    {
      id: 'OS-2024-045',
      clientId: 'cli-05',
      type: 'Laudo Técnico',
      status: 'Concluída',
      priority: 'Média',
      technicianId: 'tec-01',
      openedAt: localDate(-7),
      scheduledAt: localDate(-4),
      deadline: localDate(-2),
      concludedAt: localDate(-3),
      value: 4800,
      location: 'Armazém 3 — Cascavel/PR',
      description: 'Laudo de conformidade do sistema de medição.',
      internalNotes: 'Laudo enviado ao contato técnico.',
      validationPending: false,
      history: history('045', [
        [-7, 9, 'foi aberta', 'Paula N.'],
        [-4, 8, 'avançou para Em Execução', 'Carlos M.'],
        [-3, 17, 'foi concluída', 'Carlos M.'],
      ]),
    },
    {
      id: 'OS-2024-046',
      clientId: 'cli-07',
      type: 'Manutenção de Painel Elétrico',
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
      validationPending: false,
      history: history('046', [
        [-16, 13, 'foi aberta', 'Renato A.'],
        [-10, 18, 'foi concluída', 'Diego M.'],
      ]),
    },
    {
      id: 'OS-2024-047',
      clientId: 'cli-02',
      type: 'Calibração',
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
      status: 'Cancelada',
      priority: 'Baixa',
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
      status: 'Aberta',
      priority: 'Crítica',
      technicianId: 'tec-02',
      openedAt: localDate(-4),
      deadline: localDate(-2),
      value: 18900,
      location: 'Linha de mistura — Jundiaí/SP',
      description: 'Partida assistida do sistema de dosagem.',
      internalNotes: 'Aguardando confirmação de acesso da engenharia.',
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
      status: 'Agendada',
      priority: 'Média',
      technicianId: 'tec-06',
      openedAt: localDate(-3),
      scheduledAt: localDate(1),
      deadline: localDate(4),
      value: 7600,
      location: 'Forno de clínquer 2 — Joinville/SC',
      description: 'Revisão preventiva de painel elétrico.',
      internalNotes: 'Parceiro autorizado para intervenção supervisionada.',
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
      status: 'Em Execução',
      priority: 'Alta',
      technicianId: 'tec-07',
      openedAt: localDate(-6),
      scheduledAt: localDate(0),
      deadline: localDate(1),
      value: 8400,
      location: 'Silo 7 — Rio Verde/GO',
      description: 'Substituição e parametrização de sensores.',
      internalNotes: 'Validar leituras com o laboratório do cliente.',
      validationPending: false,
      history: history('051', [
        [-6, 9, 'foi aberta', 'Paula N.'],
        [0, 7, 'avançou para Em Execução', 'Camila D.'],
      ]),
    },
    {
      id: 'OS-2024-052',
      clientId: 'cli-05',
      type: 'Manutenção de Painel Elétrico',
      status: 'Concluída',
      priority: 'Média',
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
      status: 'Concluída',
      priority: 'Alta',
      technicianId: 'tec-05',
      openedAt: localDate(-54),
      scheduledAt: localDate(-48),
      deadline: localDate(-44),
      concludedAt: localDate(-45),
      value: 22400,
      location: 'EEE Central — Uberlândia/MG',
      description: 'Comissionamento de telemetria e supervisório.',
      internalNotes: 'Operação assistida concluída.',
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
      status: 'Concluída',
      priority: 'Média',
      technicianId: 'tec-01',
      openedAt: localDate(-78),
      scheduledAt: localDate(-73),
      deadline: localDate(-68),
      concludedAt: localDate(-70),
      value: 13600,
      location: 'Forno 2 — Sorocaba/SP',
      description: 'Instrumentação de umidade na matéria-prima.',
      internalNotes: 'Treinamento da operação realizado.',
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
      status: 'Aguardando Peça',
      priority: 'Média',
      technicianId: 'tec-02',
      openedAt: localDate(-6),
      scheduledAt: localDate(2),
      deadline: localDate(5),
      value: 4100,
      location: 'Usina de concreto — Londrina/PR',
      description: 'Troca de módulo e calibração de leitura.',
      internalNotes: 'Módulo de reposição chega em dois dias.',
      validationPending: false,
      history: history('055', [
        [-6, 13, 'foi aberta', 'Paula N.'],
        [-1, 11, 'avançou para Aguardando Peça', 'Aline F.'],
      ]),
    },
    {
      id: 'OS-2024-056',
      clientId: 'cli-06',
      type: 'Laudo Técnico',
      status: 'Aberta',
      priority: 'Baixa',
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
      status: 'Concluída',
      priority: 'Alta',
      technicianId: 'tec-04',
      openedAt: localDate(-11),
      scheduledAt: localDate(-8),
      deadline: localDate(-5),
      concludedAt: localDate(-6),
      value: 9100,
      location: 'Obra do Reservatório Sul — Londrina/PR',
      description: 'Instalação de sensores na usina de concreto.',
      internalNotes: 'Telemetria validada com o centro de controle.',
      validationPending: false,
      history: history('057', [
        [-11, 9, 'foi aberta', 'Marina C.'],
        [-6, 17, 'foi concluída', 'Fernanda R.'],
      ]),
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
}
