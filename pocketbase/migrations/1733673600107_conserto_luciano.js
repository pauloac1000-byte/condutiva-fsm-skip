/// <reference path="../pb_data/types.d.ts" />
/**
 * Conserto do cadastro pela metade de luciano@condutiva.com.br.
 *
 * Estado antes: users(z8yljq0w8r8z70t) existia, mas apontava profile para o
 * perfil do Paulo (9y235s9zae8dpvb) — sem pessoa própria e sem user_profile.
 * Idempotente: só age quando o cadastro do Luciano segue incompleto.
 */
migrate(
  (app) => {
    const EMAIL = 'luciano@condutiva.com.br'
    const PERFIL_DO_PAULO = '9y235s9zae8dpvb'

    let user = null
    try {
      user = app.findAuthRecordByEmail('_pb_users_auth_', EMAIL)
    } catch (_) {
      user = null
    }
    if (!user) return // nada a consertar (usuário removido)

    // Se já existe um perfil DELE íntegro e vinculado, nada a fazer.
    let perfilDele = null
    try {
      perfilDele = app.findFirstRecordByFilter('user_profiles', "user = '" + user.id + "'", {})
    } catch (_) {
      perfilDele = null
    }
    if (
      perfilDele &&
      (perfilDele.getString('personId') || perfilDele.getString('pessoa')) &&
      user.getString('profile') === perfilDele.id
    ) {
      return
    }

    // 1) Pessoa própria (reusa se já existir pelo e-mail).
    let pessoa = null
    try {
      pessoa = app.findFirstRecordByFilter('pessoas', 'email = {:email}', { email: EMAIL })
    } catch (_) {
      pessoa = null
    }
    if (!pessoa) {
      const colecaoPessoas = app.findCollectionByNameOrId('pessoas')
      pessoa = new Record(colecaoPessoas)
      pessoa.set('nome', 'Luciano')
      pessoa.set('email', EMAIL)
      pessoa.set('tipo', 'Interno')
      pessoa.set('ativo', true)
      pessoa.set('perfil_login', 'tecnico')
      app.save(pessoa)
    }

    // 2) Papel padrão 'tecnico' (o Gestor troca depois na tela de Usuários).
    let papel = 'tecnico'
    if (perfilDele && perfilDele.getString('role')) {
      papel = perfilDele.getString('role')
    }

    // 3) Perfil DELE: cria ou completa o existente (índice único por user).
    if (!perfilDele) {
      const colecaoPerfis = app.findCollectionByNameOrId('user_profiles')
      perfilDele = new Record(colecaoPerfis)
      perfilDele.set('user', user.id)
      perfilDele.set('status', 'ativa')
    }
    perfilDele.set('role', papel)
    perfilDele.set('personId', pessoa.id)
    perfilDele.set('pessoa', pessoa.id)
    app.save(perfilDele)

    // 4) users.profile → o perfil DELE, nunca mais o do Paulo. Se o vínculo
    //    antigo apontava para o perfil de outro usuário, limpa antes de gravar.
    if (user.getString('profile') !== perfilDele.id) {
      user.set('profile', perfilDele.id)
      app.save(user)
    }

    // 5) Conferência pós-gravação: o vínculo tem que estar no perfil DELE.
    const conferido = app.findRecordById('_pb_users_auth_', user.id).getString('profile')
    if (conferido !== perfilDele.id) {
      throw new Error(
        'Falha ao vincular o perfil de luciano@condutiva.com.br (users.profile não gravou o perfil dele).',
      )
    }

    console.log('[mig] luciano@condutiva.com.br: cadastro completado (pessoa + perfil próprio)')
  },
  (app) => {
    // Down: remove o que a migração criou, só se ainda estiver como ela deixou.
    let user = null
    try {
      user = app.findAuthRecordByEmail('_pb_users_auth_', 'luciano@condutiva.com.br')
    } catch (_) {
      user = null
    }
    if (!user) return
    let perfil = null
    try {
      perfil = app.findFirstRecordByFilter('user_profiles', "user = '" + user.id + "'", {})
    } catch (_) {
      perfil = null
    }
    if (
      perfil &&
      perfil.getString('role') === 'tecnico' &&
      user.getString('profile') === perfil.id
    ) {
      try {
        const pessoaId = perfil.getString('personId') || perfil.getString('pessoa')
        app.delete(perfil)
        user.set('profile', '')
        app.save(user)
        if (pessoaId) {
          try {
            const pessoa = app.findRecordById('pessoas', pessoaId)
            if (pessoa.getString('email') === 'luciano@condutiva.com.br') {
              app.delete(pessoa)
            }
          } catch (_) {}
        }
      } catch (_) {}
    }
  },
)
