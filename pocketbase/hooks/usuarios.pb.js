/// <reference path="../pb_data/types.d.ts" />
/**
 * Usuários — cadastro e gestão de acessos direto na tela (só Gestor, resolvido
 * no servidor). NENHUM e-mail é enviado em nenhuma operação.
 *
 * Rotas (namespace /backend/v1/, não /api/):
 * - GET  /backend/v1/condutiva/usuarios/lista      — pessoas + login + situação
 * - POST /backend/v1/condutiva/usuarios/criar      — cria pessoa + user + perfil (senha definida pelo Gestor)
 * - POST /backend/v1/condutiva/usuarios/atualizar  — nome, e-mail, papel e/ou senha
 * - POST /backend/v1/condutiva/usuarios/status     — ativar/desativar o acesso
 * - POST /backend/v1/condutiva/usuarios/apagar     — só sem OS vinculada
 *
 * Regras:
 * - Escrita SEMPRE por hook com autorização de servidor ($app.save direto);
 *   as regras de API de users/user_profiles continuam fechadas (só o Gestor).
 * - Situação do acesso em user_profiles.status: 'pendente' | 'ativa' |
 *   'desativada' (valor novo, adicionado pela migração 1733673600106) —
 *   conta desativada NÃO loga (onRecordAuthRequest recusa) e a lista mostra
 *   "Desativado".
 * - Nunca se devolve senha; o campo só entra quando o Gestor digita um novo.
 *
 * Notas técnicas do JSVM: cada callback é autossuficiente — declarações de
 * TOPO não são visíveis dentro deles (pool de VMs), então TODOS os auxiliares
 * (inclusive papelDoRequisitante) vivem DENTRO de cada callback; Record exige
 * o objeto Collection (app.findCollectionByNameOrId), não o nome em string;
 * e.requestInfo() dá o corpo ($apis.requestInfo não existe na v0.23+); filtro
 * não aceita NOT IN.
 */

/** Pessoas + login + situação, resolvidos no servidor. */
routerAdd('GET', '/backend/v1/condutiva/usuarios/lista', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia os usuários.' })
  }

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
      const statusNormalizado =
        status === 'pendente'
          ? 'pendente'
          : status === 'ativa'
            ? 'ativa'
            : status === 'desativada'
              ? 'desativada'
              : ''
      membros.push({
        id: pessoa.id,
        nome: pessoa.getString('nome'),
        email: email || '',
        papel: pessoa.getString('perfil_login') || (perfil ? perfil.getString('role') : ''),
        tipo: pessoa.getString('tipo'),
        cidadeBase: pessoa.getString('cidade_base'),
        telefone: pessoa.getString('telefone'),
        ativo: pessoa.getBool('ativo'),
        statusAcesso: statusNormalizado,
        temAcesso:
          !!perfil &&
          (status === 'pendente' || status === 'ativa' || status === 'desativada') &&
          userId !== '',
        possuiOs: possuiOrdens(pessoa.id),
        userId: userId,
        perfilId: perfil ? perfil.id : '',
        certificacoes: certificacoes(pessoa),
      })
    }
    // Pedidos de acesso feitos pela própria pessoa (solicitar-acesso): perfil
    // pendente SEM cadastro em pessoas — entra na lista como pendente, com id
    // "perfil:<id>" para as rotas de aprovar/recusar.
    const vinculados = {}
    for (const m of membros) {
      vinculados[m.perfilId] = true
    }
    // Perfil sem pessoa vinculada NÃO some da lista: aparece com o status que
    // tem (pendente/ativa/desativada) — cadastro "pela metade" fica visível
    // ao Gestor em vez de sumir ou quebrar a listagem.
    for (const perfil of perfis) {
      if (vinculados[perfil.id]) continue
      const statusDoPerfil = perfil.getString('status')
      if (
        statusDoPerfil !== 'pendente' &&
        statusDoPerfil !== 'ativa' &&
        statusDoPerfil !== 'desativada'
      ) {
        continue
      }
      let userDoPerfil = null
      try {
        userDoPerfil = $app.findRecordById('_pb_users_auth_', perfil.getString('user'))
      } catch (_) {
        userDoPerfil = null
      }
      if (!userDoPerfil) continue
      membros.push({
        id: 'perfil:' + perfil.id,
        nome: userDoPerfil.getString('name'),
        email: userDoPerfil.getString('email'),
        papel: perfil.getString('role'),
        tipo: '',
        cidadeBase: '',
        telefone: '',
        ativo: true,
        statusAcesso: statusDoPerfil,
        temAcesso: true,
        possuiOs: false,
        userId: userDoPerfil.id,
        perfilId: perfil.id,
        certificacoes: [],
      })
    }
    return e.json(200, { membros: membros })
  } catch (erro) {
    console.error('[usuarios] lista: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Falha ao listar os usuários.' })
  }
})

