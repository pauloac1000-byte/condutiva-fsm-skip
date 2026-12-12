/// <reference path="../pb_data/types.d.ts" />
/**
 * Equipe e Acessos — ciclo de vida dos acessos (só Gestor, resolvido no servidor).
 *
 * Rotas:
 * - GET  /backend/v1/condutiva/equipe/acessos        — lista completa (ativas + pendentes)
 * - POST /backend/v1/condutiva/equipe/aprovar        — aprova pedido pendente, escolhendo o perfil
 * - POST /backend/v1/condutiva/equipe/recusar        — recusa: apaga usuário/perfil pendente
 * - POST /backend/v1/condutiva/equipe/desativar      — pessoas.ativo=false (mantém o cadastro)
 * - POST /backend/v1/condutiva/equipe/reativar       — pessoas.ativo=true
 * - POST /backend/v1/condutiva/equipe/apagar         — só sem OS vinculada (servidor recusa o resto)
 * - POST /backend/v1/condutiva/equipe/reenviar-senha — reenvia o link de senha (best-effort)
 *
 * Regras:
 * - Escrita nunca nas regras de API: o hook roda com autorização de servidor
 *   ($app.save direto), como já acontece em solicitar-acesso. As regras de API
 *   de users/user_profiles continuam fechadas (só o Gestor na API comum).
 * - Situação derivada: status da conta (pendente/ativa) em user_profiles;
 *   "Inativo" só de pessoas.ativo=false — nenhum valor novo no enum.
 * - E-mails são best-effort: a falha do SMTP NÃO recusa a operação e volta no
 *   corpo da resposta para a tela mostrar ("E-mail não enviado: …").
 * - Apagar: checa ordens_servico por técnico; com OS, responde 409 e sugere Desativar.
 *
 * Notas técnicas do JSVM: cada callback é autossuficiente — declarações de
 * TOPO não são visíveis dentro deles (pool de VMs), então TODOS os auxiliares
 * vivem DENTRO de cada callback; Record exige o objeto Collection
 * (app.findCollectionByNameOrId), não o nome em string; e.requestInfo() dá o
 * corpo ($apis.requestInfo não existe na v0.23+).
 */

