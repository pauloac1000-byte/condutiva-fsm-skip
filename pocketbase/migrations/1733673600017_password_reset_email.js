/// <reference path="../pb_data/types.d.ts" />
/**
 * Redefinição de senha por link no e-mail (coleção "users").
 *
 * - O link do e-mail aponta para a tela do app /redefinir-senha?token=...
 *   (e não para a página padrão do PocketBase).
 * - O token de redefinição fica com a validade padrão do PocketBase: 1800 s (30 min).
 *   Não alteramos a duração aqui; só o texto do e-mail.
 * - Regras de permissão da coleção não são alteradas.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    const appUrl = (
      $os.getenv('APP_PUBLIC_URL') || 'https://condutiva-servicos-fsm.goskip.app'
    ).replace(/\/+$/, '')

    users.resetPasswordTemplate = {
      subject: 'Redefinição de senha — Condutiva FSM',
      body:
        '<p>Olá,</p>' +
        '<p>Recebemos um pedido para redefinir a senha da sua conta no Condutiva FSM.</p>' +
        '<p><a href="' +
        appUrl +
        '/redefinir-senha?token={TOKEN}">Criar nova senha</a></p>' +
        '<p>Este link é válido por 30 minutos. Se você não pediu a redefinição, ignore este e-mail.</p>' +
        '<p>Condutiva FSM</p>',
    }

    app.save(users)
  },
  (app) => {
    // Rollback: o template volta ao padrão do PocketBase (sem alterar as regras).
    const users = app.findCollectionByNameOrId('users')
    users.resetPasswordTemplate = {
      subject: 'Reset your {APP_NAME} password',
      body:
        '<p>Hello,</p>' +
        '<p>Click on the button below to reset your password.</p>' +
        '<p><a class="btn" href="{APP_URL}/_/#/auth/confirm-password-reset/{TOKEN}">Reset password</a></p>' +
        '<p><i>If you did not request the reset, you can ignore this email.</i></p>' +
        '<p>Thanks,<br/>{APP_NAME} team</p>',
    }
    app.save(users)
  },
)