/** Cria pessoa + user + user_profile com a senha definida pelo Gestor. Sem e-mail. */
routerAdd('POST', '/backend/v1/condutiva/usuarios/criar', (e) => {
  const PAPEIS = { gestor: 1, lider: 1, comercial: 1, tecnico: 1, parceiro: 1 }

  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia os usuários.' })
  }

  const corpo = e.requestInfo().body || {}
  const nome = String(corpo.nome || '').trim()
  const email = String(corpo.email || '')
    .trim()
    .toLowerCase()
  const papel = String(corpo.papel || '').trim()
  const senha = String(corpo.senha || '')
  const tipo = String(corpo.tipo || 'Interno').trim() || 'Interno'
  const cidadeBase = String(corpo.cidadeBase || '').trim()
  const telefone = String(corpo.telefone || '').trim()
  const nrs = Array.isArray(corpo.nrs) ? corpo.nrs : []

  if (!nome) return e.json(400, { error: 'Informe o nome.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return e.json(400, { error: 'Informe um e-mail válido.' })
  if (!PAPEIS[papel]) return e.json(400, { error: 'Escolha o papel do usuário.' })
  if (senha.length < 8)
    return e.json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })

  // Auxiliares locais (JSVM: nada de topo é visível dentro do callback).
  function obterOuCriarPessoa(dados) {
    let existente = null
    if (dados.email) {
      try {
        existente = $app.findFirstRecordByFilter('pessoas', 'email = {:email}', {
          email: dados.email,
        })
      } catch (_) {
        existente = null
      }
    }
    if (existente) return { registro: existente, criado: false }
    const colecaoPessoas = $app.findCollectionByNameOrId('pessoas')
    const registro = new Record(colecaoPessoas)
    registro.set('nome', dados.nome)
    registro.set('email', dados.email)
    registro.set('tipo', dados.tipo === 'Parceiro' ? 'Parceiro' : 'Interno')
    registro.set('cidade_base', dados.cidadeBase)
    registro.set('telefone', dados.telefone)
    registro.set('ativo', true)
    if (dados.papel === 'tecnico' || dados.papel === 'parceiro') {
      registro.set('perfil_login', dados.papel)
    }
    const certificacoes = []
    for (const cert of dados.nrs) {
      const nr = String((cert && (cert.nr || cert.tipo)) || '').trim()
      if (!nr) continue
      certificacoes.push({
        id: 'cert-' + certificacoes.length,
        type: nr,
        expiresAt: String((cert && (cert.validade || '')) || ''),
      })
    }
    if (certificacoes.length > 0) {
      registro.set('certificacoes', JSON.stringify(certificacoes))
    }
    $app.save(registro)
    return { registro: registro, criado: true }
  }

  function criarPerfilProprio(userAlvo, papelAlvo, pessoa) {
    // Perfil SEMPRE do próprio usuário: user, personId e pessoa DELE.
    const colecaoPerfis = $app.findCollectionByNameOrId('user_profiles')
    const registro = new Record(colecaoPerfis)
    registro.set('user', userAlvo.id)
    registro.set('role', papelAlvo)
    registro.set('status', 'ativa')
    registro.set('personId', pessoa.id)
    registro.set('pessoa', pessoa.id)
    $app.save(registro)
    return registro
  }

  function vincularProfile(userAlvo, perfilId) {
    // users.profile aponta para o perfil DELE, com conferência do que
    // realmente foi gravado — nunca o perfil de outra pessoa.
    try {
      if (userAlvo.getString('profile') !== perfilId) {
        userAlvo.set('profile', perfilId)
        $app.save(userAlvo)
      }
      const gravado = $app.findRecordById('_pb_users_auth_', userAlvo.id).getString('profile')
      if (gravado !== perfilId) {
        return 'Não foi possível vincular o perfil ao login do usuário.'
      }
    } catch (erro) {
      console.error(
        '[usuarios] criar: vínculo profile falhou: ' + String((erro && erro.message) || erro || ''),
      )
      return 'Não foi possível vincular o perfil ao login do usuário.'
    }
    return ''
  }

  let user = null
  try {
    user = $app.findAuthRecordByEmail('_pb_users_auth_', email)
  } catch (_) {
    user = null
  }
  if (user) {
    // E-mail já usado: recusa (409) só quando o cadastro existente está
    // ÍNTEGRO. Cadastro "pela metade" é COMPLETADO em vez de dar 409.
    let perfilExistente = null
    try {
      perfilExistente = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', {
        uid: user.id,
      })
    } catch (_) {
      perfilExistente = null
    }
    const cadastroIntegro =
      perfilExistente &&
      perfilExistente.getString('user') === user.id &&
      (perfilExistente.getString('personId') || perfilExistente.getString('pessoa')) &&
      perfilExistente.getString('status') !== '' &&
      user.getString('profile') === perfilExistente.id
    if (cadastroIntegro) {
      return e.json(409, { error: 'Já existe um usuário com este e-mail.' })
    }
    // Completa: pessoa + perfil PRÓPRIOS deste usuário e vínculo users.profile.
    const pessoaRes = obterOuCriarPessoa({ nome, email, papel, tipo, cidadeBase, telefone, nrs })
    const pessoaAlvo = pessoaRes.registro
    let perfilAlvo = perfilExistente
    try {
      if (perfilAlvo) {
        // Reusa o perfil existente (índice único por user) e o completa.
        perfilAlvo.set('role', papel)
        perfilAlvo.set('status', 'ativa')
        perfilAlvo.set('personId', pessoaAlvo.id)
        perfilAlvo.set('pessoa', pessoaAlvo.id)
        $app.save(perfilAlvo)
      } else {
        perfilAlvo = criarPerfilProprio(user, papel, pessoaAlvo)
      }
    } catch (erro) {
      if (pessoaRes.criado) {
        try {
          $app.delete(pessoaAlvo)
        } catch (_) {}
      }
      console.error(
        '[usuarios] completar: perfil falhou: ' + String((erro && erro.message) || erro || ''),
      )
      return e.json(400, { error: 'Não foi possível completar o perfil do usuário.' })
    }
    if (senha && senha.length >= 8) {
      user.setPassword(senha)
      user.setVerified(true)
      try {
        $app.save(user)
      } catch (_) {}
    }
    const erroVinculo = vincularProfile(user, perfilAlvo.id)
    if (erroVinculo) return e.json(500, { error: erroVinculo })
    console.log('[usuarios] cadastro completado: ' + email + ' como ' + papel)
    return e.json(200, {
      ok: true,
      pessoaId: pessoaAlvo.id,
      userId: user.id,
      perfilId: perfilAlvo.id,
    })
  }

  // 1) Pessoa (cadastro unificado) — reusa a existente pelo e-mail.
  const pessoaRes = obterOuCriarPessoa({ nome, email, papel, tipo, cidadeBase, telefone, nrs })
  const pessoa = pessoaRes.registro

  // 2) Usuário de login, com a senha que o Gestor definiu na tela.
  const colecaoUsers = $app.findCollectionByNameOrId('_pb_users_auth_')
  const novoUser = new Record(colecaoUsers)
  novoUser.setEmail(email)
  novoUser.setPassword(senha)
  novoUser.setVerified(true)
  novoUser.set('name', nome)
  try {
    $app.save(novoUser)
  } catch (erro) {
    if (pessoaRes.criado) {
      try {
        $app.delete(pessoa)
      } catch (_) {}
    }
    console.error('[usuarios] criar: user falhou: ' + String((erro && erro.message) || erro || ''))
    return e.json(400, { error: 'Não foi possível criar o acesso. Verifique os dados.' })
  }

  // 3) Perfil PRÓPRIO deste usuário (nunca de outra pessoa), já ATIVO
  //    (sem pendência, sem e-mail de confirmação).
  let perfil = null
  try {
    perfil = criarPerfilProprio(novoUser, papel, pessoa)
  } catch (erro) {
    try {
      $app.delete(novoUser)
    } catch (_) {}
    if (pessoaRes.criado) {
      try {
        $app.delete(pessoa)
      } catch (_) {}
    }
    console.error(
      '[usuarios] criar: perfil falhou: ' + String((erro && erro.message) || erro || ''),
    )
    return e.json(400, { error: 'Não foi possível criar o perfil do usuário.' })
  }

  // 4) Vínculo users.profile → perfil DELE, com conferência pós-gravação:
  //    se o vínculo não pegou, o cadastro NÃO fica pela metade em silêncio.
  const erroVinculo = vincularProfile(novoUser, perfil.id)
  if (erroVinculo) return e.json(500, { error: erroVinculo })

  console.log('[usuarios] criado: ' + email + ' como ' + papel)
  return e.json(200, {
    ok: true,
    pessoaId: pessoa.id,
    userId: novoUser.id,
    perfilId: perfil.id,
  })
})