routerAdd('GET', '/backend/v1/condutiva/equipe/acessos', (e) => {
  function possuiOrdens(pessoaId) {
    if (!pessoaId) return false
    try {
      const encontradas = $app.findRecordsByFilter('ordens_servico', 'tecnico = {:pid}', '', 1, 0, {
        pid: pessoaId,
      })
      return encontradas && encontradas.length > 0
    } catch (_) {
      return false
    }
  }

  function certificacoes(pessoa) {
    const lista = []
    let bruto = null
    try {
      bruto = pessoa.get('certificacoes')
    } catch (_) {
      bruto = null
    }
    if (!bruto) return lista
    let itens = []
    try {
      itens = JSON.parse(bruto)
    } catch (_) {
      itens = bruto
    }
    if (!Array.isArray(itens)) return lista
    for (const item of itens) {
      if (!item) continue
      const tipo =
        typeof item === 'object' ? String(item.type || item.tipo || '') : String(item || '')
      if (!tipo) continue
      const vence = typeof item === 'object' ? String(item.expiresAt || item.validade || '') : ''
      lista.push({ tipo: tipo, validade: vence })
    }
    return lista
  }

  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfil ? perfil.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  try {
    const pessoas = $app.findRecordsByFilter('pessoas', '', 'nome', 0, 0) || []
    const perfis = $app.findRecordsByFilter('user_profiles', '', '', 0, 0) || []

    const perfisPorPessoa = {}
    for (const perfil of perfis) {
      const chave = perfil.getString('personId') || perfil.getString('pessoa')
      if (!chave) continue
      perfisPorPessoa[chave] = perfil
    }

    const membros = []
    for (const pessoa of pessoas) {
      let perfil = perfisPorPessoa[pessoa.id] || null
      if (!perfil) {
        // Vínculos antigos ficam só em user_profiles.pessoa: procura pelo e-mail.
        const emailPessoa = pessoa.getString('email').trim().toLowerCase()
        if (emailPessoa) {
          for (const candidato of perfis) {
            const userIdCand = candidato.getString('user')
            if (!userIdCand) continue
            let userDoPerfil = null
            try {
              userDoPerfil = $app.findRecordById('_pb_users_auth_', userIdCand)
            } catch (_) {
              userDoPerfil = null
            }
            if (
              userDoPerfil &&
              userDoPerfil.getString('email').trim().toLowerCase() === emailPessoa
            ) {
              perfil = candidato
              break
            }
          }
        }
      }

      let email = pessoa.getString('email')
      let userId = ''
      if (perfil) {
        const uid2 = perfil.getString('user')
        if (uid2) {
          try {
            const userDoPerfil = $app.findRecordById('_pb_users_auth_', uid2)
            if (userDoPerfil) {
              userId = userDoPerfil.id
              if (!email) email = userDoPerfil.getString('email')
            }
          } catch (_) {
            userId = ''
          }
        }
      }

      const status = perfil ? perfil.getString('status') : ''
      membros.push({
        id: pessoa.id,
        nome: pessoa.getString('nome'),
        email: email || '',
        tipo: pessoa.getString('tipo'),
        cidadeBase: pessoa.getString('cidade_base'),
        regiao: pessoa.getString('regiao'),
        especialidade: pessoa.getString('especialidade'),
        ativo: pessoa.getBool('ativo'),
        perfilLogin: pessoa.getString('perfil_login') || (perfil ? perfil.getString('role') : ''),
        status: status === 'pendente' ? 'pendente' : status === 'ativa' ? 'ativa' : '',
        temAcesso: !!perfil && (status === 'pendente' || status === 'ativa') && userId !== '',
        possuiOs: possuiOrdens(pessoa.id),
        userId: userId,
        perfilId: perfil ? perfil.id : '',
        certificacoes: certificacoes(pessoa),
      })
    }
    return e.json(200, { membros: membros })
  } catch (erro) {
    console.error('[equipe] acessos: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Falha ao listar a equipe.' })
  }
})

