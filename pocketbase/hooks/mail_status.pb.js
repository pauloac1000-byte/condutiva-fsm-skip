/**
 * Hook: estado do envio de e-mail (SMTP) exposto ao frontend.
 *
 * O PocketBase responde 204 ao "esqueci minha senha" mesmo sem SMTP
 * configurado (com sendmail local, o e-mail simplesmente não chega). Para a
 * tela de login não fingir sucesso, este hook informa se o envio está de fato
 * configurado (SMTP habilitado OU sendmail ativo no servidor).
 */

routerAdd('GET', '/backend/v1/condutiva/mail-status', (e) => {
  const settings = $app.settings()
  const smtp = settings.smtp || {}
  // Só afirmamos que o e-mail sai com SMTP explicitamente habilitado e com
  // servidor configurado; sem isso, o PocketBase tentaria o `sendmail` local,
  // que não garante entrega — e o app NÃO deve fingir sucesso.
  const smtpConfigured = Boolean(smtp.enabled && smtp.host)

  return e.json(200, {
    emailConfigured: smtpConfigured,
    smtpEnabled: smtpConfigured,
  })
})
