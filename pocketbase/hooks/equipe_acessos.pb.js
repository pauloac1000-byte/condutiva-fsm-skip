/// <reference path="../pb_data/types.d.ts" />
/**
 * Equipe e Acessos — operações do cadastro unificado pessoa ↔ usuário.
 *
 * POST /backend/v1/condutiva/equipe/criar
 *   body: { nome, email, perfil, tipo, cidadeBase?, telefone?, nrs?: [{nr, validade}] }
 *   → 200 { ok: true, pessoaId, emailEnviado: boolean }
 *
 * Somente o Gestor pode chamar (o papel vem do perfil autenticado no servidor,
 * não do corpo do pedido). Cria, em UMA transação de lógica:
 *   pessoas → user → user_profile (status "ativa") → vínculo user.profile.
 * O e-mail com link para a pessoa definir a própria senha usa o mecanismo
 * NATIVO de redefinição do PocketBase (mesmo template da v0.0.131, link
 * {APP_PUBLIC_URL}/redefinir-senha?token={TOKEN}). O envio é best-effort:
 * falha de SMTP (hoje 535 Locaweb) NÃO recusa a criação — ok:true com
 * emailEnviado:false e o erro vai para os logs.
 *
 * Notas do JSVM: cada callback é autossuficiente; Record exige o objeto
 * Collection (app.findCollectionByNameOrId).
 */

/** GET /backend/v1/condutiva/equipe/acessos → { ok, acessos: { email: {status, role} } }
 *  Somente Gestor. user_profiles tem regra de list user = @request.auth.id —
 *  a situação do acesso precisa ser resolvida no servidor. */
routerAdd('GET', '/backend/v1/condutiva/equipe/acessos', (e) => {
  let papel = ''
  try {
    const auth = e.auth
    if (auth && auth.id) {
      const perfis = $app.findRecordsByFilter('user_profiles', "user = '" + auth.id + "'", '', 1, 0)
      if (perfis.length > 0) papel = perfis[0].getString('role')
    }
  } catch (_) {}
  if (papel !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor pode ver as situações de acesso.' })
  }

  const acessos = {}
  const perfis = $app.findRecordsByFilter('user_profiles', '', '', 0, 0)
  for (const perfil of perfis) {
    const userId = perfil.getString('user')
    let email = ''
    try {
      const user = $app.findRecordById('_pb_users_auth_', userId)
      email = String(user.getString('email') || '')
        .trim()
        .toLowerCase()
    } catch (_) {
      continue
    }
    if (!email) continue
    acessos[email] = {
      status: perfil.getString('status'),
      role: perfil.getString('role'),
    }
  }
  return e.json(200, { ok: true, acessos: acessos })
})

routerAdd('POST', '/backend/v1/condutiva/equipe/criar', (e) => {
  const request = (() => {
    try {
      return e.requestInfo().body || {}
    } catch (_) {
      return {}
    }
  })()

  // Autorização: só o Gestor. O papel vem do token, não do corpo.
  let papel = ''
  try {
    const auth = e.auth
    if (auth && auth.id) {
      const perfis = $app.findRecordsByFilter('user_profiles', "user = '" + auth.id + "'", '', 1, 0)
      if (perfis.length > 0) papel = perfis[0].getString('role')
    }
  } catch (_) {}
  if (papel !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor pode criar pessoas da equipe.' })
  }

  const nome = String(request.nome || '').trim()
  const email = String(request.email || '')
    .trim()
    .toLowerCase()
  const perfil = String(request.perfil || '')
    .trim()
    .toLowerCase()
  const tipo = String(request.tipo || '').trim()
  const cidadeBase = String(request.cidadeBase || '').trim()
  const telefone = String(request.telefone || '').trim()
  const nrs = Array.isArray(request.nrs) ? request.nrs : []

  if (!nome || !email || !perfil) {
    return e.json(400, { error: 'Informe nome, e-mail e perfil.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return e.json(400, { error: 'Informe um e-mail válido.' })
  }
  const ROLES = ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro']
  if (ROLES.indexOf(perfil) === -1) {
    return e.json(400, { error: 'Perfil inválido.' })
  }

  // E-mail já em uso? Recusa sem duplicar.
  try {
    $app.findAuthRecordByEmail('_pb_users_auth_', email)
    return e.json(400, { error: 'Já existe um usuário com este e-mail.' })
  } catch (_) {}
  try {
    $app.findFirstRecordByFilter('pessoas', "email = '" + email + "'")
    return e.json(400, { error: 'Já existe uma pessoa cadastrada com este e-mail.' })
  } catch (_) {}

  const pessoasCol = $app.findCollectionByNameOrId('pessoas')
  const usersCol = $app.findCollectionByNameOrId('_pb_users_auth_')
  const profilesCol = $app.findCollectionByNameOrId('user_profiles')

  // 1) Pessoa (cadastro unificado — é ele que a lista mostra).
  let pessoa = new Record(pessoasCol)
  pessoa.set('nome', nome)
  pessoa.set('email', email)
  pessoa.set('tipo', tipo === 'Parceiro' ? 'Parceiro' : 'Interno')
  pessoa.set('cidade_base', cidadeBase)
  if (telefone) pessoa.set('telefone', telefone)
  pessoa.set('perfil_login', perfil)
  pessoa.set('ativo', true)
  try {
    $app.save(pessoa)
  } catch (err) {
    console.error('[equipe/criar] falha ao criar pessoa: ' + String((err && err.message) || err))
    return e.json(400, { error: 'Não foi possível salvar a pessoa. Verifique os dados.' })
  }

  // 2) Usuário (senha vazia: ela define a própria pelo link do e-mail).
  let user = new Record(usersCol)
  user.setEmail(email)
  user.setPassword('')
  user.setVerified(false)
  user.set('name', nome)
  try {
    $app.save(user)
  } catch (err) {
    console.error('[equipe/criar] falha ao criar usuário: ' + String((err && err.message) || err))
    return e.json(400, { error: 'Não foi possível criar o acesso deste usuário.' })
  }

  // 3) Perfil vinculado (ATIVA — criada pelo Gestor não precisa aprovação).
  let perfilRec = new Record(profilesCol)
  perfilRec.set('user', user.id)
  perfilRec.set('role', perfil)
  perfilRec.set('status', 'ativa')
  perfilRec.set('pessoa', pessoa.id)
  perfilRec.set('personId', pessoa.id)
  if (cidadeBase) perfilRec.set('empresa', cidadeBase)
  try {
    $app.save(perfilRec)
  } catch (err) {
    console.error('[equipe/criar] falha ao criar perfil: ' + String((err && err.message) || err))
    try {
      $app.delete(user)
    } catch (_) {}
    try {
      $app.delete(pessoa)
    } catch (_) {}
    return e.json(400, { error: 'Não foi possível concluir o cadastro. Tente novamente.' })
  }

  // 4) Vínculo user.profile (convenção dos usuários existentes).
  try {
    user.set('profile', perfilRec.id)
    $app.save(user)
  } catch (err) {
    console.error('[equipe/criar] falha ao vincular perfil: ' + String((err && err.message) || err))
  }

  // 5) E-mail com link para definir a própria senha — best-effort.
  let emailEnviado = false
  try {
    user.sendPasswordResetEmail()
    emailEnviado = true
    console.log('[equipe/criar] e-mail de definição de senha enviado para ' + email)
  } catch (err) {
    console.error(
      '[equipe/criar] envio de e-mail falhou (cadastro segue de pé): ' +
        String((err && err.message) || err),
    )
  }

  return e.json(200, { ok: true, pessoaId: pessoa.id, emailEnviado: emailEnviado })
})