routerAdd('POST', '/backend/v1/condutiva/equipe/aprovar', (e) => {
  const PERFIL_ROTULO = {
    gestor: 'Gestor',
    lider: 'Líder Técnico',
    comercial: 'Comercial',
    tecnico: 'Técnico',
    parceiro: 'Parceiro',
  }

  function enviarEmailAssunto(para, assunto, html) {
    try {
      const settings = $app.settings()
      const sender = (settings.meta && settings.meta.senderAddress) || ''
      const senderName = (settings.meta && settings.meta.senderName) || 'Condutiva FSM'
      $app.newMailClient().send({
        from: sender ? { address: sender, name: senderName } : null,
        to: [{ address: para }],
        subject: assunto,
        html: html,
      })
      return { ok: true, erro: '' }
    } catch (erro) {
      const msg = String((erro && erro.message) || erro || 'Falha desconhecida ao enviar')
      console.error('[equipe] e-mail para ' + para + ' falhou: ' + msg)
      return { ok: false, erro: msg }
    }
  }

  function enviarResetSenha(email) {
    try {
      const user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: email })
      if (!user) return { ok: false, erro: 'Usuário não encontrado para este e-mail.' }
      $app.sendPasswordResetEmail(user)
      return { ok: true, erro: '' }
    } catch (erro) {
      const msg = String((erro && erro.message) || erro || 'Falha desconhecida')
      console.error('[equipe] reset de senha falhou para ' + email + ': ' + msg)
      return { ok: false, erro: msg }
    }
  }

  function esc(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfilReq = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfilReq ? perfilReq.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  const corpo = info.body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  const perfilEscolhido = String(corpo.perfil || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })
  if (!PERFIL_ROTULO[perfilEscolhido])
    return e.json(400, { error: 'Escolha o perfil para aprovar.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })
  const email = pessoa.getString('email').trim().toLowerCase()
  if (!email)
    return e.json(400, { error: 'A pessoa não tem e-mail — não é possível aprovar o acesso.' })

  // O pedido mora no user_profiles.status='pendente' (criado por solicitar-acesso).
  let user = null
  try {
    user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: email })
  } catch (_) {
    user = null
  }
  let perfilPedido = null
  if (user) {
    try {
      perfilPedido = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', {
        uid: user.id,
      })
    } catch (_) {
      perfilPedido = null
    }
  }
  if (!perfilPedido) {
    try {
      perfilPedido = $app.findFirstRecordByFilter(
        'user_profiles',
        '(personId = {:pid} || pessoa = {:pid})',
        { pid: pessoaId },
      )
    } catch (_) {
      perfilPedido = null
    }
  }
  if (!perfilPedido || perfilPedido.getString('status') !== 'pendente') {
    return e.json(409, { error: 'Este pedido não está mais pendente.' })
  }

  perfilPedido.set('role', perfilEscolhido)
  perfilPedido.set('status', 'ativa')
  if (perfilPedido.getString('personId') === '') perfilPedido.set('personId', pessoa.id)
  if (perfilPedido.getString('pessoa') === '') perfilPedido.set('pessoa', pessoa.id)
  try {
    $app.save(perfilPedido)
  } catch (erro) {
    return e.json(500, {
      error: 'Não foi possível aprovar o pedido: ' + String((erro && erro.message) || erro || ''),
    })
  }
  console.log('[equipe] pedido aprovado: ' + email + ' como ' + perfilEscolhido)

  // Link de definir/redefinir senha (best-effort) + aviso de aprovação.
  const resultadoSenha = enviarResetSenha(email)
  const rotulo = PERFIL_ROTULO[perfilEscolhido] || perfilEscolhido
  let linhas = '<p>Olá ' + esc(pessoa.getString('nome')) + ',</p>'
  linhas +=
    '<p>Seu acesso ao sistema Condutiva FSM foi <b>aprovado</b> com o perfil <b>' +
    esc(rotulo) +
    '</b>.</p>'
  if (resultadoSenha.ok) {
    linhas += '<p>Enviamos (em e-mail separado) o link para você definir sua senha.</p>'
  } else {
    linhas +=
      '<p>Observação: o link para definir a senha não pôde ser enviado agora. Peça o reenvio pelo botão "Reenviar link de senha" na tela Equipe e Acessos.</p>'
  }
  linhas += '<p>— Equipe Condutiva FSM</p>'
  const resultadoEmail = enviarEmailAssunto(email, 'Acesso aprovado — Condutiva FSM', linhas)

  return e.json(200, {
    ok: true,
    perfilId: perfilPedido.id,
    userId: user ? user.id : perfilPedido.getString('user'),
    emailAprovacao: resultadoEmail,
    emailSenha: resultadoSenha,
  })
})

