/// <reference path="../pb_data/types.d.ts" />
/**
 * Unificação pessoa ↔ usuário (um cadastro só).
 *
 * - Para cada user_profiles sem vínculo com pessoas, procura a pessoa pelo
 *   E-MAIL do usuário e vincula (perfil.pessoa + perfil.personId).
 * - Se não existir pessoa com esse e-mail, CRIA a pessoa a partir do usuário
 *   (nome, e-mail, tipo pelo perfil) — nada é duplicado.
 * - Idempotente: só age em perfis sem pessoa; reexecutar não recria nada.
 *
 * Campos usados (já existem): user_profiles.pessoa (relation), user_profiles.personId
 * (text), pessoas.email (índice único), pessoas.tipo, pessoas.ativo.
 */
migrate(
  (app) => {
    const perfis = app.findRecordsByFilter('user_profiles', '', '', 0, 0)
    const pessoasCol = app.findCollectionByNameOrId('pessoas')

    for (const perfil of perfis) {
      if (perfil.getString('pessoa') !== '') continue

      let user = null
      const userId = perfil.getString('user')
      try {
        user = app.findRecordById('_pb_users_auth_', userId)
      } catch (_) {
        user = null
      }
      const email = user ? user.getString('email').trim().toLowerCase() : ''

      let pessoa = null
      if (email) {
        try {
          pessoa = app.findFirstRecordByFilter('pessoas', "email = '" + email + "'")
        } catch (_) {
          pessoa = null
        }
      }

      if (!pessoa) {
        const role = perfil.getString('role')
        pessoa = new Record(pessoasCol)
        pessoa.set('nome', user ? user.getString('name') || email : 'Pessoa sem e-mail')
        pessoa.set('email', email)
        pessoa.set('tipo', role === 'parceiro' ? 'Parceiro' : 'Interno')
        pessoa.set('ativo', true)
        app.save(pessoa)
        console.log(
          '[unificacao] pessoa criada para ' + email + ' (perfil ' + role + '): ' + pessoa.id,
        )
      }

      perfil.set('pessoa', pessoa.id)
      perfil.set('personId', pessoa.id)
      app.save(perfil)
      console.log('[unificacao] usuario ' + (email || userId) + ' vinculado à pessoa ' + pessoa.id)
    }
  },
  (app) => {
    // Rollback: os vínculos são dados reais do cadastro; nada a desfazer.
  },
)