/**
 * Atualiza nome, e-mail, papel e/ou senha — direto na tela, sem e-mail.
 * body: { pessoaId, nome?, email?, papel?, senha?, tipo?, cidadeBase?, telefone?, nrs? }
 * Pendentes de solicitar-acesso vêm como pessoaId "perfil:<id>": o Gestor
 * aprova definindo papel e senha direto na tela (sem e-mail).
 */
routerAdd('POST', '/backend/v1/condutiva/usuarios/atualizar', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia os usuários.' })
  }

  const corpo = e.requestInfo().body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  // Pendente de solicitar-acesso: aprovação define papel + senha e ATIVA —
  // direto na tela, sem e-mail.
  if (pessoaId.slice(0, 7) === 'perfil:') {
    let perfilPendente = null
    try {
      perfilPendente = $app.findRecordById('user_profiles', pessoaId.slice(7))
    } catch (_) {
      perfilPendente = null
    }
    if (!perfilPendente || perfilPendente.getString('status') !== 'pendente') {
      return e.json(404, { error: 'Pedido pendente não encontrado.' })
    }
    // Declarações AQUI, antes do uso: ficavam mais abaixo no mesmo callback
    // (TDZ) e a aprovação derrubava com 500.
    const novoPapel = String(corpo.papel || '').trim()
    const PAPEIS = { gestor: 1, lider: 1, comercial: 1, tecnico: 1, parceiro: 1 }
    const novaSenha = String(corpo.senha || '')
    if (!novoPapel || !PAPEIS[novoPapel]) return e.json(400, { error: 'Escolha o papel.' })
    if (!novaSenha || novaSenha.length < 8)
      return e.json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })
    let userPendente = null
    try {
      userPendente = $app.findRecordById('_pb_users_auth_', perfilPendente.getString('user'))
    } catch (_) {
      userPendente = null
    }
    if (!userPendente) return e.json(404, { error: 'Usuário do pedido não encontrado.' })
    userPendente.setPassword(novaSenha)
    userPendente.setVerified(true)
    try {
      $app.save(userPendente)
    } catch (erro) {
      console.error(
        '[usuarios] aprovar: senha falhou: ' + String((erro && erro.message) || erro || ''),
      )
      return e.json(400, { error: 'Não foi possível definir a senha.' })
    }
    // Cadastro em pessoas PRÓPRIO do aprovado (cria se não existir), com
    // vínculo personId/pessoa no perfil — aprovar não pode sair pela metade.
    let pessoaDoPedido = null
    const emailPedido = String(userPendente.getString('email') || '')
      .trim()
      .toLowerCase()
    if (emailPedido) {
      try {
        pessoaDoPedido = $app.findFirstRecordByFilter('pessoas', 'email = {:email}', {
          email: emailPedido,
        })
      } catch (_) {
        pessoaDoPedido = null
      }
    }
    if (!pessoaDoPedido) {
      try {
        const colecaoPessoas = $app.findCollectionByNameOrId('pessoas')
        pessoaDoPedido = new Record(colecaoPessoas)
        pessoaDoPedido.set('nome', userPendente.getString('name') || emailPedido)
        pessoaDoPedido.set('email', emailPedido)
        pessoaDoPedido.set('tipo', novoPapel === 'parceiro' ? 'Parceiro' : 'Interno')
        pessoaDoPedido.set('ativo', true)
        if (novoPapel === 'tecnico' || novoPapel === 'parceiro') {
          pessoaDoPedido.set('perfil_login', novoPapel)
        }
        $app.save(pessoaDoPedido)
      } catch (erro) {
        pessoaDoPedido = null
        console.error(
          '[usuarios] aprovar: pessoa falhou: ' + String((erro && erro.message) || erro || ''),
        )
      }
    }
    if (pessoaDoPedido) {
      perfilPendente.set('personId', pessoaDoPedido.id)
      perfilPendente.set('pessoa', pessoaDoPedido.id)
    }
    perfilPendente.set('role', novoPapel)
    perfilPendente.set('status', 'ativa')
    try {
      $app.save(perfilPendente)
    } catch (erro) {
      console.error(
        '[usuarios] aprovar: perfil falhou: ' + String((erro && erro.message) || erro || ''),
      )
      return e.json(400, { error: 'Não foi possível aprovar o pedido.' })
    }
    // users.profile aponta para o perfil DELE, nunca para o de outra pessoa.
    try {
      if (userPendente.getString('profile') !== perfilPendente.id) {
        userPendente.set('profile', perfilPendente.id)
        $app.save(userPendente)
      }
    } catch (erro) {
      console.error(
        '[usuarios] aprovar: vínculo profile falhou: ' +
          String((erro && erro.message) || erro || ''),
      )
    }
    console.log(
      '[usuarios] pedido aprovado: ' + userPendente.getString('email') + ' como ' + novoPapel,
    )
    return e.json(200, { ok: true })
  }

  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })

  // Localiza o login pelo vínculo do perfil (ou pelo e-mail, para vínculos antigos).
  let perfil = null
  try {
    perfil = $app.findFirstRecordByFilter(
      'user_profiles',
      '(personId = {:pid} || pessoa = {:pid})',
      {
        pid: pessoaId,
      },
    )
  } catch (_) {
    perfil = null
  }
  let user = null
  if (perfil) {
    try {
      user = $app.findRecordById('_pb_users_auth_', perfil.getString('user'))
    } catch (_) {
      user = null
    }
  }
  if (!user) {
    const emailAtual = pessoa.getString('email').trim().toLowerCase()
    if (emailAtual) {
      try {
        user = $app.findFirstRecordByFilter('users', 'email = {:email}', { email: emailAtual })
      } catch (_) {
        user = null
      }
      if (user) {
        try {
          perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: user.id })
        } catch (_) {
          perfil = null
        }
      }
    }
  }

  const novoEmail = String(corpo.email || '')
    .trim()
    .toLowerCase()
  if (novoEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novoEmail)) {
    return e.json(400, { error: 'Informe um e-mail válido.' })
  }
  // Fluxo principal: mesmas validações do ramo "perfil:" (declarações locais —
  // o ramo "perfil:" tem as dele dentro do próprio bloco).
  const novoPapel = String(corpo.papel || '').trim()
  const PAPEIS = { gestor: 1, lider: 1, comercial: 1, tecnico: 1, parceiro: 1 }
  const novaSenha = String(corpo.senha || '')
  if (novoPapel && !PAPEIS[novoPapel]) {
    return e.json(400, { error: 'Papel inválido.' })
  }
  if (novaSenha && novaSenha.length < 8) {
    return e.json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })
  }
  const novoNome = String(corpo.nome || '').trim()

  // Impede deixar o sistema sem nenhum gestor ativo.
  if (novoPapel && novoPapel !== 'gestor' && perfil && perfil.getString('role') === 'gestor') {
    let outrosGestores = 0
    try {
      outrosGestores =
        $app.countRecords('user_profiles', "role = 'gestor' && status != 'desativada'") - 1
    } catch (_) {
      outrosGestores = 1 // em caso de falha na contagem, não bloqueia
    }
    if (outrosGestores < 1) {
      return e.json(409, { error: 'O sistema precisa de pelo menos um Gestor ativo.' })
    }
  }

  // 1) Pessoa: nome, e-mail, tipo, cidade, telefone e NRs.
  if (novoNome) pessoa.set('nome', novoNome)
  if (novoEmail) pessoa.set('email', novoEmail)
  const tipo = String(corpo.tipo || '').trim()
  if (tipo) pessoa.set('tipo', tipo === 'Parceiro' ? 'Parceiro' : 'Interno')
  if (corpo.cidadeBase !== undefined)
    pessoa.set('cidade_base', String(corpo.cidadeBase || '').trim())
  if (corpo.telefone !== undefined) pessoa.set('telefone', String(corpo.telefone || '').trim())
  if (Array.isArray(corpo.nrs)) {
    const certificacoes = []
    for (const cert of corpo.nrs) {
      const nr = String((cert && (cert.nr || cert.tipo)) || '').trim()
      if (!nr) continue
      certificacoes.push({
        id: 'cert-' + certificacoes.length,
        type: nr,
        expiresAt: String((cert && (cert.validade || '')) || ''),
      })
    }
    pessoa.set('certificacoes', certificacoes.length > 0 ? JSON.stringify(certificacoes) : '')
  }
  if (novoPapel && (novoPapel === 'tecnico' || novoPapel === 'parceiro')) {
    pessoa.set('perfil_login', novoPapel)
  }
  try {
    $app.save(pessoa)
  } catch (erro) {
    console.error(
      '[usuarios] atualizar: pessoa falhou: ' + String((erro && erro.message) || erro || ''),
    )
    return e.json(400, { error: 'Não foi possível salvar o cadastro.' })
  }

  // 2) Login: e-mail, nome e senha — sem enviar qualquer e-mail.
  if (user) {
    let mudou = false
    if (novoEmail) {
      user.setEmail(novoEmail)
      mudou = true
    }
    if (novoNome) {
      user.set('name', novoNome)
      mudou = true
    }
    if (novaSenha) {
      user.setPassword(novaSenha)
      mudou = true
    }
    if (mudou) {
      try {
        $app.save(user)
        console.log('[usuarios] atualizado login: ' + (novoEmail || user.getString('email')))
      } catch (erro) {
        console.error(
          '[usuarios] atualizar: login falhou: ' + String((erro && erro.message) || erro || ''),
        )
        return e.json(400, {
          error:
            'O cadastro foi salvo, mas o login não: ' +
            (String((erro && erro.message) || '').includes('email')
              ? 'este e-mail já está em uso por outro usuário.'
              : 'verifique os dados do acesso.'),
        })
      }
    }
  }

  // 3) Papel no perfil do usuário.
  if (novoPapel && perfil) {
    perfil.set('role', novoPapel)
    try {
      $app.save(perfil)
    } catch (erro) {
      console.error(
        '[usuarios] atualizar: papel falhou: ' + String((erro && erro.message) || erro || ''),
      )
      return e.json(400, { error: 'Não foi possível alterar o papel do usuário.' })
    }
  }

  return e.json(200, { ok: true })
})