routerAdd('POST', '/backend/v1/condutiva/equipe/recusar', (e) => {
  function enviarEmailAssunto(para, assunto, html) {
    try {
      const settings = $app.settings()
      const sender = (settings.meta && settings.meta.senderAddress) || ''
      const senderName = (settings.meta && settings.meta.senderName) || 'Condutiva FSM'
      $app.newMailClient().send({
        from: sender ? { address: sender, name: senderName } : null,
        to: [{ address: para }],
        subject: assunto,
        html: html,
      })
      return { ok: true, erro: '' }
    } catch (erro) {
      const msg = String((erro && erro.message) || erro || 'Falha desconhecida ao enviar')
      console.error('[equipe] e-mail para ' + para + ' falhou: ' + msg)
      return { ok: false, erro: msg }
    }
  }

  function esc(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfilReq = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfilReq ? perfilReq.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  const corpo = info.body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })
  const email = pessoa.getString('email').trim().toLowerCase()

  // A recusa remove o USUÁRIO PENDENTE (o perfil vai junto) — o pedido some.
  // Pessoa que existia ANTES do pedido (equipe técnica sem login) é mantida.
  let user = null
  if (email) {
    try {
      user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: email })
    } catch (_) {
      user = null
    }
  }
  let perfilPedido = null
  if (user) {
    try {
      perfilPedido = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', {
        uid: user.id,
      })
    } catch (_) {
      perfilPedido = null
    }
  }
  if (!perfilPedido) {
    try {
      perfilPedido = $app.findFirstRecordByFilter(
        'user_profiles',
        '(personId = {:pid} || pessoa = {:pid})',
        { pid: pessoaId },
      )
    } catch (_) {
      perfilPedido = null
    }
  }
  if (!perfilPedido || perfilPedido.getString('status') !== 'pendente') {
    return e.json(409, { error: 'Este pedido não está mais pendente.' })
  }

  // E-mail de recusa (best-effort) ANTES de apagar o usuário.
  let resultadoEmail = { ok: false, erro: 'sem e-mail' }
  if (email) {
    const html =
      '<p>Olá ' +
      esc(pessoa.getString('nome')) +
      ',</p>' +
      '<p>Seu pedido de acesso ao sistema Condutiva FSM não foi aprovado neste momento.</p>' +
      '<p>Se isso for um engano, fale com o Gestor da sua operação.</p>' +
      '<p>— Equipe Condutiva FSM</p>'
    resultadoEmail = enviarEmailAssunto(email, 'Pedido de acesso — Condutiva FSM', html)
  }

  const falhas = []
  try {
    $app.delete(perfilPedido)
  } catch (erro) {
    falhas.push('perfil')
    console.error(
      '[equipe] recusar: perfil não apagado: ' + String((erro && erro.message) || erro || ''),
    )
  }
  if (user) {
    try {
      $app.delete(user)
      console.log('[equipe] pedido recusado, usuário pendente apagado: ' + email)
    } catch (erro) {
      falhas.push('usuário')
      console.error(
        '[equipe] recusar: usuário não apagado: ' + String((erro && erro.message) || erro || ''),
      )
    }
  }

  return e.json(200, { ok: true, emailResultado: resultadoEmail, falhas: falhas })
})

routerAdd('POST', '/backend/v1/condutiva/equipe/desativar', (e) => {
  function enviarEmailAssunto(para, assunto, html) {
    try {
      const settings = $app.settings()
      const sender = (settings.meta && settings.meta.senderAddress) || ''
      const senderName = (settings.meta && settings.meta.senderName) || 'Condutiva FSM'
      $app.newMailClient().send({
        from: sender ? { address: sender, name: senderName } : null,
        to: [{ address: para }],
        subject: assunto,
        html: html,
      })
      return { ok: true, erro: '' }
    } catch (erro) {
      const msg = String((erro && erro.message) || erro || 'Falha desconhecida ao enviar')
      console.error('[equipe] e-mail para ' + para + ' falhou: ' + msg)
      return { ok: false, erro: msg }
    }
  }

  function esc(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfilReq = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfilReq ? perfilReq.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  const corpo = info.body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  const reativar = !!corpo.reativar
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })

  pessoa.set('ativo', reativar)
  try {
    $app.save(pessoa)
  } catch (erro) {
    return e.json(500, {
      error: 'Não foi possível alterar a pessoa: ' + String((erro && erro.message) || erro || ''),
    })
  }

  const email = pessoa.getString('email').trim().toLowerCase()
  let resultadoEmail = { ok: false, erro: 'não se aplica' }
  if (email && !reativar) {
    const html =
      '<p>Olá ' +
      esc(pessoa.getString('nome')) +
      ',</p>' +
      '<p>Seu acesso ao sistema Condutiva FSM foi <b>desativado</b>: seu login não entra mais no sistema.</p>' +
      '<p>— Equipe Condutiva FSM</p>'
    resultadoEmail = enviarEmailAssunto(email, 'Acesso desativado — Condutiva FSM', html)
  }
  console.log('[equipe] pessoa ' + (reativar ? 'reativada' : 'desativada') + ': ' + email)
  return e.json(200, { ok: true, ativo: pessoa.getBool('ativo'), emailResultado: resultadoEmail })
})

