/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 1733673600106 — valor "desativada" no status do acesso.
 *
 * O módulo Usuários desativa o login marcando user_profiles.status =
 * "desativada" (e o hook de autenticação recusa esse status no login), mas o
 * select do campo só tinha "pendente | ativa" — qualquer gravação do novo
 * valor quebraria. Idempotente: se o valor já existe, nada muda.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('user_profiles')
    const campo = col.fields.getByName('status')
    if (!campo) {
      throw new Error('Campo status não encontrado em user_profiles.')
    }
    const values = campo.values ? campo.values.map((v) => String(v)) : []
    if (values.indexOf('desativada') === -1) {
      values.push('desativada')
      campo.values = values
      app.save(col)
      console.log('[mig 0106] valor "desativada" adicionado a user_profiles.status')
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('user_profiles')
      const campo = col.fields.getByName('status')
      if (campo && campo.values) {
        const values = campo.values.map((v) => String(v)).filter((v) => v !== 'desativada')
        campo.values = values
        app.save(col)
      }
    } catch (_) {}
  },
)