/**
 * Ativa/desativa o ACESSO: user_profiles.status = 'ativa' | 'desativada'.
 * Conta desativada não loga (onRecordAuthRequest recusa) e some dos filtros
 * "ativos". O cadastro (pessoas) continua como está.
 * body: { pessoaId, desativar }
 */
routerAdd('POST', '/backend/v1/condutiva/usuarios/status', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia os usuários.' })
  }

  const corpo = e.requestInfo().body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  const desativar = !!corpo.desativar
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let perfil = null
  try {
    perfil = $app.findFirstRecordByFilter(
      'user_profiles',
      '(personId = {:pid} || pessoa = {:pid})',
      {
        pid: pessoaId,
      },
    )
  } catch (_) {
    perfil = null
  }
  if (!perfil) return e.json(404, { error: 'Esta pessoa não tem acesso ao sistema.' })

  // Impede desativar o último gestor ativo.
  if (
    desativar &&
    perfil.getString('role') === 'gestor' &&
    perfil.getString('status') === 'ativa'
  ) {
    let outros = 0
    try {
      outros = $app.countRecords('user_profiles', "role = 'gestor' && status = 'ativa'") - 1
    } catch (_) {
      outros = 1
    }
    if (outros < 1) {
      return e.json(409, { error: 'Não é possível desativar o último Gestor ativo do sistema.' })
    }
  }

  perfil.set('status', desativar ? 'desativada' : 'ativa')
  try {
    $app.save(perfil)
  } catch (erro) {
    console.error('[usuarios] status falhou: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Não foi possível alterar o status do acesso.' })
  }

  console.log('[usuarios] acesso ' + (desativar ? 'desativado' : 'reativado') + ': ' + pessoaId)
  return e.json(200, { ok: true, status: perfil.getString('status') })
})

