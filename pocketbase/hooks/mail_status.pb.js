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

/**
 * Teste de envio real: manda um e-mail de teste pelo cliente de e-mail do
 * próprio PocketBase (mesma configuração SMTP do painel) e devolve o resultado.
 * Não recebe parâmetros e não registra credenciais.
 */
routerAdd('GET', '/backend/v1/condutiva/mail-test', (e) => {
  const settings = $app.settings()
  const sender = (settings.meta && settings.meta.senderAddress) || ''
  const senderName = (settings.meta && settings.meta.senderName) || 'Condutiva FSM'

  try {
    $app.newMailClient().send({
      from: { address: sender, name: senderName },
      to: [{ address: 'paulo@condutiva.com.br' }],
      subject: 'Teste de e-mail — Condutiva FSM',
      text:
        'Olá,\n\n' +
        'Este é um e-mail de teste do sistema Condutiva FSM. ' +
        'Se você recebeu esta mensagem, o envio de e-mails pelo SMTP está funcionando.\n\n' +
        'Condutiva FSM',
    })
    return e.json(200, { ok: true })
  } catch (err) {
    const mensagem = String((err && err.message) || err || 'Falha desconhecida ao enviar').slice(
      0,
      300,
    )
    return e.json(200, { ok: false, erro: mensagem })
  }
})
