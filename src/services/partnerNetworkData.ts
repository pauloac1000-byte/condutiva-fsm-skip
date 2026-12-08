/** Constantes da rede de parceiros: UFs, documentos, certificações e trilhas. */

/** As 27 UFs do Brasil, na ordem oficial (para o mapa de cobertura). */
export const BR_UFS = [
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

export type Uf = (typeof BR_UFS)[number]

export const UF_LABEL: Record<string, string> = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
}

/** Tipos de equipamento (mesmos tipos de habilidade da matriz da Equipe). */
export const EQUIPMENT_TYPES = [
  'Sensor de Umidade',
  'Controlador',
  'Painel Elétrico',
  'Supervisório',
] as const

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number]

/** Trilha de treinamento: cursos obrigatórios por tipo de equipamento. */
export const TRAIL_STEPS_BY_EQUIPMENT: Record<EquipmentType, string[]> = {
  'Sensor de Umidade': [
    'Fundamentos de umidade no grão',
    'Instalação e fixação do sensor',
    'Calibração com padrão de referência',
  ],
  Controlador: [
    'Arquitetura do controlador',
    'Integração Modbus e protocolos',
    'Diagnóstico de falhas de campo',
  ],
  'Painel Elétrico': [
    'Leitura de projeto elétrico',
    'Montagem e eletrocalhas',
    'Energização e testes de malha',
  ],
  Supervisório: ['Configuração do supervisório', 'Criação de telas e alarmes'],
}

export const DOCUMENT_KINDS = [
  'Contrato social',
  'Cartão CNPJ',
  'ART do responsável técnico',
  'Comprovante de endereço',
  'Certidão negativa de débitos',
] as const

/** Documentos sem os quais o parceiro não pode ser aprovado. */
export const REQUIRED_DOCUMENT_KINDS: string[] = [
  'Contrato social',
  'Cartão CNPJ',
  'ART do responsável técnico',
]

/** Certificações sem as quais o parceiro não pode ser aprovado. */
export const REQUIRED_CERTIFICATION_TYPES: string[] = ['NR-10', 'NR-35']

export const APPROVAL_WARNING =
  'O parceiro só é aprovado com documentos e certificações obrigatórios válidos e a trilha de treinamento concluída.'
