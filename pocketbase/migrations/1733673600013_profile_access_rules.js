migrate(
  (app) => {
    const GESTOR = '@request.auth.profile.role = "gestor"'

    // user_profiles: só o Gestor cria, altera ou exclui vínculos de perfil.
    // list/view permanecem como estão (o app lê o próprio perfil).
    const profiles = app.findCollectionByNameOrId('user_profiles')
    profiles.createRule = GESTOR
    profiles.updateRule = GESTOR
    profiles.deleteRule = GESTOR
    app.save(profiles)

    // users: sem cadastro público; criar e excluir só Gestor.
    // Atualizar: o próprio usuário altera nome/senha, nunca o vínculo `profile`;
    // o Gestor altera tudo.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.createRule = GESTOR
    users.updateRule =
      '(id = @request.auth.id && @request.body.profile:changed = false) || @request.auth.profile.role = "gestor"'
    users.deleteRule = GESTOR
    app.save(users)
  },
  (app) => {
    const profiles = app.findCollectionByNameOrId('user_profiles')
    profiles.createRule = ''
    profiles.updateRule = ''
    profiles.deleteRule = ''
    app.save(profiles)

    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.createRule = ''
    users.updateRule = 'id = @request.auth.id'
    users.deleteRule = 'id = @request.auth.id'
    app.save(users)
  },
)
