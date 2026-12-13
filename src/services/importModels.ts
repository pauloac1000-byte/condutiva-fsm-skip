/**
 * Modelos de planilha (CSV) para importação dos dados reais da Condutiva.
 *
 * Cada modelo segue a MESMA convenção:
 *  - 1ª linha: comentário "# obrigatorio: campo1,campo2" com os campos
 *    obrigatórios da coleção no PocketBase;
 *  - 2ª linha: cabeçalho com os NOMES EXATOS dos campos do banco;
 *  - 3ª linha: exemplo com valores plausíveis do domínio (sensores de
 *    umidade, automação industrial, painéis elétricos).
 *
 * Os arquivos usam separador ";" e BOM (mesmo padrão do buildCsv em
 * src/lib/csv.ts), para abrir direito no Excel pt-BR.
 */

export interface CsvModeloCampo {
  /** Nome EXATO do campo no PocketBase (vai no cabeçalho do CSV). */
  nome: string
  /** Rótulo amigável para a UI. */
  rotulo: string
  /** true quando o campo é obrigatório na coleção. */
  obrigatorio: boolean
  /** Valor de exemplo plausível do domínio Condutiva. */
  exemplo: string
  /** Observação curta sobre o formato esperado (opcional). */
  dica?: string
}

export interface CsvModelo {
  /** Nome do arquivo baixado. */
  arquivo: string
  /** Nome da coleção no PocketBase. */
  colecao: string
  titulo: string
  descricao: string
  campos: CsvModeloCampo[]
}

/** Campos ignorados nos modelos: internos do sistema. */
const CAMPOS_SISTEMA = new Set(['seed_ref', 'created', 'updated', 'id'])

/** Relação obrigatória indica o campo da coleção-alvo: o CSV usa o id. */
function campo(
  nome: string,
  rotulo: string,
  obrigatorio: boolean,
  exemplo: string,
  dica?: string,
): CsvModeloCampo {
  return { nome, rotulo, obrigatorio, exemplo, dica }
}

/** clientes: nome, cnpj (índice único), segmento, cidade, estado, contato, telefone, status. */
export const MODELO_CLIENTES: CsvModelo = {
  arquivo: 'clientes.csv',
  colecao: 'clientes',
  titulo: 'Clientes',
  descricao: 'Razão social e dados de contato dos clientes. O CNPJ é único — um cliente por CNPJ.',
  campos: [
    campo('nome', 'Razão social', true, 'FAZENDA DOIS IRMAOS LTDA', 'Nome oficial do cliente'),
    campo('cnpj', 'CNPJ', true, '12.345.678/0001-90', 'Único por cliente'),
    campo('codigo_erp', 'Código no ERP', false, 'CLI-1042'),
    campo(
      'segmento',
      'Segmento',
      false,
      'Agro',
      'Concreto, Ração, Cimento, Química, Mineração ou Agro',
    ),
    campo('cidade', 'Cidade', false, 'Sorriso'),
    campo('estado', 'UF', false, 'MT'),
    campo('contato', 'Contato', false, 'Evandro Bedin', 'Pessoa de contato'),
    campo('telefone', 'Telefone', false, '(66) 3544-0662', 'Com DDD'),
    campo('status', 'Status', false, 'Ativo', 'Ativo, Prospect ou Inativo (padrão: Ativo)'),
  ],
}

/** plantas: cliente (relação obrigatória), nome, endereço, cidade, estado. */
export const MODELO_PLANTAS: CsvModelo = {
  arquivo: 'plantas.csv',
  colecao: 'plantas',
  titulo: 'Plantas',
  descricao:
    'Unidades/fazendas onde a Condutiva atende. Cada planta pertence a um cliente (coluna cliente = id do cliente no banco).',
  campos: [
    campo(
      'cliente',
      'Cliente (id)',
      true,
      '<id do cliente no banco>',
      'Relação: id do registro em clientes',
    ),
    campo('nome', 'Nome da planta', true, 'Fazenda Dois Irmãos — Sede'),
    campo('endereco', 'Endereço', true, 'RODOVIA MT 242, KM 07', 'Rua/rodovia, número e bairro'),
    campo('cidade', 'Cidade', true, 'Sorriso'),
    campo('estado', 'UF', true, 'MT'),
    campo('latitude', 'Latitude', false, '-12.5453', 'Opcional, para roteirização'),
    campo('longitude', 'Longitude', false, '-55.7113', 'Opcional, para roteirização'),
    campo('horario_acesso', 'Horário de acesso', false, '07:00 às 17:00'),
    campo(
      'requisitos_seguranca',
      'Requisitos de segurança',
      false,
      'NR-10; integração de campo; EPI obrigatório',
    ),
    campo(
      'email_contato',
      'E-mail de contato',
      false,
      'contato@fazenda.com.br',
      'Destinatário do aceite por e-mail',
    ),
  ],
}