routerAdd('POST', '/backend/v1/condutiva/equipe/apagar', (e) => {
  function possuiOrdens(pessoaId) {
    if (!pessoaId) return false
    try {
      const encontradas = $app.findRecordsByFilter('ordens_servico', 'tecnico = {:pid}', '', 1, 0, {
        pid: pessoaId,
      })
      return encontradas && encontradas.length > 0
    } catch (_) {
      return false
    }
  }

  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfilReq = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfilReq ? perfilReq.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  const corpo = info.body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })

  // Apagar só quem nunca teve OS vinculada — checado NO SERVIDOR.
  if (possuiOrdens(pessoaId)) {
    return e.json(409, {
      error: 'Esta pessoa tem OS vinculada. Em vez de apagar, use Desativar.',
      podeDesativar: true,
    })
  }

  const email = pessoa.getString('email').trim().toLowerCase()

  // Remove o acesso (perfil + usuário) da pessoa junto com o cadastro.
  let user = null
  if (email) {
    try {
      user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: email })
    } catch (_) {
      user = null
    }
  }
  let perfil = null
  if (user) {
    try {
      perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: user.id })
    } catch (_) {
      perfil = null
    }
  }
  if (!perfil) {
    try {
      perfil = $app.findFirstRecordByFilter(
        'user_profiles',
        '(personId = {:pid} || pessoa = {:pid})',
        { pid: pessoaId },
      )
    } catch (_) {
      perfil = null
    }
  }
  if (perfil) {
    try {
      $app.delete(perfil)
    } catch (erro) {
      console.error(
        '[equipe] apagar: perfil não removido: ' + String((erro && erro.message) || erro || ''),
      )
    }
  }
  if (user) {
    try {
      $app.delete(user)
      console.log('[equipe] apagar: usuário removido: ' + email)
    } catch (erro) {
      console.error(
        '[equipe] apagar: usuário não removido: ' + String((erro && erro.message) || erro || ''),
      )
    }
  }

  try {
    $app.delete(pessoa)
  } catch (erro) {
    return e.json(500, {
      error: 'Não foi possível apagar: ' + String((erro && erro.message) || erro || ''),
    })
  }
  console.log('[equipe] pessoa apagada: ' + (email || pessoaId))
  return e.json(200, { ok: true })
})

routerAdd('POST', '/backend/v1/condutiva/equipe/reenviar-senha', (e) => {
  const info = e.requestInfo()
  let role = ''
  try {
    const uid = info.auth ? info.auth.id : ''
    if (uid) {
      const perfilReq = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      role = perfilReq ? perfilReq.getString('role') : ''
    }
  } catch (_) {
    role = ''
  }
  if (role !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia a equipe e os acessos.' })
  }

  const corpo = info.body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })
  const email = pessoa.getString('email').trim().toLowerCase()
  if (!email) return e.json(400, { error: 'A pessoa não tem e-mail cadastrado.' })

  let resultado
  try {
    const user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: email })
    if (!user) {
      resultado = { ok: false, erro: 'Usuário não encontrado para este e-mail.' }
    } else {
      $app.sendPasswordResetEmail(user)
      resultado = { ok: true, erro: '' }
      console.log('[equipe] link de senha reenviado para ' + email)
    }
  } catch (erro) {
    const msg = String((erro && erro.message) || erro || 'Falha desconhecida')
    console.error('[equipe] reset de senha falhou para ' + email + ': ' + msg)
    resultado = { ok: false, erro: msg }
  }

  return e.json(200, { ok: true, emailResultado: resultado })
})
