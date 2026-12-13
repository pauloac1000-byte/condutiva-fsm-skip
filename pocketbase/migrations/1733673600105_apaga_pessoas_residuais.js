/**
 * 1733673600105 — Apaga os 5 registros residuais de pessoas que sobraram da
 * limpeza dos dados de demonstração (mig 1733673600104):
 *   - ygnvyvklozctkhb — Carlos Mendes (seed_ref tec-01)
 *   - rdx4kmdjtbotjbg — Marina Costa (seed_ref tec-08)
 *   - 098gzf0lgg5d5x1 — Bruno Rocha (seed_ref tec-06)
 *   - ngwv09hs39ttg8b — Rafael Duarte (casca órfã, user gestor@ removido)
 *   - m27ddlyr5a8vgw3 — Camila Ferraz (casca órfã, user comercial@ removido)
 * Mantém somente ue53vfwp0n7c6ce (Paulo, casca do user real ctd8uc8t6zx99ph).
 * Idempotente: cada id é apagado só se ainda existir.
 */
migrate(
  (app) => {
    const idsParaApagar = [
      'ygnvyvklozctkhb',
      'rdx4kmdjtbotjbg',
      '098gzf0lgg5d5x1',
      'ngwv09hs39ttg8b',
      'm27ddlyr5a8vgw3',
    ]

    for (const id of idsParaApagar) {
      try {
        const record = app.findRecordById('pessoas', id)
        app.delete(record)
        console.log('1733673600105: apagado pessoas ' + id)
      } catch (_) {
        // já não existe — idempotente, segue
        console.log('1733673600105: pessoas ' + id + ' já ausente, ignorado')
      }
    }
  },
  (app) => {
    // down: não recria dados de demonstração (intencional)
  },
)
