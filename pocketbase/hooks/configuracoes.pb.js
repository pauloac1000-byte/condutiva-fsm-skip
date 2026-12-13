/**
 * Hook: configurações gerais (tela Configurações — só Gestor).
 *
 * Rotas (namespace de hooks, /backend/v1/ — nunca /api/):
 *
 *   GET  /backend/v1/condutiva/config
 *     → 200 { nome_empresa, logo_url, smtp_configurado,
 *             sla_baixa, sla_media, sla_alta, sla_critica }
 *     A leitura exige sessão, mas NÃO recusa perfis: os prazos de SLA também
 *     são lidos na criação de OS novas. Nenhuma resposta contém segredo —
 *     smtp_configurado é apenas um sinal sim/não.
 *
 *   POST /backend/v1/condutiva/config   (multipart/form-data)
 *     body: nome_empresa, sla_baixa/media/alta/critica, logo (arquivo),
 *           logo_removida ("true" quando o usuário tira a logo atual)
 *     → 200 { ok: true, nome_empresa, logo_url, sla_baixa, ... }
 *     Recusa com 403 qualquer perfil que não seja gestor (resolvido AQUI,
 *     no servidor).
 *
 * Nota técnica do JSVM: cada callback é autossuficiente — declarações de
 * topo não são visíveis dentro deles (helpers duplicados inline).
 */

routerAdd('GET', '/backend/v1/condutiva/config', (e) => {
  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }

  let registro = null
  try {
    registro = $app.findFirstRecordByFilter('configuracoes_gerais', 'chave = {:chave}', {
      chave: 'padrao',
    })
  } catch (_) {
    registro = null
  }
  if (!registro) {
    return e.json(503, { error: 'Configurações ainda não foram criadas no servidor.' })
  }

  // Sinal sim/não — NUNCA a senha, host ou usuário do SMTP.
  let smtpConfigurado = false
  try {
    const smtp = $app.settings().smtp || {}
    smtpConfigurado = Boolean(smtp.enabled && smtp.host)
  } catch (_) {
    smtpConfigurado = false
  }

  let logoUrl = ''
  try {
    const arquivo = registro.getString('logo')
    if (arquivo) {
      logoUrl = '/api/files/' + registro.collectionId + '/' + registro.id + '/' + arquivo
    }
  } catch (_) {
    logoUrl = ''
  }

  return e.json(200, {
    nome_empresa: registro.getString('nome_empresa'),
    logo_url: logoUrl,
    smtp_configurado: smtpConfigurado,
    sla_baixa: registro.getInt('sla_baixa'),
    sla_media: registro.getInt('sla_media'),
    sla_alta: registro.getInt('sla_alta'),
    sla_critica: registro.getInt('sla_critica'),
  })
})

routerAdd('POST', '/backend/v1/condutiva/config', (e) => {
  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }

  // Papel do usuário autenticado — validação SEMPRE no servidor.
  let role = ''
  try {
    const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:user}', {
      user: auth.id,
    })
    role = perfil.getString('role') || ''
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Somente o Gestor pode alterar as configurações.' })
  }

  let registro = null
  try {
    registro = $app.findFirstRecordByFilter('configuracoes_gerais', 'chave = {:chave}', {
      chave: 'padrao',
    })
  } catch (_) {
    registro = null
  }
  if (!registro) {
    return e.json(503, { error: 'Configurações ainda não foram criadas no servidor.' })
  }

  // ---- multipart/form-data ------------------------------------------------
  let form = null
  try {
    form = e.requestInfo().body
  } catch (_) {
    form = null
  }
  if (!form) {
    return e.json(400, { error: 'Requisição inválida.' })
  }

  const nomeEmpresa = String(form.nome_empresa || '').trim()
  if (!nomeEmpresa) {
    return e.json(400, { error: 'Informe o nome da empresa.' })
  }

  const lerDias = function (campo) {
    const bruto = Number(form[campo])
    if (!isFinite(bruto) || bruto < 0) return -1
    return Math.round(bruto)
  }
  const prazos = {
    sla_baixa: lerDias('sla_baixa'),
    sla_media: lerDias('sla_media'),
    sla_alta: lerDias('sla_alta'),
    sla_critica: lerDias('sla_critica'),
  }
  for (const campo in prazos) {
    if (prazos[campo] < 0) {
      return e.json(400, { error: 'Prazo de SLA inválido (' + campo.replace('sla_', '') + ').' })
    }
  }

  registro.set('nome_empresa', nomeEmpresa)
  registro.set('sla_baixa', prazos.sla_baixa)
  registro.set('sla_media', prazos.sla_media)
  registro.set('sla_alta', prazos.sla_alta)
  registro.set('sla_critica', prazos.sla_critica)

  // Logo: arquivo multipart (campo file da coleção) ou remoção explícita.
  const removerLogo = String(form.logo_removida || '') === 'true'
  let arquivoLogo = null
  try {
    const files = form.files || []
    for (const item of files) {
      if (item && item.key === 'logo') {
        arquivoLogo = item
        break
      }
    }
  } catch (_) {
    arquivoLogo = null
  }
  try {
    if (arquivoLogo) {
      registro.set('logo', arquivoLogo)
    } else if (removerLogo) {
      registro.set('logo', null)
    }
  } catch (erro) {
    return e.json(400, {
      error: 'Não foi possível aceitar a imagem enviada (PNG, JPG, WebP ou SVG até 2 MB).',
    })
  }

  try {
    $app.save(registro)
  } catch (erro) {
    console.log('config: erro ao salvar: ' + erro)
    return e.json(503, { error: 'Falha ao salvar as configurações no servidor.' })
  }

  let logoUrl = ''
  try {
    const arquivo = registro.getString('logo')
    if (arquivo) {
      logoUrl = '/api/files/' + registro.collectionId + '/' + registro.id + '/' + arquivo
    }
  } catch (_) {
    logoUrl = ''
  }

  return e.json(200, {
    ok: true,
    nome_empresa: registro.getString('nome_empresa'),
    logo_url: logoUrl,
    sla_baixa: registro.getInt('sla_baixa'),
    sla_media: registro.getInt('sla_media'),
    sla_alta: registro.getInt('sla_alta'),
    sla_critica: registro.getInt('sla_critica'),
  })
})

