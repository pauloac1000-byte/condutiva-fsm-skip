migrate(
  (app) => {
    const SENHA = 'condutiva01'
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    const profiles = app.findCollectionByNameOrId('user_profiles')

    // 1) Redefine a senha apenas quando ela ainda não confere (idempotente).
    const existentes = [
      'gestor@condutiva.com.br',
      'lider@condutiva.com.br',
      'comercial@condutiva.com.br',
      'carlos@condutiva.com.br',
      'bruno@eletropar.com.br',
    ]
    existentes.forEach((email) => {
      const user = app.findAuthRecordByEmail('_pb_users_auth_', email)
      if (!user.validatePassword(SENHA)) {
        user.setPassword(SENHA)
        app.save(user)
      }
    })

    // 2) Usuário Paulo (Gestor): cria se faltar, com perfil próprio.
    let paulo
    try {
      paulo = app.findAuthRecordByEmail('_pb_users_auth_', 'paulo@condutiva.com.br')
    } catch (_) {
      paulo = new Record(users)
      paulo.setEmail('paulo@condutiva.com.br')
      paulo.setVerified(true)
      paulo.set('name', 'Paulo')
      paulo.setPassword(SENHA)
      app.save(paulo)
    }
    if (!paulo.validatePassword(SENHA)) {
      paulo.setPassword(SENHA)
      app.save(paulo)
    }

    // 3) Perfil próprio de Paulo (role gestor), sem reaproveitar o de Rafael.
    const meusPerfis = app.findRecordsByFilter(
      'user_profiles',
      "user = '" + paulo.id + "'",
      '',
      1,
      0,
    )
    let perfil
    if (meusPerfis.length > 0) {
      perfil = meusPerfis[0]
    } else {
      perfil = new Record(profiles)
      perfil.set('user', paulo.id)
      perfil.set('role', 'gestor')
      app.save(perfil)
    }
    if (paulo.getString('profile') !== perfil.id) {
      paulo.set('profile', perfil.id)
      app.save(paulo)
    }
  },
  (app) => {
    // Senhas não são revertidas (não são recuperáveis). O usuário Paulo é mantido.
  },
)
