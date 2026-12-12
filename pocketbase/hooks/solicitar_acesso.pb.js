/// <reference path="../pb_data/types.d.ts" />
/**
 * Solicitação de acesso — "a pessoa pede sozinha e o Gestor aprova depois".
 *
 * POST /backend/v1/condutiva/solicitar-acesso
 *   body: { nome, email, empresa?, senha }  →  200 { ok: true }
 *
 * - Cria user + user_profile com autorização ELEVADA de servidor (as regras
 *   de API de users/user_profiles continuam fechadas — só o Gestor cria).
 * - O perfil nasce com status "pendente": o login é BLOQUEADO no servidor
 *   (onRecordAuthRequest) até o Gestor virar o status para "ativa".
 * - A cada pedido, tenta enviar e-mail para paulo@condutiva.com.br. O SMTP
 *   pode estar falhando (Locaweb 535): a falha de e-mail NÃO recusa a
 *   solicitação — a conta nasce Pendente mesmo assim e o resultado do envio
 *   fica registrado nos logs do servidor (console.log/console.error).
 *
 * Notas técnicas do JSVM: cada callback é autossuficiente — declarações de
 * topo não são visíveis dentro deles; Record exige o objeto Collection
 * (app.findCollectionByNameOrId), não o nome em string.
 */

routerAdd('POST', '/backend/v1/condutiva/solicitar-acesso', (e) => {
  const request = (() => {
    try {
      return e.requestInfo().body || {}
    } catch (_) {
      return {}
    }
  })()

  const nome = String(request.nome || '').trim()
  const email = String(request.email || '')
    .trim()
    .toLowerCase()
  const empresa = String(request.empresa || '').trim()
  const senha = String(request.senha || '')

  if (!nome || !email || !senha) {
    return e.json(400, { error: 'Informe nome, e-mail e senha.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return e.json(400, { error: 'Informe um e-mail válido.' })
  }
  if (senha.length < 8) {
    return e.json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })
  }

  // E-mail já cadastrado? Não revela muito: devolve ok genérico (evita
  // enumerar contas), mas sem criar nada.
  try {
    $app.findAuthRecordByEmail('_pb_users_auth_', email)
    return e.json(200, { ok: true })
  } catch (_) {
    // não existe — segue o fluxo
  }

  const users = $app.findCollectionByNameOrId('_pb_users_auth_')
  const profiles = $app.findCollectionByNameOrId('user_profiles')

  // 1) Cria o usuário (autorização elevada de servidor; regras de API intactas).
  let user = new Record(users)
  user.setEmail(email)
  user.setPassword(senha)
  user.setVerified(false)
  user.set('name', nome)
  try {
    $app.save(user)
  } catch (err) {
    const msg = String((err && err.message) || err || '')
    console.error('[solicitar-acesso] falha ao criar usuário: ' + msg)
    return e.json(400, {
      error: 'Não foi possível registrar o pedido. Verifique os dados e tente novamente.',
    })
  }

  // 2) Perfil vinculado, sempre PENDENTE (bloqueia o login até aprovação).
  let perfil = new Record(profiles)
  perfil.set('user', user.id)
  perfil.set('role', 'tecnico')
  perfil.set('status', 'pendente')
  if (empresa) {
    perfil.set('empresa', empresa)
  }
  try {
    $app.save(perfil)
  } catch (err) {
    // Sem perfil a conta fica inútil: remove o usuário órfão e recusa.
    try {
      $app.delete(user)
    } catch (_) {}
    console.error(
      '[solicitar-acesso] falha ao criar perfil: ' + String((err && err.message) || err || ''),
    )
    return e.json(400, {
      error: 'Não foi possível registrar o pedido. Tente novamente em instantes.',
    })
  }

  // 3) Liga o usuário ao perfil (mesma convenção dos usuários existentes).
  try {
    user.set('profile', perfil.id)
    $app.save(user)
  } catch (err) {
    console.error(
      '[solicitar-acesso] falha ao vincular perfil: ' + String((err && err.message) || err || ''),
    )
    // Não recusa o pedido: perfil pendente já bloqueia o login de qualquer forma.
  }

  // 4) E-mail ao Gestor — best-effort, nunca recusa a solicitação.
  try {
    const settings = $app.settings()
    const sender = (settings.meta && settings.meta.senderAddress) || ''
    const senderName = (settings.meta && settings.meta.senderName) || 'Condutiva FSM'
    $app.newMailClient().send({
      from: { address: sender, name: senderName },
      to: [{ address: 'paulo@condutiva.com.br' }],
      subject: 'Nova solicitação de acesso — Condutiva FSM',
      text:
        'Nova solicitação de acesso no Condutiva FSM.\n\n' +
        'Nome: ' +
        nome +
        '\n' +
        'E-mail: ' +
        email +
        '\n' +
        'Empresa: ' +
        (empresa || '—') +
        '\n\n' +
        'A conta foi criada com status PENDENTE e só entra no sistema após sua aprovação ' +
        '(coleção user_profiles, campo status: "pendente" → "ativa").\n\n' +
        'Condutiva FSM',
    })
    console.log(
      '[solicitar-acesso] e-mail de aviso enviado para paulo@condutiva.com.br (pedido de ' +
        email +
        ')',
    )
  } catch (err) {
    const msg = String((err && err.message) || err || 'Falha desconhecida ao enviar')
    console.error(
      '[solicitar-acesso] envio de e-mail falhou (pedido segue de pé, conta Pendente): ' + msg,
    )
  }

  return e.json(200, { ok: true })
})

/**
 * Bloqueio de login de conta Pendente — NO SERVIDOR.
 *
 * Recusa apenas o LOGIN NOVO (authWithPassword/authRefresh novos); não derruba
 * sessões já abertas (o refresh de uma sessão válida não passa por aqui com
 * recusa, e o token de uma conta pendente nunca foi emitido).
 */
onRecordAuthRequest((e) => {
  if (e.collection.name === 'users') {
    const perfis = $app.findRecordsByFilter(
      'user_profiles',
      "user = '" + e.record.id + "'",
      '',
      1,
      0,
    )
    if (perfis.length > 0 && perfis[0].getString('status') === 'pendente') {
      // Recusa o login novo; sessões já emitidas não passam por aqui.
      throw new BadRequestError('Conta pendente de aprovação pelo Gestor.')
    }
  }
  // Login permitido: a resposta do auth é escrita dentro de e.next().
  e.next()
})
