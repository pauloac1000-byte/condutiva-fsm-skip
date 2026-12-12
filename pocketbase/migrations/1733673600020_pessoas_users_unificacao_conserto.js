/// <reference path="../pb_data/types.d.ts" />
/**
 * Unificação pessoa ↔ usuário (um cadastro só) — cópia consertada.
 *
 * A rodada anterior escreveu a unificação em 1733673600018_pessoas_users_
 * unificacao.js (número que COLIDIA com acesso_pendente e com um trecho
 * corrompido na linha 56); a v0.0.133 aplicou a versão consertada no backend
 * como 1733673600019 (applied). Este 0020 carrega a MESMA lógica, corrigida,
 * para que qualquer cópia nova do projeto replique a unificação — aqui ela é
 * no-op: todos os perfis já têm vínculo.
 *
 * - Para cada user_profiles sem vínculo com pessoas, procura a pessoa pelo
 *   E-MAIL do usuário e vincula (perfil.pessoa + perfil.personId).
 * - Se não existir pessoa com esse e-mail, CRIA a pessoa a partir do usuário
 *   (nome, e-mail, tipo pelo perfil) — nada é duplicado.
 * - Idempotente: só age em perfis sem pessoa; reexecutar não recria nada.
 *
 * Esquema real conferido (2026-12-12): user_profiles já tem pessoa (relation
 * → pessoas), personId (text) e status (select pendente|ativa); pessoas já
 * tem email (índice único), cidade_base, certificacoes e perfil_login —
 * nenhum campo é recriado aqui, só registros vinculados.
 */
migrate(
  (app) => {
    const perfis = app.findRecordsByFilter('user_profiles', '', '', 0, 0)
    const pessoasCol = app.findCollectionByNameOrId('pessoas')

    let criadas = 0
    let vinculadas = 0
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
        criadas++
        console.log(
          '[unificacao 0020] pessoa criada para ' + email + ' (perfil ' + role + '): ' + pessoa.id,
        )
      }

      perfil.set('pessoa', pessoa.id)
      perfil.set('personId', pessoa.id)
      app.save(perfil)
      vinculadas++
      console.log(
        '[unificacao 0020] usuario ' + (email || userId) + ' vinculado a pessoa ' + pessoa.id,
      )
    }
    console.log(
      '[unificacao 0020] fim: ' + criadas + ' pessoas criadas, ' + vinculadas + ' vinculados',
    )
  },
  (app) => {
    // Rollback: os vínculos são dados reais do cadastro; nada a desfazer.
  },
)