/** ativos: tipo, modelo, numero_serie (índice único), planta (relação), datas. */
export const MODELO_ATIVOS: CsvModelo = {
  arquivo: 'ativos.csv',
  colecao: 'ativos',
  titulo: 'Ativos',
  descricao:
    'Equipamentos instalados em campo (sensores, controladores, painéis). Número de série é único; cada ativo pertence a uma planta.',
  campos: [
    campo(
      'tipo',
      'Tipo',
      true,
      'Sensor de Umidade',
      'Sensor de Umidade, Controlador, Painel Elétrico, Supervisório ou Outro',
    ),
    campo('modelo', 'Modelo', true, 'RG-5200'),
    campo('numero_serie', 'Número de série', true, 'SENS-2026-0001', 'Único por ativo'),
    campo(
      'planta',
      'Planta (id)',
      true,
      '<id da planta no banco>',
      'Relação: id do registro em plantas',
    ),
    campo('instalado_em', 'Instalado em', false, '2026-11-30', 'Data AAAA-MM-DD'),
    campo('garantia_ate', 'Garantia até', false, '2027-11-30', 'Data AAAA-MM-DD'),
    campo('ponto_instalacao', 'Ponto de instalação', false, 'Silo 3 — saída do secador'),
    campo('versao_programa', 'Versão do programa', false, 'v2.4.1'),
    campo('observacoes', 'Observações', false, 'Calibração anual recomendada'),
    campo(
      'controlador',
      'Controlador (id)',
      false,
      '',
      'Relação opcional: id do ativo controlador',
    ),
  ],
}

/** pecas: codigo (índice único), descricao, equipamentos_compativeis (JSON), custo, ponto_reposicao. */
export const MODELO_PECAS: CsvModelo = {
  arquivo: 'pecas.csv',
  colecao: 'pecas',
  titulo: 'Peças',
  descricao:
    'Catálogo de peças de reposição. O código é único. Equipamentos compatíveis é uma lista JSON de tipos de equipamento.',
  campos: [
    campo('codigo', 'Código', true, 'PEC-RG5200-EXK', 'Único por peça'),
    campo('descricao', 'Descrição', true, 'Extensor de coleta RG-5200'),
    campo(
      'equipamentos_compativeis',
      'Equipamentos compatíveis',
      false,
      '["RG-5200","CA-1000"]',
      'Lista JSON entre aspas — escape as aspas internas no Excel',
    ),
    campo('custo', 'Custo (R$)', false, '185,90', 'Número com vírgula decimal no Excel'),
    campo('ponto_reposicao', 'Ponto de reposição', false, '2', 'Quantidade mínima em estoque'),
  ],
}

/** estoque_saldos: peca (relação), local, quantidade — o "estoque inicial" da operação. */
export const MODELO_ESTOQUE: CsvModelo = {
  arquivo: 'estoque_inicial.csv',
  colecao: 'estoque_saldos',
  titulo: 'Estoque inicial',
  descricao:
    'Saldo inicial de cada peça por local (almoxarifado ou veículo). Cada linha é o saldo de UMA peça em UM local.',
  campos: [
    campo('peca', 'Peça (id)', true, '<id da peça no banco>', 'Relação: id do registro em pecas'),
    campo('local', 'Local', true, 'almox-paulinia', 'almox-paulinia ou veic-<id do técnico>'),
    campo('quantidade', 'Quantidade', true, '12', 'Número inteiro'),
  ],
}

/** Todos os modelos, na ordem exibida na tela. */
export const MODELOS_CSV: CsvModelo[] = [
  MODELO_CLIENTES,
  MODELO_PLANTAS,
  MODELO_ATIVOS,
  MODELO_PECAS,
  MODELO_ESTOQUE,
]

/** Monta o conteúdo do CSV de um modelo, com a linha de comentário dos obrigatórios. */
export function csvDoModelo(modelo: CsvModelo): string {
  const obrig = modelo.campos.filter((c) => c.obrigatorio).map((c) => c.nome)
  const cabecalho = modelo.campos.map((c) => c.nome)
  const exemplo = modelo.campos.map((c) => c.exemplo)
  const esc = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const linhas = [
    `# obrigatorio: ${obrig.join(',')}`,
    cabecalho.map(esc).join(';'),
    exemplo.map(esc).join(';'),
  ]
  return `\uFEFF${linhas.join('\r\n')}`
}

export { CAMPOS_SISTEMA }
