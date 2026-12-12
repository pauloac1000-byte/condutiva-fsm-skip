/// <reference path="../pb_data/types.d.ts" />
/**
 * Solicitação de acesso (conta nasce Pendente).
 *
 * - user_profiles ganha o campo de texto `status` com valores
 *   "pendente" | "ativa" (e também `empresa`, opcional, vindo do pedido).
 * - Todo perfil EXISTENTE vira "ativa" (backfill) — os 6 usuários atuais
 *   continuam entrando exatamente como hoje.
 * - A criação da conta em si é feita pelo hook de servidor
 *   /backend/v1/condutiva/solicitar-acesso (autorização elevada), que grava
 *   o perfil com status "pendente"; nenhuma regra de API muda aqui.
 */
migrate(
  (app) => {
    const profiles = app.findCollectionByNameOrId('user_profiles')

    if (!profiles.fields.getByName('status')) {
      profiles.fields.add(
        new SelectField({
          name: 'status',
          maxSelect: 1,
          values: ['pendente', 'ativa'],
        }),
      )
    }
    if (!profiles.fields.getByName('empresa')) {
      profiles.fields.add(new TextField({ name: 'empresa', max: 150 }))
    }

    app.save(profiles)

    // Backfill: quem já tem conta no sistema é ativo (o hook de solicitação
    // grava explicitamente "pendente" — nenhum fluxo atual muda por omissão).
    app
      .db()
      .newQuery("UPDATE user_profiles SET status = 'ativa' WHERE status IS NULL OR status = ''")
      .execute()
  },
  (app) => {
    const profiles = app.findCollectionByNameOrId('user_profiles')
    if (profiles.fields.getByName('empresa')) {
      profiles.fields.removeByName('empresa')
    }
    if (profiles.fields.getByName('status')) {
      profiles.fields.removeByName('status')
    }
    app.save(profiles)
  },
)