/**
 * Teste do SLA: grava e APAGA uma OS de teste com a prioridade pedida e
 * devolve o prazo que a OS teria — assim o Gestor confere, sem sujar os
 * dados, que a OS nova usa o prazo configurado nesta tela.
 * Só Gestor (resolvido no servidor).
 */
routerAdd('POST', '/backend/v1/condutiva/config/test-sla', (e) => {
  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }

  let role = ''
  try {
    const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:user}', {
      user: auth.id,
    })
    role = perfil.getString('role') || ''
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Somente o Gestor pode testar o SLA.' })
  }

  const request = (() => {
    try {
      return e.requestInfo().body || {}
    } catch (_) {
      return {}
    }
  })()
  const prioridade = String(request.prioridade || 'Crítica').trim()

  let registro = null
  try {
    registro = $app.findFirstRecordByFilter('configuracoes_gerais', 'chave = {:chave}', {
      chave: 'padrao',
    })
  } catch (_) {
    registro = null
  }
  if (!registro) {
    return e.json(503, { error: 'Configurações ainda não foram criadas no servidor.' })
  }

  const mapa = {
    Crítica: registro.getInt('sla_critica'),
    Alta: registro.getInt('sla_alta'),
    Média: registro.getInt('sla_media'),
    Baixa: registro.getInt('sla_baixa'),
  }
  const dias = mapa[prioridade]
  if (dias === undefined || dias === null || dias < 0) {
    return e.json(400, { error: 'Prioridade desconhecida: ' + prioridade + '.' })
  }

  const hoje = new Date()
  hoje.setHours(12, 0, 0, 0)
  hoje.setDate(hoje.getDate() + dias)
  const prazo =
    hoje.getFullYear() +
    '-' +
    ('0' + (hoje.getMonth() + 1)).slice(-2) +
    '-' +
    ('0' + hoje.getDate()).slice(-2)

  // OS de teste: gravada e apagada na sequência (nunca fica no banco).
  let criada = null
  try {
    const col = $app.findCollectionByNameOrId('ordens_servico')
    criada = new Record(col)
    criada.set('numero', 'OS-TESTE-SLA-' + Date.now())
    criada.set('tipo', 'Laudo Técnico')
    criada.set('modalidade', 'Serviços Extras')
    criada.set('status', 'Cancelada')
    criada.set('prioridade', prioridade)
    // Campos `date` do PocketBase: gravar sempre em datetime ISO (UTC) —
    // "YYYY-MM-DD" puro é rejeitado/ambíguo. O campo real é `aberta_em`
    // (não "abertura", que não existe na coleção).
    criada.set('aberta_em', new Date().toISOString())
    criada.set('prazo', new Date(prazo + 'T12:00:00.000Z').toISOString())
    criada.set('valor', 0)
    criada.set('local', 'Teste interno')
    criada.set('descricao', 'OS de teste do SLA — criada e apagada na sequência.')
    $app.save(criada)
  } catch (erro) {
    console.log('config test-sla: erro ao criar OS de teste: ' + erro)
    return e.json(503, { error: 'Falha ao gravar a OS de teste do SLA.' })
  }

  try {
    $app.delete(criada)
  } catch (erro) {
    console.log('config test-sla: erro ao apagar a OS de teste: ' + erro)
    // A OS de teste ficou: o erro vai na resposta para o Gestor poder pedir
    // a exclusão manual — mas o prazo DEVOLVIDO continua válido.
    return e.json(200, {
      ok: true,
      prazo: prazo,
      aviso: 'OS de teste criada mas não conseguiu apagar (' + String(erro).slice(0, 120) + ').',
    })
  }

  return e.json(200, { ok: true, prazo: prazo })
})
