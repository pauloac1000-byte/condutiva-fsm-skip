/**
 * Importação dos registros de exemplo de src/data/exampleData.ts para as
 * coleções reais do negócio (dados de teste — o app continua lendo o
 * exampleData.ts; este banco espelha o mesmo conteúdo para o backend).
 *
 * Regras:
 * - Idempotente: cada bloco de importação é pulado se a coleção de destino
 *   JÁ tiver registros (checado por contagem), e os valores relativos a
 *   "hoje" (datas de agenda, prazos) são recalculados a cada execução — a
 *   migração roda uma única vez na prática; a checagem de contagem garante
 *   que reaplicar não duplique nada.
 * - Ordem respeitando as relações: clientes → plantas → ativos → pessoas →
 *   tipos_servico → contratos → ordens_servico → entregáveis/aceites →
 *   pecas → estoque_saldos → movimentações → ofertas_parceiro.
 * - MAPA DE IDS: cada registro do exemplo tem id de string (ex. "cli-01");
 *   ao inserir guardamos o id real criado e resolvemos as relações (cliente,
 *   planta, ativo, contrato, tecnico, parceiro, peca etc.) pelo mapa.
 * - Coleções intocadas: users, user_profiles, sync_log, offline_media.
 */

const DAY_MS = 24 * 60 * 60 * 1000

// ----------------------------------------------------------------------
// Utilidades
// ----------------------------------------------------------------------

/** Conta registros de uma coleção (0 quando a coleção não existe). */
function countRecords(app, name) {
  try {
    return app.findRecordsByFilter(name, "id != ''", '', 1, 0).length
  } catch (_) {
    return 0
  }
}

/** Objeto Collection da coleção — exigido por new Record (string causa panic). */
function col(app, name) {
  return app.findCollectionByNameOrId(name)
}

/** Garante o campo auxiliar seed_ref (idempotência e rollback do seed). */
function ensureSeedRef(app, name) {
  const collection = col(app, name)
  let has = false
  try {
    has = !!collection.fields.getByName('seed_ref')
  } catch (_) {
    has = false
  }
  if (!has) {
    collection.fields.add(new TextField({ name: 'seed_ref' }))
    app.save(collection)
  }
}

/** Busca um registro pelo seu id do exemplo armazenado em `seed_ref`. */
function findByRef(app, name, seedRef) {
  try {
    return app.findFirstRecordByFilter(name, 'seed_ref = {:ref}', { ref: seedRef })
  } catch (_) {
    return null
  }
}

/** Data "hoje ± n dias" no formato YYYY-MM-DD (mesma regra do exampleData). */
function localDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * DAY_MS)
  d.setHours(12, 0, 0, 0)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Data/hora "hoje ± n dias, h:min" no formato YYYY-MM-DDTHH:mm:00. */
