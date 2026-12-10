/// <reference path="../pb_data/types.d.ts" />
/**
 * Correção de precedência nas regras da 1733673600008.
 *
 * No filtro do PocketBase && tem precedência sobre ||, e a regra gravada
 * `(role = 'tecnico' || role = 'parceiro' && pessoa != '' && pessoa = tecnico)`
 * lia como "técnico vê tudo OU parceiro vê as suas" — o técnico enxergaria
 * TODAS as OS. Aqui o grupo de perfil vai entre parênteses explícitos:
 *
 *   autenticado && (perfil fora de técnico/parceiro
 *                   || (técnico/parceiro && tem pessoa && OS atribuída a ele))
 *
 * Coleções: ordens_servico e os related reads da OS (ordem_entregaveis,
 * ordem_aceites, estoque_movimentacoes, ofertas_parceiro).
 */
migrate(
  (app) => {
    const roleTecnico = "@request.auth.profile.role = 'tecnico'"
    const roleParceiro = "@request.auth.profile.role = 'parceiro'"
    const foraDoRecorte =
      "@request.auth.profile.role != 'tecnico' && @request.auth.profile.role != 'parceiro'"
    const temPessoa = "@request.auth.profile.pessoa.id != ''"
    const propria = roleTecnico + ' || ' + roleParceiro

    const ruleOrdens =
      "@request.auth.id != '' && ((" +
      foraDoRecorte +
      ') || ((' +
      propria +
      ') && ' +
      temPessoa +
      ' && @request.auth.profile.pessoa.id = tecnico))'

    const ruleRelacionadas =
      "@request.auth.id != '' && ((" +
      foraDoRecorte +
      ') || ((' +
      propria +
      ') && ' +
      temPessoa +
      ' && @request.auth.profile.pessoa.id = ordem.tecnico.id))'

    const applyRules = (name, rule) => {
      const col = app.findCollectionByNameOrId(name)
      col.listRule = rule
      col.viewRule = rule
      app.save(col)
    }

    applyRules('ordens_servico', ruleOrdens)
    applyRules('ordem_entregaveis', ruleRelacionadas)
    applyRules('ordem_aceites', ruleRelacionadas)
    applyRules('estoque_movimentacoes', ruleRelacionadas)
    applyRules('ofertas_parceiro', ruleRelacionadas)
  },
  (app) => {
    // Rollback: regras da 1733673600008 (com o defeito de precedência).
    const rule = "@request.auth.id != ''"
    ;[
      'ordens_servico',
      'ordem_entregaveis',
      'ordem_aceites',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ].forEach((name) => {
      try {
        const col = app.findCollectionByNameOrId(name)
        col.listRule = rule
        col.viewRule = rule
        app.save(col)
      } catch (_) {}
    })
  },
)
