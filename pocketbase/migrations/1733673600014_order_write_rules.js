/// <reference path="../pb_data/types.d.ts" />
/**
 * Escrita em ordens_servico por perfil — NO SERVIDOR (regras de API).
 *
 * Estado anterior (1733673600007/09/13): create e update eram
 * "@request.auth.id != ''" — qualquer autenticado criava/alterava qualquer OS.
 *
 * Regras novas:
 *   - create: Gestor, Líder e Comercial (roles 'gestor', 'lider', 'comercial'
 *     do user_profiles — ver 1733673600000).
 *   - update: (gestor || lider || comercial) em qualquer OS, OU técnico/
 *     parceiro APENAS na OS atribuída a ele — o MESMO filtro da listagem da
 *     v0.0.107 (user_profiles → pessoa → ordens_servico.tecnico).
 *   - Técnico/Parceiro não podem alterar valor, cliente nem técnico atribuído:
 *     @request.body.<campo>:changed = false dentro do ramo técnico/parceiro da
 *     regra de update (equivale a "ausente OU reenviado idêntico" — qualquer
 *     mudança falha a regra e o update volta 400 sem tocar a OS; limpar o
 *     campo conta como mudança e também é recusado). Padrão já usado na
 *     migração 1733673600013 para proteger users.profile.
 *     O valor monetário é `valor` (ordens_servico não tem campo de custo;
 *     custo de mão de obra/km vive em pessoas — fora do escopo).
 *
 * intocado: o hook leader_order_costs.pb.js (recorte financeiro do Líder na
 * leitura — não interfere na escrita). List/view de ordens_servico e das
 * coleções relacionadas ficam exatamente como a v0.0.107 deixou.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ordens_servico')

    const role = (r) => '@request.auth.profile.role = "' + r + '"'
    const ehGestao =
      '(' + role('gestor') + ' || ' + role('lider') + ' || ' + role('comercial') + ')'
    const autenticado = '@request.auth.id != ""'

    // ── create: só Gestor/Líder/Comercial ─────────────────────────────────
    col.createRule = autenticado + ' && ' + ehGestao

    // ── update: gestão em todas; técnico/parceiro só na sua, sem tocar
    //    valor/cliente/técnico ──────────────────────────────────────────────
    col.updateRule =
      autenticado +
      ' && (' +
      ehGestao +
      ' || ((' +
      role('tecnico') +
      ' || ' +
      role('parceiro') +
      ') && @request.auth.profile.pessoa.id != "" && @request.auth.profile.pessoa.id = tecnico' +
      ' && @request.body.valor:changed = false' +
      ' && @request.body.cliente:changed = false' +
      ' && @request.body.tecnico:changed = false))'

    app.save(col)
  },
  (app) => {
    // Rollback: restaura o estado da v0.0.107/13 (autenticado escreve).
    const col = app.findCollectionByNameOrId('ordens_servico')
    col.createRule = '@request.auth.id != ""'
    col.updateRule = '@request.auth.id != ""'
    app.save(col)
  },
)