function localDateTime(offsetDays, hour, minute) {
  minute = minute || 0
  return `${localDate(offsetDays)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
}

/**
 * Converte uma data do exemplo para o formato de `date` do PocketBase:
 * "YYYY-MM-DD" vira "YYYY-MM-DD 12:00:00.000Z"; string com hora vira
 * "YYYY-MM-DD HH:mm:00.000Z". Date-only sem âncora de "hoje" é mantida
 * absoluta (datas de garantia/instalação não são relativas).
 */
function toPbDate(value) {
  if (!value) return ''
  // "YYYY-MM-DDTHH:mm(:ss)" — datas relativas geradas pelo exemplo
  if (value.length > 10) {
    return value.slice(0, 10) + ' ' + value.slice(11, 19) + '.000Z'
  }
  return value + ' 12:00:00.000Z'
}

/** Histórico da OS: mesmo formato do exampleData (já resolvido em datas). */
function buildHistory(entries) {
  return entries.map(function (entry, index) {
    return {
      id: entry.id,
      date: toPbDate(entry.date),
      event: entry.event,
      author: entry.author,
    }
  })
}

// ----------------------------------------------------------------------
// Migração
// ----------------------------------------------------------------------

migrate(
  (app) => {
    // Campos auxiliares de importação (seed_ref) — ignorados pelo app.
    const seedCollections = [
      'clientes',
      'plantas',
      'ativos',
      'pessoas',
      'tipos_servico',
      'contratos',
      'ordens_servico',
      'ordem_entregaveis',
      'ordem_aceites',
      'pecas',
      'estoque_saldos',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ]
    seedCollections.forEach((name) => ensureSeedRef(app, name))

    // ------------------------------------------------------------------
    // 1. clientes
    // ------------------------------------------------------------------
    const clientes = [
      {
        ref: 'cli-01',
        nome: 'AgroVale Sementes S.A.',
        cnpj: '12.345.678/0001-90',
        codigo_erp: 'M8-0121',
        segmento: 'Agro',
        cidade: 'Rio Verde',
        estado: 'GO',
        contato: 'Luciana Prado',
        telefone: '(64) 99231-4012',
        status: 'Ativo',
      },
      {
        ref: 'cli-02',
        nome: 'NutriFoods Brasil Ltda.',
        cnpj: '23.456.789/0001-01',
        codigo_erp: 'M8-1042',
        segmento: 'Ração',
        cidade: 'Campinas',
        estado: 'SP',
        contato: 'Eduardo Lima',
        telefone: '(19) 99876-2101',
        status: 'Ativo',
      },
      {
        ref: 'cli-03',
        nome: 'Pedra Forte Mineração Ltda.',
        cnpj: '34.567.890/0001-23',
        codigo_erp: 'M8-2087',
        segmento: 'Mineração',
        cidade: 'Sorocaba',
        estado: 'SP',
        contato: 'Marta Dias',
        telefone: '(15) 99123-8877',
        status: 'Ativo',
      },
      {
        ref: 'cli-04',
        nome: 'Águas do Cerrado Tratamento Químico Ltda.',
        cnpj: '45.678.901/0001-34',
        codigo_erp: 'M8-3110',
        segmento: 'Química',
        cidade: 'Uberlândia',
        estado: 'MG',
        contato: 'Felipe Teles',
        telefone: '(34) 99655-2040',
        status: 'Ativo',
      },
      {
        ref: 'cli-05',
        nome: 'Cooperativa Agroindustrial Horizonte',
        cnpj: '56.789.012/0001-45',
        codigo_erp: 'M8-4125',
        segmento: 'Agro',
        cidade: 'Cascavel',
        estado: 'PR',
        contato: 'Sérgio Mota',
        telefone: '(45) 99841-7733',
        status: 'Ativo',
      },
      {
        ref: 'cli-06',
        nome: 'Doce Serra Alimentos e Nutrição Animal Ltda.',
        cnpj: '67.890.123/0001-56',
        codigo_erp: 'M8-5133',
        segmento: 'Ração',
        cidade: 'Jundiaí',
        estado: 'SP',
        contato: 'Bianca Luz',
        telefone: '(11) 98123-4500',
        status: 'Prospect',
      },
      {
        ref: 'cli-07',
        nome: 'Cimento Vale do Sul S.A.',
        cnpj: '78.901.234/0001-67',
        codigo_erp: 'M8-6148',
        segmento: 'Cimento',
        cidade: 'Joinville',
        estado: 'SC',
        contato: 'Roberto Sá',
        telefone: '(47) 99612-3388',
        status: 'Ativo',
      },
      {
        ref: 'cli-08',
        nome: 'Pré-Moldados Cerrado Concreto Ltda.',
        cnpj: '89.012.345/0001-78',
        codigo_erp: 'M8-7156',
        segmento: 'Concreto',
        cidade: 'Londrina',
        estado: 'PR',
        contato: 'Cíntia Ramos',
        telefone: '(43) 99674-1122',
        status: 'Prospect',
      },
    ]
    const mapCliente = {}
    if (countRecords(app, 'clientes') === 0) {
      for (const c of clientes) {
        const rec = new Record(col(app, 'clientes'))
        rec.set('seed_ref', c.ref)
        rec.set('nome', c.nome)
        rec.set('cnpj', c.cnpj)
        rec.set('codigo_erp', c.codigo_erp)
        rec.set('segmento', c.segmento)
        rec.set('cidade', c.cidade)
        rec.set('estado', c.estado)
        rec.set('contato', c.contato)
        rec.set('telefone', c.telefone)
        rec.set('status', c.status)
        app.save(rec)
        mapCliente[c.ref] = rec.id
      }
    } else {
      for (const c of clientes) {
        const found = findByRef(app, 'clientes', c.ref)
        if (found) mapCliente[c.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 2. plantas
    // ------------------------------------------------------------------
    const plantas = [
      {
        ref: 'plt-014',
        cliente: 'cli-01',
        nome: 'Fazenda Boa Safra — Sorriso',
        endereco: 'Rodovia BR-163, km 212, Zona Rural',
        cidade: 'Sorriso',
        estado: 'MT',
        latitude: -12.5453,
        longitude: -55.7113,
        horario_acesso: 'Seg a Sáb, 6h às 18h',
        requisitos_seguranca: 'NR-10; NR-35; integração de prestadores na portaria',
        email_contato: 'campo@boasafra.com.br',
      },
      {
        ref: 'plt-001',
        cliente: 'cli-01',
        nome: 'Unidade de Beneficiamento de Sementes',
        endereco: 'Rodovia BR-060, km 397, Distrito Industrial',
        cidade: 'Rio Verde',
        estado: 'GO',
        latitude: -17.7923,
        longitude: -50.9256,
        horario_acesso: 'Seg a Sex, 7h às 17h',
        requisitos_seguranca: 'NR-12; integração de visitantes na portaria; EPI obrigatório',
      },
      {
        ref: 'plt-002',
        cliente: 'cli-01',
        nome: 'Silos Centro-Oeste',
        endereco: 'Rodovia GO-174, km 12, Zona Rural',
        cidade: 'Rio Verde',
        estado: 'GO',
        latitude: -17.6102,
        longitude: -50.9931,
        horario_acesso: 'Seg a Sáb, 6h às 20h',
        requisitos_seguranca:
          'NR-33 para trabalho em silo; integração de prestadores; bloqueio LOTO',
      },
      {
        ref: 'plt-003',
        cliente: 'cli-02',
        nome: 'Planta Campinas — Fabril',
        endereco: 'Av. das Nações Unidas, 12400, Distrito Industrial',
        cidade: 'Campinas',
        estado: 'SP',
        latitude: -22.9056,
        longitude: -47.0608,
        horario_acesso: 'Seg a Sex, 8h às 18h',
        requisitos_seguranca: 'NR-10 para painéis; NR-35 quando em altura; crachá temporário',
      },
      {
        ref: 'plt-004',
        cliente: 'cli-02',
        nome: 'Laboratório Campinas',
        endereco: 'Rua das Palmeiras, 210, Nova Campinas',
        cidade: 'Campinas',
        estado: 'SP',
        latitude: -22.9211,
        longitude: -47.0539,
        horario_acesso: 'Seg a Sex, 9h às 17h',
        requisitos_seguranca: 'NR-32; integração no laboratório com responsável designado',
      },
      {
        ref: 'plt-005',
        cliente: 'cli-03',
        nome: 'Usina de Britagem Pedra Forte',
        endereco: 'Estrada Municipal SME-010, km 4, Zona Rural',
        cidade: 'Sorocaba',
        estado: 'SP',
        latitude: -23.5475,
        longitude: -47.3972,
        horario_acesso: 'Seg a Sex, 7h às 16h',
        requisitos_seguranca: 'NR-22 mineração; integração obrigatória; capacete e colete',
      },
      {
        ref: 'plt-006',
        cliente: 'cli-04',
        nome: 'ETA Norte',
        endereco: 'Av. Rondon Pacheco, 4600, Copacabana',
        cidade: 'Uberlândia',
        estado: 'MG',
        latitude: -18.9186,
        longitude: -48.2831,
        horario_acesso: '24 horas, com agendamento prévio',
        requisitos_seguranca: 'NR-33 espaço confinado; NR-10; integração na portaria norte',
      },
      {
        ref: 'plt-007',
        cliente: 'cli-04',
        nome: 'Laboratório Central de Análises',
        endereco: 'Rua Bernardo Guimarães, 1150, Santa Mônica',
        cidade: 'Uberlândia',
        estado: 'MG',
        latitude: -18.8932,
        longitude: -48.2578,
        horario_acesso: 'Seg a Sex, 8h às 17h',
        requisitos_seguranca: 'NR-32; acompanhamento de responsável do laboratório',
      },
      {
        ref: 'plt-008',
        cliente: 'cli-05',
        nome: 'Armazém Graneleiro Horizonte',
        endereco: 'Rodovia PR-317, km 88, Parque Industrial',
        cidade: 'Cascavel',
        estado: 'PR',
        latitude: -24.9555,
        longitude: -53.4552,
        horario_acesso: 'Seg a Sáb, 6h às 19h',
        requisitos_seguranca: 'NR-12; integração de motoristas e prestadores',
      },
      {
        ref: 'plt-009',
        cliente: 'cli-06',
        nome: 'Fábrica Jundiaí — Linhas de Ração',
        endereco: 'Rodovia Anhanguera, km 58, Distrito Industrial',
        cidade: 'Jundiaí',
        estado: 'SP',
        latitude: -23.1857,
        longitude: -46.8971,
        horario_acesso: 'Seg a Sex, 7h às 16h',
        requisitos_seguranca: 'NR-12; NR-10; integração com registro na portaria',
      },
      {
        ref: 'plt-010',
        cliente: 'cli-06',
        nome: 'Centro de Distribuição Jundiaí',
        endereco: 'Av. Antônio Frederico Ozanan, 6600, Distrito Industrial',
        cidade: 'Jundiaí',
        estado: 'SP',
        latitude: -23.2021,
        longitude: -46.8842,
        horario_acesso: 'Seg a Sex, 6h às 22h',
        requisitos_seguranca: 'Integração de visitantes; NR-11 para empilhadeiras',
      },
      {
        ref: 'plt-011',
        cliente: 'cli-06',
        nome: 'Usina Doce Serra — Itupeva',
        endereco: 'Rodovia Dom Gabriel Paulino Bueno Couto, km 32, Itupeva',
        cidade: 'Itupeva',
        estado: 'SP',
        latitude: -23.1551,
        longitude: -47.0789,
        horario_acesso: 'Seg a Sex, 8h às 17h',
        requisitos_seguranca: 'NR-12; NR-13 caldeiras; EPI nível 2',
      },
      {
        ref: 'plt-012',
        cliente: 'cli-07',
        nome: 'Planta de Cimento Joinville',
        endereco: 'Rodovia BR-101, km 62, Boa Vista',
        cidade: 'Joinville',
        estado: 'SC',
        latitude: -26.3045,
        longitude: -48.8487,
        horario_acesso: 'Seg a Sáb, 7h às 17h',
        requisitos_seguranca:
          'NR-10 e NR-12; integração de prestadores; permissão de trabalho para área quente',
      },
      {
        ref: 'plt-013',
        cliente: 'cli-08',
        nome: 'Usina de Concreto Londrina',
        endereco: 'Rodovia PR-323, km 12, Gleba Ipê',
        cidade: 'Londrina',
        estado: 'PR',
        latitude: -23.3045,
        longitude: -51.1696,
        horario_acesso: 'Seg a Sex, 6h às 18h',
        requisitos_seguranca: 'NR-18 para obra; NR-35 balizamento; integração no acesso',
      },
    ]
    const mapPlanta = {}
    if (countRecords(app, 'plantas') === 0) {
      for (const p of plantas) {
        const rec = new Record(col(app, 'plantas'))
        rec.set('seed_ref', p.ref)
        rec.set('nome', p.nome)
        rec.set('endereco', p.endereco)
        rec.set('cidade', p.cidade)
        rec.set('estado', p.estado)
        if (typeof p.latitude === 'number') rec.set('latitude', p.latitude)
        if (typeof p.longitude === 'number') rec.set('longitude', p.longitude)
        rec.set('horario_acesso', p.horario_acesso)
        rec.set('requisitos_seguranca', p.requisitos_seguranca)
        if (p.email_contato) rec.set('email_contato', p.email_contato)
        if (mapCliente[p.cliente]) rec.set('cliente', mapCliente[p.cliente])
        app.save(rec)
        mapPlanta[p.ref] = rec.id
      }
    } else {
      for (const p of plantas) {
        const found = findByRef(app, 'plantas', p.ref)
        if (found) mapPlanta[p.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 3. ativos (controlador autorreferenciado resolvido no 2º passe)
    // ------------------------------------------------------------------
    const ativos = [
      {
        ref: 'ast-001',
        planta: 'plt-002',
        tipo: 'Controlador',
        modelo: 'CG1300 com Consec 7.1',
        numero_serie: 'CG1300-84120',
        instalado_em: '2022-03-14',
        garantia_ate: '2025-03-14',
        versao_programa: 'Consec 7.1',
        observacoes: 'Controlador do secador principal dos Silos Centro-Oeste.',
      },
      {
        ref: 'ast-002',
        planta: 'plt-002',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SG42-77104',
        instalado_em: '2022-03-14',
        garantia_ate: '2025-03-14',
        ponto_instalacao: 'Entrada do secador',
        controlador: 'ast-001',
      },
      {
        ref: 'ast-003',
        planta: 'plt-002',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SG42-77118',
        instalado_em: '2022-03-14',
        garantia_ate: '2025-03-14',
        ponto_instalacao: 'Saída do secador',
        controlador: 'ast-001',
      },
      {
        ref: 'ast-004',
        planta: 'plt-003',
        tipo: 'Painel Elétrico',
        modelo: 'CCM-320 Auxiliar',
        numero_serie: 'PNE-33019',
        instalado_em: '2021-08-02',
        garantia_ate: '2024-08-02',
        observacoes: 'Painel de comando da linha de peletização.',
      },
      {
        ref: 'ast-005',
        planta: 'plt-003',
        tipo: 'Controlador',
        modelo: 'CG1300 com Consec 6.9',
        numero_serie: 'CG1300-90233',
        instalado_em: '2023-02-20',
        garantia_ate: '2026-02-20',
        versao_programa: 'Consec 6.9',
        observacoes: 'Controlador da linha de envase nova.',
      },
      {
        ref: 'ast-006',
        planta: 'plt-005',
        tipo: 'Painel Elétrico',
        modelo: 'CCM-250 Redundante',
        numero_serie: 'PNE-41877',
        instalado_em: '2020-11-30',
        garantia_ate: '2023-11-30',
        observacoes: 'CCM com falha intermitente em diagnóstico.',
      },
      {
        ref: 'ast-007',
        planta: 'plt-006',
        tipo: 'Sensor de Umidade',
        modelo: 'SU-400 Volumétrico',
        numero_serie: 'SU40-55120',
        instalado_em: '2023-06-12',
        garantia_ate: '2026-06-12',
        ponto_instalacao: 'Entrada de água bruta — calha Parshall',
        controlador: 'ast-011',
      },
      {
        ref: 'ast-011',
        planta: 'plt-006',
        tipo: 'Supervisório',
        modelo: 'SC-200 Telemetria',
        numero_serie: 'SC2-40961',
        instalado_em: '2023-06-12',
        garantia_ate: '2026-06-12',
        versao_programa: 'Consec 7.1',
        observacoes: 'Supervisório da ETA Norte com telemetria ativa.',
      },
      {
        ref: 'ast-008',
        planta: 'plt-012',
        tipo: 'Painel Elétrico',
        modelo: 'CPT-100BTU Moinho de Clínquer',
        numero_serie: 'PNE-50388',
        instalado_em: '2021-04-18',
        garantia_ate: '2024-04-18',
        observacoes: 'Proteções adequadas em retrofit NR-10 (OS-2024-046).',
      },
      {
        ref: 'ast-009',
        planta: 'plt-012',
        tipo: 'Painel Elétrico',
        modelo: 'CPT-100BTU Forno de Clínquer 2',
        numero_serie: 'PNE-51002',
        instalado_em: '2021-04-18',
        garantia_ate: '2024-04-18',
        observacoes: 'Forno de clínquer 2 — revisão preventiva semestral.',
      },
      {
        ref: 'ast-010',
        planta: 'plt-009',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SG42-80331',
        instalado_em: '2023-09-05',
        garantia_ate: '2026-09-05',
        ponto_instalacao: 'Linha de ração 2 — entrada do secador',
        controlador: 'ast-012',
      },
      {
        ref: 'ast-012',
        planta: 'plt-009',
        tipo: 'Controlador',
        modelo: 'CG1300 com Consec 7.1',
        numero_serie: 'CG1300-77451',
        instalado_em: '2023-09-05',
        garantia_ate: '2026-09-05',
        versao_programa: 'Consec 7.1',
        observacoes: 'Controlador do sistema de aeração das linhas de ração.',
      },
      {
        ref: 'ast-013',
        planta: 'plt-013',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 8 fios plano',
        numero_serie: 'SG42-81440',
        instalado_em: '2023-11-28',
        garantia_ate: '2026-11-28',
        ponto_instalacao: 'Dosagem de areia — caixa de dosagem 2',
        controlador: 'ast-014',
      },
      {
        ref: 'ast-014',
        planta: 'plt-013',
        tipo: 'Controlador',
        modelo: 'CG1300 com Consec 7.0',
        numero_serie: 'CG1300-81007',
        instalado_em: '2023-11-28',
        garantia_ate: '2026-11-28',
        versao_programa: 'Consec 7.0',
        observacoes: 'Controlador da usina de concreto de Londrina.',
      },
      {
        ref: 'ast-015',
        planta: 'plt-008',
        tipo: 'Outro',
        modelo: 'Coletor de Dados M8 Connect',
        numero_serie: 'CD8-30041',
        instalado_em: '2024-02-01',
        garantia_ate: '2026-02-01',
        observacoes: 'Coletor de dados para integração com o ERP M8.',
      },
      {
        ref: 'ast-016',
        planta: 'plt-008',
        tipo: 'Controlador',
        modelo: 'CG1300 com Consec 7.1',
        numero_serie: 'CG1300-90811',
        instalado_em: '2024-02-01',
        garantia_ate: '2026-02-01',
        versao_programa: 'Consec 7.1',
        observacoes: 'Controlador da balança rodoviária do armazém.',
      },
      {
        ref: 'ast-017',
        planta: 'plt-004',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SG42-83112',
        instalado_em: '2023-01-09',
        garantia_ate: '2026-01-09',
        ponto_instalacao: 'Câmara climática 1 — laboratório',
        controlador: 'ast-005',
      },
      {
        ref: 'ast-018',
        planta: 'plt-005',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SG42-84577',
        instalado_em: '2023-05-22',
        garantia_ate: '2026-05-22',
        ponto_instalacao: 'Forno 2 — entrada do secador',
        controlador: 'ast-006',
      },
      {
        ref: 'ast-019',
        planta: 'plt-006',
        tipo: 'Sensor de Umidade',
        modelo: 'SU-400 Volumétrico',
        numero_serie: 'SU40-55318',
        instalado_em: '2024-01-20',
        garantia_ate: '2027-01-20',
        ponto_instalacao: 'Saída de água tratada',
        controlador: 'ast-011',
      },
      {
        ref: 'ast-021',
        planta: 'plt-014',
        tipo: 'Sensor de Umidade',
        modelo: 'SG4200 6 fios cilíndrico',
        numero_serie: 'SU42-88710',
        instalado_em: '2024-03-02',
        garantia_ate: '2027-03-02',
        ponto_instalacao: 'Silo 3 — entrada do secador',
        controlador: 'ast-011',
      },
    ]
    const mapAtivo = {}
    if (countRecords(app, 'ativos') === 0) {
      // 1º passe: cria todos sem controlador; 2º passe: liga o controlador.
      for (const a of ativos) {
        const rec = new Record(col(app, 'ativos'))
        rec.set('seed_ref', a.ref)
        rec.set('tipo', a.tipo)
        rec.set('modelo', a.modelo)
        rec.set('numero_serie', a.numero_serie)
        if (a.instalado_em) rec.set('instalado_em', toPbDate(a.instalado_em))
        if (a.garantia_ate) rec.set('garantia_ate', toPbDate(a.garantia_ate))
        if (a.ponto_instalacao) rec.set('ponto_instalacao', a.ponto_instalacao)
        if (a.versao_programa) rec.set('versao_programa', a.versao_programa)
        if (a.observacoes) rec.set('observacoes', a.observacoes)
        if (mapPlanta[a.planta]) rec.set('planta', mapPlanta[a.planta])
        app.save(rec)
        mapAtivo[a.ref] = rec.id
      }
      for (const a of ativos) {
        if (!a.controlador || !mapAtivo[a.controlador]) continue
        const rec = app.findRecordById('ativos', mapAtivo[a.ref])
        rec.set('controlador', mapAtivo[a.controlador])
        app.save(rec)
      }
    } else {
      for (const a of ativos) {
        const found = findByRef(app, 'ativos', a.ref)
        if (found) mapAtivo[a.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 4. pessoas (equipe técnica)
    // ------------------------------------------------------------------
    const pessoas = [
      {
        ref: 'tec-01',
        nome: 'Carlos Mendes',
        tipo: 'Interno',
        especialidade: 'Sensores de Umidade',
        regiao: 'Campinas',
        cidade_base: 'Campinas',
        estados: ['SP', 'MG'],
        custo_hora: 85,
        custo_km: 1.2,
        diaria_deslocamento: 320,
        telefone: '(19) 99123-4455',
        email: 'carlos@condutiva.com.br',
        perfil_login: 'tecnico',
        habilidades: [
          { type: 'Sensor de Umidade', level: 3 },
          { type: 'Controlador', level: 2 },
          { type: 'Supervisório', level: 1 },
        ],
        certificacoes: [
          { id: 'cert-01a', type: 'NR-10', expiresAt: localDate(18) },
          { id: 'cert-01b', type: 'NR-35', expiresAt: '2027-03-14' },
        ],
        ativo: true,
      },
      {
        ref: 'tec-08',
        nome: 'Marina Costa',
        tipo: 'Interno',
        especialidade: 'Automação Industrial',
        regiao: 'Sudeste',
        cidade_base: 'Curitiba',
        estados: ['PR', 'SC', 'SP'],
        custo_hora: 96,
        custo_km: 1.2,
        diaria_deslocamento: 350,
        telefone: '(41) 99654-2211',
        email: 'marina@condutiva.com.br',
        perfil_login: 'lider',
        habilidades: [
          { type: 'Controlador', level: 3 },
          { type: 'Painel Elétrico', level: 3 },
          { type: 'Supervisório', level: 2 },
        ],
        certificacoes: [
          { id: 'cert-08a', type: 'NR-10', expiresAt: '2027-05-20' },
          { id: 'cert-08b', type: 'NR-12', expiresAt: '2026-11-02' },
        ],
        ativo: true,
      },
      {
        ref: 'tec-02',
        nome: 'Aline Freitas',
        tipo: 'Interno',
        especialidade: 'Automação Industrial',
        regiao: 'Sorocaba',
        cidade_base: 'Sorocaba',
        estados: ['SP'],
        custo_hora: 80,
        custo_km: 1.2,
        diaria_deslocamento: 300,
        telefone: '(15) 99123-1010',
        email: 'aline@condutiva.com.br',
        perfil_login: 'tecnico',
        habilidades: [
          { type: 'Sensor de Umidade', level: 2 },
          { type: 'Controlador', level: 2 },
        ],
        certificacoes: [{ id: 'cert-02a', type: 'NR-10', expiresAt: '2027-04-11' }],
        ativo: true,
      },
      {
        ref: 'tec-03',
        nome: 'Diego Martins',
        tipo: 'Interno',
        especialidade: 'Painéis Elétricos',
        regiao: 'Triângulo Mineiro',
        cidade_base: 'Uberaba',
        estados: ['MG', 'SP'],
        custo_hora: 84,
        custo_km: 1.2,
        diaria_deslocamento: 310,
        telefone: '(34) 99123-2020',
        email: 'diego.martins@condutiva.com.br',
        perfil_login: 'tecnico',
        habilidades: [
          { type: 'Painel Elétrico', level: 3 },
          { type: 'Controlador', level: 1 },
        ],
        certificacoes: [{ id: 'cert-03a', type: 'NR-10', expiresAt: '2027-02-08' }],
        ativo: true,
      },
      {
        ref: 'tec-04',
        nome: 'Fernanda Reis',
        tipo: 'Interno',
        especialidade: 'Sensores de Umidade',
        regiao: 'Goiás',
        cidade_base: 'Goiânia',
        estados: ['GO', 'MT'],
        custo_hora: 79,
        custo_km: 1.15,
        diaria_deslocamento: 300,
        telefone: '(62) 99123-3030',
        email: 'fernanda@condutiva.com.br',
        perfil_login: 'tecnico',
        habilidades: [{ type: 'Sensor de Umidade', level: 3 }],
        certificacoes: [{ id: 'cert-04b', type: 'NR-10', expiresAt: '2027-01-19' }],
        ativo: true,
      },
      {
        ref: 'tec-05',
        nome: 'Lucas Moura',
        tipo: 'Interno',
        especialidade: 'Automação Industrial',
        regiao: 'Paraná',
        cidade_base: 'Londrina',
        estados: ['PR', 'SC'],
        custo_hora: 81,
        custo_km: 1.2,
        diaria_deslocamento: 310,
        telefone: '(43) 99123-4040',
        email: 'lucas@condutiva.com.br',
        perfil_login: 'tecnico',
        habilidades: [
          { type: 'Supervisório', level: 2 },
          { type: 'Controlador', level: 2 },
        ],
        certificacoes: [{ id: 'cert-05c', type: 'NR-35', expiresAt: '2027-03-28' }],
        ativo: true,
      },
      {
        ref: 'mem-04',
        nome: 'Anderson Luiz Pereira',
        tipo: 'Interno',
        regiao: 'Sul',
        cidade_base: 'Porto Alegre',
        estados: ['RS', 'SC'],
        custo_hora: 78,
        custo_km: 1.1,
        diaria_deslocamento: 300,
        telefone: '(51) 99412-7788',
        email: 'anderson@condutiva.com.br',
        habilidades: [
          { type: 'Painel Elétrico', level: 2 },
          { type: 'Controlador', level: 1 },
        ],
        certificacoes: [{ id: 'cert-04a', type: 'NR-10', expiresAt: '2027-02-11' }],
        ativo: true,
      },
      {
        ref: 'mem-05',
        nome: 'Juliana Castro',
        tipo: 'Interno',
        regiao: 'Sudeste',
        cidade_base: 'Belo Horizonte',
        estados: ['MG', 'SP', 'GO'],
        custo_hora: 88,
        custo_km: 1.15,
        diaria_deslocamento: 330,
        telefone: '(31) 98321-4402',
        email: 'juliana@condutiva.com.br',
        habilidades: [
          { type: 'Supervisório', level: 3 },
          { type: 'Controlador', level: 2 },
          { type: 'Outro', level: 2 },
        ],
        certificacoes: [
          { id: 'cert-05a', type: 'NR-12', expiresAt: localDate(25) },
          { id: 'cert-05b', type: 'Integração de cliente', expiresAt: '2027-01-30' },
        ],
        ativo: true,
      },
      {
        ref: 'mem-08',
        nome: 'Diego Fontana',
        tipo: 'Interno',
        regiao: 'Sudeste',
        cidade_base: 'Sorocaba',
        estados: ['SP', 'PR'],
        custo_hora: 82,
        custo_km: 1.2,
        diaria_deslocamento: 320,
        telefone: '(15) 99102-3390',
        email: 'diego@condutiva.com.br',
        habilidades: [
          { type: 'Painel Elétrico', level: 3 },
          { type: 'Controlador', level: 2 },
        ],
        certificacoes: [
          { id: 'cert-08a2', type: 'NR-10', expiresAt: '2026-12-08' },
          { id: 'cert-08b2', type: 'NR-12', expiresAt: '2027-04-19' },
        ],
        ativo: true,
      },
      {
        ref: 'tec-06',
        nome: 'Bruno Rocha',
        tipo: 'Parceiro',
        especialidade: 'Painéis Elétricos',
        regiao: 'Centro-Oeste',
        cidade_base: 'Rondonópolis',
        estados: ['MT', 'GO'],
        custo_hora: 110,
        custo_km: 1.5,
        diaria_deslocamento: 420,
        telefone: '(66) 99611-8080',
        email: 'bruno@eletropar.com.br',
        perfil_login: 'parceiro',
        habilidades: [
          { type: 'Sensor de Umidade', level: 2 },
          { type: 'Controlador', level: 2 },
        ],
        certificacoes: [
          { id: 'cert-06a', type: 'NR-35', expiresAt: localDate(-12) },
          { id: 'cert-06b', type: 'NR-10', expiresAt: '2027-06-25' },
        ],
        ativo: true,
      },
      {
        ref: 'mem-06',
        nome: 'Cleber Antunes',
        tipo: 'Parceiro',
        regiao: 'Centro-Oeste',
        cidade_base: 'Cuiabá',
        estados: ['MT', 'RO'],
        custo_hora: 105,
        custo_km: 1.4,
        diaria_deslocamento: 400,
        telefone: '(65) 99245-1177',
        email: 'cleber@agrotecmt.com.br',
        habilidades: [
          { type: 'Controlador', level: 2 },
          { type: 'Painel Elétrico', level: 1 },
        ],
        certificacoes: [{ id: 'cert-06c', type: 'NR-35', expiresAt: '2027-08-01' }],
        ativo: true,
      },
      {
        ref: 'mem-07',
        nome: 'Rafaela Nunes',
        tipo: 'Parceiro',
        regiao: 'Centro-Oeste',
        cidade_base: 'Goiânia',
        estados: ['GO', 'MT', 'MS'],
        custo_hora: 100,
        custo_km: 1.4,
        diaria_deslocamento: 390,
        telefone: '(62) 99814-6061',
        email: 'rafaela@csiautomacao.com.br',
        habilidades: [
          { type: 'Sensor de Umidade', level: 2 },
          { type: 'Supervisório', level: 1 },
        ],
        certificacoes: [
          { id: 'cert-07a', type: 'NR-10', expiresAt: '2027-03-03' },
          { id: 'cert-07b', type: 'Integração de cliente', expiresAt: localDate(28) },
        ],
        ativo: true,
      },
      {
        ref: 'mem-09',
        nome: 'Wesley Prado',
        tipo: 'Parceiro',
        regiao: 'Centro-Oeste',
        cidade_base: 'Rio Verde',
        estados: ['GO'],
        custo_hora: 98,
        custo_km: 1.35,
        diaria_deslocamento: 380,
        telefone: '(64) 99145-2288',
        email: 'wesley@campocerto.com.br',
        habilidades: [{ type: 'Sensor de Umidade', level: 1 }],
        certificacoes: [{ id: 'cert-09a', type: 'NR-35', expiresAt: '2026-10-30' }],
        ativo: false,
      },
    ]
    const mapPessoa = {}
    if (countRecords(app, 'pessoas') === 0) {
      for (const p of pessoas) {
        const rec = new Record(col(app, 'pessoas'))
        rec.set('seed_ref', p.ref)
        rec.set('nome', p.nome)
        rec.set('tipo', p.tipo)
        if (p.especialidade) rec.set('especialidade', p.especialidade)
        if (p.regiao) rec.set('regiao', p.regiao)
        if (p.cidade_base) rec.set('cidade_base', p.cidade_base)
        rec.set('estados', JSON.stringify(p.estados))
        rec.set('custo_hora', p.custo_hora)
        rec.set('custo_km', p.custo_km)
        rec.set('diaria_deslocamento', p.diaria_deslocamento)
        rec.set('telefone', p.telefone)
        rec.set('email', p.email)
        if (p.perfil_login) rec.set('perfil_login', p.perfil_login)
        rec.set('habilidades', JSON.stringify(p.habilidades))
        rec.set('certificacoes', JSON.stringify(p.certificacoes))
        rec.set('ativo', p.ativo)
        app.save(rec)
        mapPessoa[p.ref] = rec.id
      }
    } else {
      for (const p of pessoas) {
        const found = findByRef(app, 'pessoas', p.ref)
        if (found) mapPessoa[p.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 5. tipos_servico (catálogo)
    // ------------------------------------------------------------------
    const tiposServico = [
      {
        ref: 'svc-01',
        nome: 'Acompanhamento e orientação de montagem',
        descricao: 'Acompanhamento técnico da montagem de painéis e sensores na planta do cliente.',
        duracao_padrao_horas: 8,
        habilidade_exigida: 'Painel Elétrico',
        pecas_tipicas: ['Cabo blindado', 'Conectores', 'Canais e eletrocalhas', 'Abraçadeiras'],
        passos: [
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
        entregaveis: ['Relatório de serviço', 'Evidência de aceite do cliente'],
        tipos_atividade_relatorio: ['verificação de funcionamento', 'acompanhamento'],
        perfis_designados: ['lider'],
        arquivado: false,
      },
      {
        ref: 'svc-02',
        nome: 'Calibração',
        descricao:
          'Calibração de sensores de umidade em campo, com laudo individual por sensor calibrado.',
        duracao_padrao_horas: 4,
        habilidade_exigida: 'Sensor de Umidade',
        pecas_tipicas: [
          'Padrão de referência (balão calibrador)',
          'Sensores reserva',
          'Lacre de calibração',
        ],
        passos: [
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
        entregaveis: [
          'Relatório de serviço',
          'Evidência de aceite do cliente',
          'Laudo de calibração',
        ],
        tipos_atividade_relatorio: ['calibração'],
        perfis_designados: ['tecnico', 'parceiro'],
        arquivado: false,
      },
      {
        ref: 'svc-03',
        nome: 'Treinamento de operadores',
        descricao: 'Treinamento prático dos operadores da planta no uso do sistema Condutiva.',
        duracao_padrao_horas: 6,
        habilidade_exigida: 'Supervisório',
        pecas_tipicas: ['Kit de demonstração', 'Material didático impresso'],
        passos: [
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
        entregaveis: ['Relatório de serviço', 'Evidência de aceite do cliente'],
        tipos_atividade_relatorio: ['treinamento'],
        perfis_designados: ['tecnico', 'parceiro', 'lider'],
        arquivado: false,
      },
      {
        ref: 'svc-04',
        nome: 'Manutenção preventiva',
        descricao:
          'Roteiro periódico de inspeção e manutenção preventiva dos equipamentos instalados.',
        duracao_padrao_horas: 3,
        habilidade_exigida: 'Controlador',
        pecas_tipicas: ['Filtro de ar', 'Bateria de backup', 'Contatos e relés', 'Fusíveis'],
        passos: [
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
        entregaveis: ['Relatório de serviço', 'Evidência de aceite do cliente'],
        tipos_atividade_relatorio: ['manutenção', 'verificação de funcionamento'],
        perfis_designados: ['tecnico', 'parceiro'],
        arquivado: false,
      },
      {
        ref: 'svc-05',
        nome: 'Manutenção corretiva',
        descricao:
          'Diagnóstico e correção de falhas em sensores, controladores e painéis em campo.',
        duracao_padrao_horas: 4,
        habilidade_exigida: 'Painel Elétrico',
        pecas_tipicas: [
          'Fonte de alimentação',
          'Módulo de comunicação',
          'Contactor',
          'Cabo e conectores',
        ],
        passos: [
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
        entregaveis: ['Relatório de serviço', 'Evidência de aceite do cliente'],
        tipos_atividade_relatorio: ['manutenção', 'verificação de funcionamento'],
        perfis_designados: ['tecnico', 'parceiro'],
        arquivado: false,
      },
      {
        ref: 'svc-06',
        nome: 'Limpeza',
        descricao: 'Limpeza técnica de painéis, gabinetes e sensores, com cuidado com eletrônica.',
        duracao_padrao_horas: 2,
        habilidade_exigida: 'Outro',
        pecas_tipicas: ['Ar comprimido (cilindro)', 'Álcool isopropílico', 'Panos antiestáticos'],
        passos: [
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
        entregaveis: ['Relatório de serviço', 'Evidência de aceite do cliente'],
        tipos_atividade_relatorio: ['limpeza'],
        perfis_designados: ['parceiro'],
        arquivado: false,
      },
    ]
    const mapTipoServico = {}
    if (countRecords(app, 'tipos_servico') === 0) {
      for (const s of tiposServico) {
        const rec = new Record(col(app, 'tipos_servico'))
        rec.set('seed_ref', s.ref)
        rec.set('nome', s.nome)
        rec.set('descricao', s.descricao)
        rec.set('duracao_padrao_horas', s.duracao_padrao_horas)
        rec.set('habilidade_exigida', s.habilidade_exigida)
        rec.set('pecas_tipicas', JSON.stringify(s.pecas_tipicas))
        rec.set('passos', JSON.stringify(s.passos))
        rec.set('entregaveis', JSON.stringify(s.entregaveis))
        rec.set('tipos_atividade_relatorio', JSON.stringify(s.tipos_atividade_relatorio))
        if (s.perfis_designados) rec.set('perfis_designados', JSON.stringify(s.perfis_designados))
        rec.set('arquivado', s.arquivado)
        app.save(rec)
        mapTipoServico[s.ref] = rec.id
      }
    } else {
      for (const s of tiposServico) {
        const found = findByRef(app, 'tipos_servico', s.ref)
        if (found) mapTipoServico[s.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 6. contratos
    // ------------------------------------------------------------------
    const contratos = [
      {
        ref: 'ctr-01',
        cliente: 'cli-02',
        plantas: ['plt-003', 'plt-004'],
        inicia_em: localDate(-150),
        termina_em: localDate(215),
        valor_mensal: 4800,
        visitas_preventivas_ano: 4,
        sla: [
          { priority: 'Crítica', firstResponseHours: 2, resolutionHours: 8 },
          { priority: 'Alta', firstResponseHours: 4, resolutionHours: 16 },
          { priority: 'Média', firstResponseHours: 8, resolutionHours: 40 },
          { priority: 'Baixa', firstResponseHours: 24, resolutionHours: 80 },
        ],
      },
      {
        ref: 'ctr-02',
        cliente: 'cli-07',
        plantas: ['plt-012'],
        inicia_em: localDate(-90),
        termina_em: localDate(275),
        valor_mensal: 6200,
        visitas_preventivas_ano: 6,
        sla: [
          { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 12 },
          { priority: 'Alta', firstResponseHours: 8, resolutionHours: 24 },
          { priority: 'Média', firstResponseHours: 16, resolutionHours: 48 },
          { priority: 'Baixa', firstResponseHours: 32, resolutionHours: 96 },
        ],
      },
      {
        ref: 'ctr-03',
        cliente: 'cli-01',
        plantas: ['plt-001', 'plt-002'],
        inicia_em: localDate(-40),
        termina_em: localDate(325),
        valor_mensal: 3900,
        visitas_preventivas_ano: 2,
        sla: [
          { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 24 },
          { priority: 'Alta', firstResponseHours: 8, resolutionHours: 48 },
          { priority: 'Média', firstResponseHours: 24, resolutionHours: 72 },
          { priority: 'Baixa', firstResponseHours: 48, resolutionHours: 120 },
        ],
      },
      {
        ref: 'ctr-04',
        cliente: 'cli-06',
        plantas: ['plt-009'],
        inicia_em: localDate(-60),
        termina_em: localDate(300),
        valor_mensal: 2700,
        visitas_preventivas_ano: 4,
        sla: [
          { priority: 'Crítica', firstResponseHours: 4, resolutionHours: 12 },
          { priority: 'Alta', firstResponseHours: 8, resolutionHours: 24 },
          { priority: 'Média', firstResponseHours: 16, resolutionHours: 48 },
          { priority: 'Baixa', firstResponseHours: 32, resolutionHours: 96 },
        ],
      },
    ]
    const mapContrato = {}
    if (countRecords(app, 'contratos') === 0) {
      for (const c of contratos) {
        const rec = new Record(col(app, 'contratos'))
        rec.set('seed_ref', c.ref)
        rec.set('inicia_em', toPbDate(c.inicia_em))
        rec.set('termina_em', toPbDate(c.termina_em))
        rec.set('valor_mensal', c.valor_mensal)
        rec.set('visitas_preventivas_ano', c.visitas_preventivas_ano)
        rec.set('sla', JSON.stringify(c.sla))
        if (mapCliente[c.cliente]) rec.set('cliente', mapCliente[c.cliente])
        const plantasIds = c.plantas
          .map(function (ref) {
            return mapPlanta[ref]
          })
          .filter(Boolean)
        if (plantasIds.length) rec.set('plantas', JSON.stringify(plantasIds))
        app.save(rec)
        mapContrato[c.ref] = rec.id
      }
    } else {
      for (const c of contratos) {
        const found = findByRef(app, 'contratos', c.ref)
        if (found) mapContrato[c.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 7. ordens_servico (com campos de inteligência e relações)
    // ------------------------------------------------------------------
    const ordens = [
      {
        ref: 'OS-2024-041',
        numero: 'OS-2024-041',
        titulo: 'Instalação de Sensores — AgroVale',
        cliente: 'cli-01',
        tipo: 'Instalação de Sensores',
        modalidade: 'Instalação Técnica',
        status: 'Aberta',
        prioridade: 'Alta',
        origem: 'Proposta aceita',
        tecnico: 'tec-01',
        aberta_em: localDate(-2),
        agendada_para: localDate(1),
        prazo: localDate(2),
        valor: 9800,
        local: 'Unidade de secagem — Rio Verde/GO',
        descricao: 'Instalação de oito sensores de umidade no secador principal.',
        notas_internas: 'Confirmar protocolo Modbus antes da visita.',
        validacao_pendente: false,
        ativo: 'ast-001',
        historico: [
          { id: '041-H1', date: localDateTime(-2, 9), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '041-H2',
            date: localDateTime(-1, 15),
            event: 'foi priorizada como Alta',
            author: 'Marina C.',
          },
        ],
      },
      {
        ref: 'OS-2024-042',
        numero: 'OS-2024-042',
        titulo: 'Comissionamento de Automação — NutriFoods',
        cliente: 'cli-02',
        tipo: 'Comissionamento de Automação',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-01',
        status: 'Agendada',
        prioridade: 'Média',
        origem: 'Preventiva',
        tecnico: 'tec-02',
        aberta_em: localDate(-4),
        agendada_para: localDate(0),
        prazo: localDate(3),
        valor: 14600,
        local: 'Planta 2 — Campinas/SP',
        descricao: 'Comissionamento da nova linha de envase.',
        notas_internas: 'Janela de parada confirmada das 8h às 14h.',
        ativo: 'ast-005',
        validacao_pendente: false,
        historico: [
          { id: '042-H1', date: localDateTime(-4, 10), event: 'foi aberta', author: 'Paula N.' },
          { id: '042-H2', date: localDateTime(-2, 14), event: 'foi agendada', author: 'Marina C.' },
        ],
      },
      {
        ref: 'OS-2024-043',
        numero: 'OS-2024-043',
        titulo: 'Manutenção de Painel Elétrico — Pedra Forte',
        cliente: 'cli-03',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Atendimento Técnico',
        status: 'Em execução',
        prioridade: 'Crítica',
        origem: 'Telefone',
        tecnico: 'tec-03',
        aberta_em: localDate(-5),
        agendada_para: localDate(0),
        prazo: localDate(0),
        valor: 7200,
        local: 'Galpão B — Sorocaba/SP',
        descricao: 'Diagnóstico de falha intermitente no CCM.',
        notas_internas: 'Cliente opera com painel redundante até a liberação.',
        ativo: 'ast-006',
        validacao_pendente: false,
        historico: [
          { id: '043-H1', date: localDateTime(-5, 8), event: 'foi aberta', author: 'Renato A.' },
          {
            id: '043-H2',
            date: localDateTime(0, 8),
            event: 'avançou para Em execução',
            author: 'Diego M.',
          },
        ],
      },
      {
        ref: 'OS-2024-044',
        numero: 'OS-2024-044',
        titulo: 'Calibração — Águas do Cerrado',
        cliente: 'cli-04',
        tipo: 'Calibração',
        modalidade: 'Garantia',
        status: 'Aguardando entregáveis',
        prioridade: 'Alta',
        origem: 'E-mail',
        tecnico: 'tec-04',
        aberta_em: localDate(-8),
        agendada_para: localDate(-3),
        prazo: localDate(-1),
        valor: 5300,
        local: 'ETA Norte — Uberlândia/MG',
        descricao: 'Calibração de transmissores e troca de sonda.',
        notas_internas: 'Sonda SU-400 reservada no estoque central.',
        ativo: 'ast-007',
        validacao_pendente: false,
        historico: [
          { id: '044-H1', date: localDateTime(-8, 11), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '044-H2',
            date: localDateTime(-2, 16),
            event: 'avançou para Aguardando entregáveis',
            author: 'Fernanda R.',
          },
        ],
      },
      {
        ref: 'OS-2024-045',
        numero: 'OS-2024-045',
        titulo: 'Laudo Técnico — Cooperativa Horizonte',
        cliente: 'cli-05',
        tipo: 'Laudo Técnico',
        modalidade: 'Serviços Extras',
        status: 'Concluída',
        prioridade: 'Média',
        origem: 'Proposta aceita',
        tecnico: 'tec-01',
        aberta_em: localDate(-7),
        agendada_para: localDate(-4),
        prazo: localDate(-2),
        concluida_em: localDate(-3),
        valor: 4800,
        local: 'Armazém 3 — Cascavel/PR',
        descricao: 'Laudo de conformidade do sistema de medição.',
        notas_internas: 'Laudo enviado ao contato técnico.',
        ativo: 'ast-016',
        validacao_pendente: false,
        historico: [
          { id: '045-H1', date: localDateTime(-7, 9), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '045-H2',
            date: localDateTime(-4, 8),
            event: 'avançou para Em execução',
            author: 'Carlos M.',
          },
          {
            id: '045-H3',
            date: localDateTime(-3, 17),
            event: 'foi concluída',
            author: 'Carlos M.',
          },
        ],
      },
      {
        ref: 'OS-2024-046',
        numero: 'OS-2024-046',
        titulo: 'Manutenção de Painel Elétrico — Cimento Vale do Sul',
        cliente: 'cli-07',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-02',
        status: 'Concluída',
        prioridade: 'Alta',
        tecnico: 'tec-03',
        aberta_em: localDate(-16),
        agendada_para: localDate(-12),
        prazo: localDate(-11),
        concluida_em: localDate(-10),
        valor: 11200,
        local: 'Moinho de clínquer — Joinville/SC',
        descricao: 'Retrofit de proteções do painel do moinho de clínquer.',
        notas_internas: 'Conclusão com um dia de atraso por liberação da planta.',
        ativo: 'ast-008',
        validacao_pendente: false,
        historico: [
          { id: '046-H1', date: localDateTime(-16, 13), event: 'foi aberta', author: 'Renato A.' },
          {
            id: '046-H2',
            date: localDateTime(-10, 18),
            event: 'foi concluída',
            author: 'Diego M.',
          },
        ],
      },
      {
        ref: 'OS-2024-047',
        numero: 'OS-2024-047',
        titulo: 'Calibração — NutriFoods Laboratório',
        cliente: 'cli-02',
        tipo: 'Calibração',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-01',
        status: 'Concluída',
        prioridade: 'Baixa',
        tecnico: 'tec-02',
        aberta_em: localDate(-29),
        agendada_para: localDate(-26),
        prazo: localDate(-23),
        concluida_em: localDate(-25),
        valor: 3900,
        local: 'Laboratório — Campinas/SP',
        descricao: 'Calibração anual de quatro sensores.',
        notas_internas: 'Certificados anexados ao dossiê do cliente.',
        ativo: 'ast-017',
        validacao_pendente: false,
        historico: [
          { id: '047-H1', date: localDateTime(-29, 10), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '047-H2',
            date: localDateTime(-25, 15),
            event: 'foi concluída',
            author: 'Aline F.',
          },
        ],
      },
      {
        ref: 'OS-2024-048',
        numero: 'OS-2024-048',
        titulo: 'Laudo Técnico — Cliente Prospect',
        cliente: 'cli-09',
        tipo: 'Laudo Técnico',
        modalidade: 'Visita Comercial',
        status: 'Cancelada',
        prioridade: 'Baixa',
        origem: 'WhatsApp',
        tecnico: 'tec-05',
        aberta_em: localDate(-14),
        agendada_para: localDate(-11),
        prazo: localDate(-8),
        valor: 2800,
        local: 'Unidade fabril — Americana/SP',
        descricao: 'Vistoria preliminar de automação.',
        notas_internas: 'Cancelada a pedido do cliente.',
        validacao_pendente: false,
        historico: [
          { id: '048-H1', date: localDateTime(-14, 14), event: 'foi aberta', author: 'Paula N.' },
          { id: '048-H2', date: localDateTime(-12, 9), event: 'foi cancelada', author: 'Paula N.' },
        ],
      },
      {
        ref: 'OS-2024-049',
        numero: 'OS-2024-049',
        titulo: 'Comissionamento de Automação — Doce Serra',
        cliente: 'cli-06',
        tipo: 'Comissionamento de Automação',
        modalidade: 'Atendimento Técnico',
        status: 'Aberta',
        prioridade: 'Crítica',
        origem: 'Telefone',
        tecnico: 'tec-02',
        aberta_em: localDate(-4),
        prazo: localDate(-2),
        valor: 18900,
        local: 'Linha de mistura — Jundiaí/SP',
        descricao: 'Partida assistida do sistema de dosagem.',
        notas_internas: 'Aguardando confirmação de acesso da engenharia.',
        ativo: 'ast-012',
        validacao_pendente: false,
        historico: [
          { id: '049-H1', date: localDateTime(-4, 8), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '049-H2',
            date: localDateTime(-3, 17),
            event: 'foi priorizada como Crítica',
            author: 'Marina C.',
          },
        ],
      },
      {
        ref: 'OS-2024-050',
        numero: 'OS-2024-050',
        titulo: 'Manutenção de Painel Elétrico — Cimento Vale do Sul (Parceiro)',
        cliente: 'cli-07',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-02',
        status: 'Agendada',
        prioridade: 'Média',
        origem: 'Preventiva',
        tecnico: 'tec-06',
        aberta_em: localDate(-3),
        agendada_para: localDate(1),
        prazo: localDate(4),
        valor: 7600,
        local: 'Forno de clínquer 2 — Joinville/SC',
        descricao: 'Revisão preventiva de painel elétrico.',
        notas_internas: 'Parceiro autorizado para intervenção supervisionada.',
        ativo: 'ast-009',
        validacao_pendente: false,
        historico: [
          { id: '050-H1', date: localDateTime(-3, 11), event: 'foi aberta', author: 'Marina C.' },
          {
            id: '050-H2',
            date: localDateTime(-1, 10),
            event: 'foi atribuída a Bruno Rocha',
            author: 'Marina C.',
          },
        ],
      },
      {
        ref: 'OS-2024-051',
        numero: 'OS-2024-051',
        titulo: 'Instalação de Sensores — AgroVale (Parceira)',
        cliente: 'cli-01',
        tipo: 'Instalação de Sensores',
        modalidade: 'Instalação Técnica',
        status: 'Aberta',
        prioridade: 'Média',
        origem: 'WhatsApp',
        tecnico: 'tec-07',
        aberta_em: localDate(-6),
        agendada_para: localDate(0),
        prazo: localDate(1),
        valor: 8400,
        local: 'Silo 7 — Rio Verde/GO',
        descricao: 'Substituição e parametrização de sensores.',
        notas_internas: 'Validar leituras com o laboratório do cliente.',
        ativo: 'ast-002',
        validacao_pendente: false,
        historico: [
          { id: '051-H1', date: localDateTime(-6, 9), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '051-H2',
            date: localDateTime(0, 7),
            event: 'avançou para Em execução',
            author: 'Camila D.',
          },
        ],
      },
      {
        ref: 'OS-2024-052',
        numero: 'OS-2024-052',
        titulo: 'Manutenção de Painel Elétrico — Cooperativa Horizonte',
        cliente: 'cli-05',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Atendimento Técnico',
        status: 'Concluída',
        prioridade: 'Média',
        origem: 'Telefone',
        tecnico: 'tec-06',
        aberta_em: localDate(-5),
        agendada_para: localDate(-2),
        prazo: localDate(0),
        concluida_em: localDate(-1),
        valor: 6700,
        local: 'Moega 2 — Cascavel/PR',
        descricao: 'Correção de aquecimento em barramento.',
        notas_internas: 'Execução do parceiro requer aceite técnico.',
        validacao_pendente: true,
        historico: [
          { id: '052-H1', date: localDateTime(-5, 10), event: 'foi aberta', author: 'Marina C.' },
          {
            id: '052-H2',
            date: localDateTime(-1, 16),
            event: 'registrou execução; aguardando validação',
            author: 'Bruno R.',
          },
        ],
      },
      {
        ref: 'OS-2024-053',
        numero: 'OS-2024-053',
        titulo: 'Comissionamento de Automação — Águas do Cerrado',
        cliente: 'cli-04',
        tipo: 'Comissionamento de Automação',
        modalidade: 'Homologação & Desenvolvimento',
        status: 'Concluída',
        prioridade: 'Alta',
        origem: 'E-mail',
        tecnico: 'tec-05',
        aberta_em: localDate(-54),
        agendada_para: localDate(-48),
        prazo: localDate(-44),
        concluida_em: localDate(-45),
        valor: 22400,
        local: 'EEE Central — Uberlândia/MG',
        descricao: 'Comissionamento de telemetria e supervisório.',
        notas_internas: 'Operação assistida concluída.',
        ativo: 'ast-011',
        validacao_pendente: false,
        historico: [
          { id: '053-H1', date: localDateTime(-54, 8), event: 'foi aberta', author: 'Renato A.' },
          {
            id: '053-H2',
            date: localDateTime(-45, 18),
            event: 'foi concluída',
            author: 'Lucas M.',
          },
        ],
      },
      {
        ref: 'OS-2024-054',
        numero: 'OS-2024-054',
        titulo: 'Instalação de Sensores — Pedra Forte',
        cliente: 'cli-03',
        tipo: 'Instalação de Sensores',
        modalidade: 'Instalação Técnica',
        status: 'Concluída',
        prioridade: 'Média',
        origem: 'Proposta aceita',
        tecnico: 'tec-01',
        aberta_em: localDate(-78),
        agendada_para: localDate(-73),
        prazo: localDate(-68),
        concluida_em: localDate(-70),
        valor: 13600,
        local: 'Forno 2 — Sorocaba/SP',
        descricao: 'Instrumentação de umidade na matéria-prima.',
        notas_internas: 'Treinamento da operação realizado.',
        ativo: 'ast-018',
        validacao_pendente: false,
        historico: [
          { id: '054-H1', date: localDateTime(-78, 9), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '054-H2',
            date: localDateTime(-70, 16),
            event: 'foi concluída',
            author: 'Carlos M.',
          },
        ],
      },
      {
        ref: 'OS-2024-055',
        numero: 'OS-2024-055',
        titulo: 'Calibração — Pré-Moldados Cerrado',
        cliente: 'cli-08',
        tipo: 'Calibração',
        modalidade: 'Serviços Extras',
        status: 'Aguardando peça',
        prioridade: 'Média',
        origem: 'WhatsApp',
        tecnico: 'tec-02',
        aberta_em: localDate(-6),
        agendada_para: localDate(2),
        prazo: localDate(5),
        valor: 4100,
        local: 'Usina de concreto — Londrina/PR',
        descricao: 'Troca de módulo e calibração de leitura.',
        notas_internas: 'Módulo de reposição chega em dois dias.',
        ativo: 'ast-013',
        validacao_pendente: false,
        historico: [
          { id: '055-H1', date: localDateTime(-6, 13), event: 'foi aberta', author: 'Paula N.' },
          {
            id: '055-H2',
            date: localDateTime(-1, 11),
            event: 'avançou para Aguardando peça',
            author: 'Aline F.',
          },
        ],
      },
      {
        ref: 'OS-2024-056',
        numero: 'OS-2024-056',
        titulo: 'Laudo Técnico — Doce Serra (Remoto)',
        cliente: 'cli-06',
        tipo: 'Laudo Técnico',
        modalidade: 'Atendimento Remoto',
        status: 'Aberta',
        prioridade: 'Baixa',
        origem: 'Portal',
        tecnico: 'tec-05',
        aberta_em: localDate(-1),
        prazo: localDate(6),
        valor: 3500,
        local: 'Utilidades — Jundiaí/SP',
        descricao: 'Levantamento técnico para adequação de automação.',
        notas_internas: 'Visita depende de liberação comercial.',
        validacao_pendente: false,
        historico: [
          { id: '056-H1', date: localDateTime(-1, 14), event: 'foi aberta', author: 'Paula N.' },
        ],
      },
      {
        ref: 'OS-2024-057',
        numero: 'OS-2024-057',
        titulo: 'Instalação de Sensores — Pré-Moldados Cerrado',
        cliente: 'cli-08',
        tipo: 'Instalação de Sensores',
        modalidade: 'Instalação Técnica',
        status: 'Concluída',
        prioridade: 'Alta',
        origem: 'E-mail',
        tecnico: 'tec-04',
        aberta_em: localDate(-11),
        agendada_para: localDate(-8),
        prazo: localDate(-5),
        concluida_em: localDate(-6),
        valor: 9100,
        local: 'Obra do Reservatório Sul — Londrina/PR',
        descricao: 'Instalação de sensores na usina de concreto.',
        notas_internas: 'Telemetria validada com o centro de controle.',
        ativo: 'ast-013',
        validacao_pendente: false,
        historico: [
          { id: '057-H1', date: localDateTime(-11, 9), event: 'foi aberta', author: 'Marina C.' },
          {
            id: '057-H2',
            date: localDateTime(-6, 17),
            event: 'foi concluída',
            author: 'Fernanda R.',
          },
        ],
      },
      {
        ref: 'OS-2024-059',
        numero: 'OS-2024-059',
        titulo: 'Manutenção de Painel Elétrico — AgroVale (Triagem remota)',
        cliente: 'cli-01',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-04',
        status: 'Em triagem',
        prioridade: 'Alta',
        origem: 'Telefone',
        tecnico: 'tec-01',
        aberta_em: localDate(-1),
        prazo: localDate(4),
        valor: 3200,
        local: 'Unidade de secagem — Rio Verde/GO',
        descricao:
          'Sensor de umidade com leitura travada em 0% na entrada do secador; operador relata valor fixo.',
        notas_internas: 'Cliente disponível por telefone e vídeo para triagem remota.',
        ativo: 'ast-002',
        validacao_pendente: false,
        historico: [
          { id: '059-H1', date: localDateTime(-1, 8), event: 'foi aberta', author: 'Renato A.' },
          {
            id: '059-H2',
            date: localDateTime(-1, 10),
            event: 'entrou em triagem remota',
            author: 'Marina C.',
          },
        ],
      },
      {
        ref: 'OS-2024-060',
        numero: 'OS-2024-060',
        titulo: 'Manutenção de Painel Elétrico — Doce Serra (Triagem remota)',
        cliente: 'cli-06',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Contrato de Serviço',
        contrato: 'ctr-04',
        status: 'Em triagem',
        prioridade: 'Média',
        origem: 'WhatsApp',
        aberta_em: localDate(0),
        prazo: localDate(8),
        valor: 2700,
        local: 'Linha de ração 2 — Jundiaí/SP',
        descricao:
          'Controlador da aeração reiniciando sozinho durante a operação das linhas de ração.',
        notas_internas: 'Triagem remota antes de definir visita.',
        ativo: 'ast-012',
        validacao_pendente: false,
        historico: [
          {
            id: '060-H1',
            date: localDateTime(0, 9),
            event: 'foi aberta e entrou em triagem remota',
            author: 'Marina C.',
          },
        ],
      },
      {
        ref: 'OS-2024-058',
        numero: 'OS-2024-058',
        titulo: 'Instalação de Sensores — AgroVale (Expansão, PROPOSTA 110)',
        cliente: 'cli-01',
        tipo: 'Instalação de Sensores',
        modalidade: 'Serviços Extras',
        status: 'Aberta',
        prioridade: 'Média',
        origem: 'Proposta aceita',
        tecnico: 'tec-01',
        aberta_em: localDate(-2),
        agendada_para: localDate(1),
        prazo: localDate(13),
        valor: 24500,
        local: 'Silos 3 e 4 — Rio Verde/GO',
        descricao: 'Instalação de sensores da expansão do secador — proposta PROP-110.',
        notas_internas: 'Cliente aprovou a proposta; agendar janela com a produção.',
        numero_erp: 'M8-2077',
        vendedor: 'Paula Nunes',
        escopo_contratado:
          'Instalação de 12 sensores de umidade nos silos 3 e 4, incluindo cabeamento, fixação e parametrização inicial.',
        horas_previstas: 16,
        horas_deslocamento_previstas: 6,
        validacao_pendente: false,
        historico: [
          {
            id: '058-H1',
            date: localDateTime(-2, 9),
            event: 'foi aberta a partir da proposta aceita PROP-110',
            author: 'Paula Nunes',
          },
          {
            id: '058-H2',
            date: localDateTime(0, 9),
            event: 'solicitou item adicional',
            author: 'Carlos Mendes',
          },
        ],
      },
      {
        ref: 'OS-2024-061',
        numero: 'OS-2024-061',
        titulo: 'Calibração — Fazenda Boa Safra (MT)',
        cliente: 'cli-01',
        tipo: 'Calibração',
        modalidade: 'Serviços Extras',
        status: 'Aberta',
        prioridade: 'Alta',
        origem: 'Proposta aceita',
        aberta_em: localDate(-1),
        agendada_para: localDate(2),
        prazo: localDate(10),
        valor: 7300,
        local: 'Fazenda Boa Safra — Sorriso/MT',
        planta: 'plt-014',
        descricao:
          'Calibração de seis sensores de umidade nos silos da fazenda, com emissão de laudo por sensor.',
        notas_internas: 'Planta nova no MT — sugerir parceiro da região antes de internos.',
        ativo: 'ast-021',
        validacao_pendente: false,
        historico: [
          { id: '061-H1', date: localDateTime(-1, 11), event: 'foi aberta', author: 'Paula N.' },
        ],
      },
      {
        ref: 'OS-2024-062',
        numero: 'OS-2024-062',
        titulo: 'Manutenção de Painel Elétrico — NutriFoods Campinas',
        cliente: 'cli-02',
        tipo: 'Manutenção de Painel Elétrico',
        modalidade: 'Atendimento Técnico',
        status: 'Aberta',
        prioridade: 'Crítica',
        origem: 'Telefone',
        aberta_em: localDate(0),
        agendada_para: localDate(1),
        prazo: localDate(3),
        valor: 5600,
        local: 'Galpão C — Campinas/SP',
        planta: 'plt-003',
        descricao: 'Manutenção corretiva no CCM do galpão de expedição.',
        notas_internas: 'Parada de produção — priorizar interno próximo.',
        ativo: 'ast-005',
        validacao_pendente: false,
        historico: [
          { id: '062-H1', date: localDateTime(0, 10), event: 'foi aberta', author: 'Renato A.' },
        ],
      },
    ]
    const mapOrdem = {}
    if (countRecords(app, 'ordens_servico') === 0) {
      for (const o of ordens) {
        const rec = new Record(col(app, 'ordens_servico'))
        rec.set('seed_ref', o.ref)
        rec.set('numero', o.numero)
        rec.set('titulo', o.titulo)
        rec.set('tipo', o.tipo)
        rec.set('modalidade', o.modalidade)
        rec.set('status', o.status)
        rec.set('prioridade', o.prioridade)
        if (o.origem) rec.set('origem', o.origem)
        rec.set('aberta_em', toPbDate(o.aberta_em))
        if (o.agendada_para) rec.set('agendada_para', toPbDate(o.agendada_para))
        if (o.prazo) rec.set('prazo', toPbDate(o.prazo))
        if (o.concluida_em) rec.set('concluida_em', toPbDate(o.concluida_em))
        rec.set('valor', o.valor)
        rec.set('local', o.local)
        rec.set('descricao', o.descricao)
        if (o.notas_internas) rec.set('notas_internas', o.notas_internas)
        if (o.numero_erp) rec.set('numero_erp', o.numero_erp)
        if (o.vendedor) rec.set('vendedor', o.vendedor)
        if (o.escopo_contratado) rec.set('escopo_contratado', o.escopo_contratado)
        if (typeof o.horas_previstas === 'number') rec.set('horas_previstas', o.horas_previstas)
        if (typeof o.horas_deslocamento_previstas === 'number')
          rec.set('horas_deslocamento_previstas', o.horas_deslocamento_previstas)
        rec.set('validacao_pendente', !!o.validacao_pendente)
        rec.set('historico', JSON.stringify(o.historico))
        if (mapCliente[o.cliente]) rec.set('cliente', mapCliente[o.cliente])
        if (o.planta && mapPlanta[o.planta]) rec.set('planta', mapPlanta[o.planta])
        if (o.ativo && mapAtivo[o.ativo]) rec.set('ativo', mapAtivo[o.ativo])
        if (o.contrato && mapContrato[o.contrato]) rec.set('contrato', mapContrato[o.contrato])
        if (o.tecnico && mapPessoa[o.tecnico]) rec.set('tecnico', mapPessoa[o.tecnico])
        app.save(rec)
        mapOrdem[o.ref] = rec.id
      }
    } else {
      for (const o of ordens) {
        const found = findByRef(app, 'ordens_servico', o.ref)
        if (found) mapOrdem[o.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 8a. ordem_entregaveis (checklist por OS, quando o exemplo tem)
    // ------------------------------------------------------------------
    const entregaveisPorOrdem = {
      'OS-2024-044': [
        { chave: 'relatorio-servico', titulo: 'Relatório de serviço', concluido: false },
        { chave: 'aceite-cliente', titulo: 'Evidência de aceite do cliente', concluido: false },
        { chave: 'laudo-calibracao', titulo: 'Laudo de calibração', concluido: false },
      ],
      'OS-2024-045': [
        {
          chave: 'relatorio-servico',
          titulo: 'Relatório de serviço',
          concluido: true,
          conferido_por: 'Carlos M.',
          conferido_em: localDateTime(-3, 17),
        },
        {
          chave: 'aceite-cliente',
          titulo: 'Evidência de aceite do cliente',
          concluido: true,
          conferido_por: 'Carlos M.',
          conferido_em: localDateTime(-3, 17, 5),
        },
      ],
      'OS-2024-046': [
        {
          chave: 'relatorio-servico',
          titulo: 'Relatório de serviço',
          concluido: true,
          conferido_por: 'Diego M.',
          conferido_em: localDateTime(-10, 18),
        },
        {
          chave: 'aceite-cliente',
          titulo: 'Evidência de aceite do cliente',
          concluido: true,
          conferido_por: 'Diego M.',
          conferido_em: localDateTime(-10, 18, 5),
        },
      ],
    }
    if (countRecords(app, 'ordem_entregaveis') === 0) {
      for (const ordemRef of Object.keys(entregaveisPorOrdem)) {
        if (!mapOrdem[ordemRef]) continue
        for (const item of entregaveisPorOrdem[ordemRef]) {
          const rec = new Record(col(app, 'ordem_entregaveis'))
          rec.set('seed_ref', ordemRef + '::' + item.chave)
          rec.set('chave', item.chave)
          rec.set('titulo', item.titulo)
          rec.set('concluido', item.concluido)
          if (item.conferido_por) rec.set('conferido_por', item.conferido_por)
          if (item.conferido_em) rec.set('conferido_em', toPbDate(item.conferido_em))
          rec.set('ordem', mapOrdem[ordemRef])
          app.save(rec)
        }
      }
    }

    // ------------------------------------------------------------------
    // 8b. ordem_aceites (aceite do cliente das OS concluídas)
    // ------------------------------------------------------------------
    const aceites = [
      {
        ordem: 'OS-2024-045',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-045',
        assinado_por: 'Sérgio Mota',
        cargo_assinante: 'Coordenador de Manutenção',
        status: 'Aceito',
        capturado_em: localDateTime(-3, 16),
        latitude: -24.9555,
        longitude: -53.4552,
      },
      {
        ordem: 'OS-2024-046',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-046',
        assinado_por: 'Roberto Sá',
        cargo_assinante: 'Gerente de Planta',
        status: 'Aceito',
        capturado_em: localDateTime(-10, 17),
        latitude: -26.3045,
        longitude: -48.8487,
      },
      {
        ordem: 'OS-2024-047',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-047',
        assinado_por: 'Eduardo Lima',
        cargo_assinante: 'Supervisor de Manutenção',
        status: 'Aceito',
        capturado_em: localDateTime(-25, 14),
        latitude: -22.9211,
        longitude: -47.0539,
      },
      {
        ordem: 'OS-2024-052',
        tipo: 'pendente',
        documento: 'Relatório de serviço OS-2024-052',
        status: 'Pendente',
        motivo: 'Execução do parceiro aguardando validação técnica do Líder.',
      },
      {
        ordem: 'OS-2024-053',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-053',
        assinado_por: 'Felipe Teles',
        cargo_assinante: 'Engenheiro de Automação',
        status: 'Aceito',
        capturado_em: localDateTime(-45, 17),
        latitude: -18.9186,
        longitude: -48.2831,
      },
      {
        ordem: 'OS-2024-054',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-054',
        assinado_por: 'Marta Dias',
        cargo_assinante: 'Gerente de Manutenção',
        status: 'Aceito',
        capturado_em: localDateTime(-70, 15),
        latitude: -23.5475,
        longitude: -47.3972,
      },
      {
        ordem: 'OS-2024-057',
        tipo: 'assinatura',
        documento: 'Relatório de serviço OS-2024-057',
        assinado_por: 'Cíntia Ramos',
        cargo_assinante: 'Coordenadora de Obras',
        status: 'Aceito',
        capturado_em: localDateTime(-6, 16),
        latitude: -23.3045,
        longitude: -51.1696,
      },
    ]
    if (countRecords(app, 'ordem_aceites') === 0) {
      for (const a of aceites) {
        if (!mapOrdem[a.ordem]) continue
        const rec = new Record(col(app, 'ordem_aceites'))
        rec.set('seed_ref', 'aceite-' + a.ordem)
        rec.set('tipo', a.tipo)
        rec.set('documento', a.documento)
        if (a.assinado_por) rec.set('assinado_por', a.assinado_por)
        if (a.cargo_assinante) rec.set('cargo_assinante', a.cargo_assinante)
        rec.set('status', a.status)
        if (a.motivo) rec.set('motivo', a.motivo)
        if (a.capturado_em) rec.set('capturado_em', toPbDate(a.capturado_em))
        if (typeof a.latitude === 'number') rec.set('latitude', a.latitude)
        if (typeof a.longitude === 'number') rec.set('longitude', a.longitude)
        rec.set('ordem', mapOrdem[a.ordem])
        app.save(rec)
      }
    }

    // ------------------------------------------------------------------
    // 9. pecas
    // ------------------------------------------------------------------
    const pecas = [
      {
        ref: 'peca-001',
        codigo: 'SG-CAB-3M',
        descricao: 'Cabo sensorizado 3 m para sonda de umidade',
        equipamentos_compativeis: ['Sensor de Umidade'],
        custo: 148.9,
        ponto_reposicao: 6,
      },
      {
        ref: 'peca-002',
        codigo: 'CT-PLACA-V2',
        descricao: 'Placa de controle do secador (rev. 2)',
        equipamentos_compativeis: ['Controlador'],
        custo: 620,
        ponto_reposicao: 2,
      },
      {
        ref: 'peca-003',
        codigo: 'FILT-AR-100',
        descricao: 'Filtro de ar do painel elétrico',
        equipamentos_compativeis: ['Painel Elétrico'],
        custo: 39.5,
        ponto_reposicao: 10,
      },
      {
        ref: 'peca-004',
        codigo: 'FON-24V-2A',
        descricao: 'Fonte 24 Vcc 2 A para supervisório',
        equipamentos_compativeis: ['Supervisório', 'Controlador'],
        custo: 215,
        ponto_reposicao: 3,
      },
      {
        ref: 'peca-005',
        codigo: 'CONE-M12',
        descricao: 'Conector M12 de 4 vias (cabo do sensor)',
        equipamentos_compativeis: ['Sensor de Umidade', 'Controlador'],
        custo: 27.8,
        ponto_reposicao: 15,
      },
    ]
    const mapPeca = {}
    if (countRecords(app, 'pecas') === 0) {
      for (const p of pecas) {
        const rec = new Record(col(app, 'pecas'))
        rec.set('seed_ref', p.ref)
        rec.set('codigo', p.codigo)
        rec.set('descricao', p.descricao)
        rec.set('equipamentos_compativeis', JSON.stringify(p.equipamentos_compativeis))
        rec.set('custo', p.custo)
        rec.set('ponto_reposicao', p.ponto_reposicao)
        app.save(rec)
        mapPeca[p.ref] = rec.id
      }
    } else {
      for (const p of pecas) {
        const found = findByRef(app, 'pecas', p.ref)
        if (found) mapPeca[p.ref] = found.id
      }
    }

    // ------------------------------------------------------------------
    // 10. estoque_saldos (almoxarifado + veículo do técnico ativo de login)
    // ------------------------------------------------------------------
    const saldos = [
      { peca: 'peca-001', local: 'almox-paulinia', quantidade: 12 },
      { peca: 'peca-001', local: 'veic-tec-01', quantidade: 3 },
      { peca: 'peca-002', local: 'almox-paulinia', quantidade: 4 },
      { peca: 'peca-003', local: 'almox-paulinia', quantidade: 18 },
      { peca: 'peca-003', local: 'veic-tec-01', quantidade: 4 },
      { peca: 'peca-004', local: 'almox-paulinia', quantidade: 2 },
      { peca: 'peca-005', local: 'almox-paulinia', quantidade: 30 },
      { peca: 'peca-005', local: 'veic-tec-01', quantidade: 8 },
    ]
    if (countRecords(app, 'estoque_saldos') === 0) {
      for (const s of saldos) {
        if (!mapPeca[s.peca]) continue
        const rec = new Record(col(app, 'estoque_saldos'))
        rec.set('seed_ref', s.peca + '@' + s.local)
        rec.set('local', s.local)
        rec.set('quantidade', s.quantidade)
        rec.set('peca', mapPeca[s.peca])
        app.save(rec)
      }
    }

    // ------------------------------------------------------------------
    // 11. estoque_movimentacoes (entrada inicial de demonstração)
    // ------------------------------------------------------------------
    if (countRecords(app, 'estoque_movimentacoes') === 0) {
      for (const s of saldos) {
        if (!mapPeca[s.peca]) continue
        const rec = new Record(col(app, 'estoque_movimentacoes'))
        rec.set('seed_ref', 'mov-seed-' + s.peca + '@' + s.local)
        rec.set('tipo', 'entrada')
        rec.set('quantidade', s.quantidade)
        if (s.local === 'almox-paulinia') {
          rec.set('local_destino', 'almox-paulinia')
        } else {
          rec.set('local_origem', 'almox-paulinia')
          rec.set('local_destino', s.local)
        }
        rec.set('autor', 'Renato Alves')
        rec.set('data', toPbDate(new Date().toISOString()))
        rec.set('observacao', 'Saldo inicial de demonstração')
        if (mapPeca[s.peca]) rec.set('peca', mapPeca[s.peca])
        app.save(rec)
      }
    }

    // ------------------------------------------------------------------
    // 12. ofertas_parceiro (duas ofertas: pendente e aceita)
    // ------------------------------------------------------------------
    const ofertas = [
      {
        ordem: 'OS-2024-050',
        parceiro: 'tec-06',
        parceiro_nome: 'Bruno Rocha',
        valor: 7600,
        oferecida_por: 'Marina Costa',
        oferecida_em: localDateTime(-1, 10),
        expira_em: localDateTime(-1, 12),
        status: 'Aceita',
        decidida_em: localDateTime(-1, 11),
      },
      {
        ordem: 'OS-2024-051',
        parceiro: 'tec-07',
        parceiro_nome: 'Camila Duarte',
        valor: 8400,
        oferecida_por: 'Marina Costa',
        oferecida_em: localDateTime(-6, 9),
        expira_em: localDateTime(-6, 11),
        status: 'Aceita',
        decidida_em: localDateTime(-6, 10),
      },
      {
        ordem: 'OS-2024-052',
        parceiro: 'tec-06',
        parceiro_nome: 'Bruno Rocha',
        valor: 6700,
        oferecida_por: 'Marina Costa',
        oferecida_em: localDateTime(-5, 10),
        expira_em: localDateTime(-5, 12),
        status: 'Aceita',
        decidida_em: localDateTime(-5, 11),
      },
    ]
    if (countRecords(app, 'ofertas_parceiro') === 0) {
      for (const f of ofertas) {
        if (!mapOrdem[f.ordem] || !mapPessoa[f.parceiro]) continue
        const rec = new Record(col(app, 'ofertas_parceiro'))
        rec.set('seed_ref', 'oferta-' + f.ordem + '-' + f.parceiro)
        rec.set('parceiro_nome', f.parceiro_nome)
        rec.set('valor', f.valor)
        rec.set('oferecida_por', f.oferecida_por)
        rec.set('oferecida_em', toPbDate(f.oferecida_em))
        rec.set('expira_em', toPbDate(f.expira_em))
        rec.set('status', f.status)
        if (f.motivo_recusa) rec.set('motivo_recusa', f.motivo_recusa)
        if (f.decidida_em) rec.set('decidida_em', toPbDate(f.decidida_em))
        rec.set('ordem', mapOrdem[f.ordem])
        rec.set('parceiro', mapPessoa[f.parceiro])
        app.save(rec)
      }
    }
  },
  (app) => {
    // Rollback: remove apenas os registros que esta migração importou
    // (marcados com seed_ref); coleções e demais dados ficam intactos.
    const names = [
      'ofertas_parceiro',
      'estoque_movimentacoes',
      'estoque_saldos',
      'pecas',
      'ordem_aceites',
      'ordem_entregaveis',
      'ordens_servico',
      'contratos',
      'tipos_servico',
      'pessoas',
      'ativos',
      'plantas',
      'clientes',
    ]
    names.forEach(function (name) {
      try {
        const records = app.findRecordsByFilter(name, "seed_ref != ''", '-created', 0, 0)
        for (const rec of records) app.delete(rec)
      } catch (e) {
        // coleção sem seed_ref ou já sem registros — nada a reverter
      }
    })
  },
)
