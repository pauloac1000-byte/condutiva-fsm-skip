/// <reference path="../pb_data/types.d.ts" />

/**
 * Hook TEMPORÁRIO de backup: exporta um CSV por coleção de negócio, com uma
 * primeira linha de contagem (#=<n>) para conferir contra o banco.
 *
 * Rotas (namespace de hooks, /backend/v1/):
 * - GET /backend/v1/condutiva/backup-stats — APENAS contagens (sem dados),
 *   para conferência do inventário antes/depois da limpeza.
 * - GET /backend/v1/condutiva/backup-csv — CSV completo por coleção.
 *   Por padrão exige sessão de Gestor (header Authorization OU ?token=);
 *   com a variável de ambiente BACKUP_DUMP_ENABLED=1 exporta SEM sessão
 *   (janela controlada, usada só na limpeza dos dados de demonstração).
 *   O hook e a variável são apagados ao fim da limpeza.
 *
 * Nota técnica do JSVM: cada callback é autossuficiente — declarações de topo
 * não são visíveis dentro deles (helpers duplicados inline).
 */

routerAdd('GET', '/backend/v1/condutiva/backup-stats', (e) => {
  const COLECOES = [
    'users',
    'user_profiles',
    'pessoas',
    'clientes',
    'plantas',
    'ativos',
    'contratos',
    'pecas',
    'estoque_saldos',
    'estoque_movimentacoes',
    'tipos_servico',
    'ordens_servico',
    'ordem_entregaveis',
    'ordem_aceites',
    'ofertas_parceiro',
    'configuracoes_gerais',
    'sync_log',
    'offline_media',
  ]
  const corpo = {}
  for (const nome of COLECOES) {
    try {
      const registros = $app.findRecordsByFilter(nome, '', '-created', 0, 0) || []
      corpo[nome] = registros.length
    } catch (erro) {
      corpo[nome] = -1
    }
  }
  return e.json(200, corpo)
})

routerAdd('GET', '/backend/v1/condutiva/backup-csv', (e) => {
  // Janela temporária controlada por variável de ambiente (BACKUP_DUMP_ENABLED):
  // enquanto ligada, a rota exporta sem sessão — só para a limpeza desta
  // rodada. A variável é apagada e o hook inteiro sai do repositório ao fim.
  let dumpLiberado = false
  try {
    dumpLiberado = String($os.getenv('BACKUP_DUMP_ENABLED') || '') === '1'
  } catch (_) {
    dumpLiberado = false
  }
  if (!dumpLiberado) {
    // Sessão do Gestor: header Authorization OU ?token= (fetch sem header).
    let auth = e.auth
    if (!auth || !auth.id) {
      let token = ''
      try {
        token = String(e.requestInfo().query.token || '')
      } catch (_) {
        token = ''
      }
      if (token) {
        try {
          auth = $app.findAuthRecordByToken(token, 'auth')
        } catch (_) {
          auth = null
        }
      }
    }
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
    }
    let role = ''
    try {
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:user}', {
        user: auth.id,
      })
      role = perfil ? perfil.getString('role') : ''
    } catch (_) {
      role = ''
    }
    if (role !== 'gestor') {
      return e.json(403, { error: 'Apenas o Gestor baixa o backup.' })
    }
  }

  const COLECOES = [
    'users',
    'user_profiles',
    'pessoas',
    'clientes',
    'plantas',
    'ativos',
    'contratos',
    'pecas',
    'estoque_saldos',
    'estoque_movimentacoes',
    'tipos_servico',
    'ordens_servico',
    'ordem_entregaveis',
    'ordem_aceites',
    'ofertas_parceiro',
    'configuracoes_gerais',
    'sync_log',
    'offline_media',
  ]

  function cel(valor) {
    if (valor === null || valor === undefined) return ''
    const texto = String(valor)
    if (/[",;\n\r]/.test(texto)) {
      return '"' + texto.replace(/"/g, '""') + '"'
    }
    return texto
  }

  function linhas(nome) {
    let registros = []
    try {
      registros = $app.findRecordsByFilter(nome, '', '-created', 0, 0) || []
    } catch (erro) {
      registros = []
    }
    const saida = ['#=' + registros.length]
    for (const r of registros) {
      const partes = []
      for (const campo of r.collection().fields) {
        if (!campo.name) continue
        const bruto = r.get(campo.name)
        let texto = ''
        if (bruto === null || bruto === undefined) {
          texto = ''
        } else if (typeof bruto === 'object') {
          try {
            texto = JSON.stringify(bruto)
          } catch (_) {
            texto = String(bruto)
          }
        } else {
          texto = String(bruto)
        }
        partes.push(cel(texto))
      }
      saida.push(partes.join(';'))
    }
    return saida.join('\n')
  }

  const corpo = {}
  for (const nome of COLECOES) {
    corpo[nome] = linhas(nome)
  }
  return e.json(200, corpo)
})