/** Apaga a pessoa + o acesso — só quando não há OS vinculada (checado aqui). */
routerAdd('POST', '/backend/v1/condutiva/usuarios/apagar', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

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

  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor gerencia os usuários.' })
  }

  const corpo = e.requestInfo().body || {}
  const pessoaId = String(corpo.pessoaId || '').trim()
  if (!pessoaId) return e.json(400, { error: 'Pessoa não informada.' })

  let pessoa = null
  try {
    pessoa = $app.findRecordById('pessoas', pessoaId)
  } catch (_) {
    pessoa = null
  }
  // Pendente de solicitar-acesso (id "perfil:<id>"): recusa remove o acesso.
  if (pessoaId.slice(0, 7) === 'perfil:') {
    let perfilPendente = null
    try {
      perfilPendente = $app.findRecordById('user_profiles', pessoaId.slice(7))
    } catch (_) {
      perfilPendente = null
    }
    if (!perfilPendente) return e.json(404, { error: 'Pedido pendente não encontrado.' })
    try {
      $app.delete(perfilPendente)
    } catch (erro) {
      return e.json(500, {
        error: 'Não foi possível recusar: ' + String((erro && erro.message) || erro || ''),
      })
    }
    console.log('[usuarios] pedido pendente recusado: ' + pessoaId)
    return e.json(200, { ok: true })
  }

  if (!pessoa) return e.json(404, { error: 'Pessoa não encontrada.' })

  if (possuiOrdens(pessoaId)) {
    return e.json(409, {
      error: 'Esta pessoa tem OS vinculada. Em vez de apagar, use Desativar.',
      podeDesativar: true,
    })
  }

  // Remove o acesso (perfil + usuário) junto com o cadastro.
  let perfil = null
  try {
    perfil = $app.findFirstRecordByFilter(
      'user_profiles',
      '(personId = {:pid} || pessoa = {:pid})',
      {
        pid: pessoaId,
      },
    )
  } catch (_) {
    perfil = null
  }
  let user = null
  if (perfil) {
    try {
      user = $app.findRecordById('_pb_users_auth_', perfil.getString('user'))
    } catch (_) {
      user = null
    }
  }
  if (perfil) {
    try {
      $app.delete(perfil)
    } catch (erro) {
      console.error(
        '[usuarios] apagar: perfil não removido: ' + String((erro && erro.message) || erro || ''),
      )
    }
  }
  if (user) {
    try {
      $app.delete(user)
      console.log('[usuarios] apagar: usuário removido: ' + user.getString('email'))
    } catch (erro) {
      console.error(
        '[usuarios] apagar: usuário não removido: ' + String((erro && erro.message) || erro || ''),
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
  console.log('[usuarios] pessoa apagada: ' + pessoaId)
  return e.json(200, { ok: true })
})

/**
 * Bloqueio de login NO SERVIDOR (além do 'pendente' já coberto por
 * solicitar_acesso.pb.js): conta com status 'desativada' NÃO loga.
 * Nota do JSVM: este callback não pode declarar helpers de topo.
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
    if (perfis.length > 0) {
      const status = perfis[0].getString('status')
      if (status === 'pendente') {
        throw new BadRequestError('Conta pendente de aprovação pelo Gestor.')
      }
      if (status === 'desativada') {
        throw new BadRequestError('Conta desativada pelo Gestor.')
      }
    }
    // users.profile tem que apontar para um perfil DELE. Apontando para o
    // perfil de OUTRA pessoa (cadastro pela metade), bloqueia o login: sem
    // isso o usuário herdaria o papel e as permissões alheias.
    const profileVinculado = e.record.getString('profile')
    if (profileVinculado && (perfis.length === 0 || perfis[0].id !== profileVinculado)) {
      throw new BadRequestError(
        'Cadastro incompleto: peça ao Gestor para concluir o seu acesso na tela de Usuários.',
      )
    }
  }
  e.next()
})
