/// <reference path="../pb_data/types.d.ts" />
/**
 * Fechamento no SERVIDOR de quem cria e altera os cadastros (regras de API).
 *
 * Estado anterior (1733673600007/09): create e update eram
 * "@request.auth.id != ''" — qualquer autenticado criava/alterava qualquer
 * cadastro. Delete já é superusuário (null) e NÃO é mexido.
 *
 * Regras novas:
 *   - clientes, plantas, ativos, contratos, tipos_servico: create e update
 *     só Gestor, Líder Técnico ou Comercial.
 *   - pessoas, pecas, estoque_saldos: create e update só Gestor e Líder.
 *     A baixa de estoque pela OS não grava em estoque_saldos no servidor —
 *     o técnico grava em estoque_movimentacoes (kind 'baixa-os'), cuja regra
 *     segue aberta a ele na OS atribuída (coleção fechada adiante), então o
 *     fluxo não é afetado.
 *   - ordem_entregaveis, ordem_aceites, ofertas_parceiro,
 *     estoque_movimentacoes: create e update no MESMO recorte da leitura —
 *     gestão em qualquer registro; técnico/parceiro só nos registros da OS
 *     atribuída a ele (user_profiles → pessoa → registro.ordem.tecnico).
 *
 * List/view ficam exatamente como estão. Nenhuma tela é alterada.
 */
migrate(
  (app) => {
    const GESTAO =
      '(@request.auth.profile.role = "gestor" || @request.auth.profile.role = "lider" || @request.auth.profile.role = "comercial")'
    const GESTAO_EQUIPE =
      '(@request.auth.profile.role = "gestor" || @request.auth.profile.role = "lider")'
    const AUTENTICADO = '@request.auth.id != ""'

    // Recorte técnico/parceiro por OS atribuída — o MESMO filtro já usado nas
    // regras de leitura dessas coleções (user_profiles → pessoa → ordem.tecnico).
    const TECNICO_NA_OS =
      '((@request.auth.profile.role = "tecnico" || @request.auth.profile.role = "parceiro") && @request.auth.profile.pessoa.id != "" && @request.auth.profile.pessoa.id = ordem.tecnico.id)'
    const PROPRIA_OS = '(' + GESTAO + ' || ' + TECNICO_NA_OS + ')'

    // Cadastros de cliente/planta/ativo/contrato/tipo de serviço:
    // escrita só para Gestor, Líder Técnico e Comercial.
    for (const name of ['clientes', 'plantas', 'ativos', 'contratos', 'tipos_servico']) {
      const col = app.findCollectionByNameOrId(name)
      col.createRule = AUTENTICADO + ' && ' + GESTAO
      col.updateRule = AUTENTICADO + ' && ' + GESTAO
      app.save(col)
    }

    // Cadastros de equipe e estoque: escrita só para Gestor e Líder Técnico.
    // (A baixa de estoque pela OS grava movimentação, não saldo — segue ok.)
    for (const name of ['pessoas', 'pecas', 'estoque_saldos']) {
      const col = app.findCollectionByNameOrId(name)
      col.createRule = AUTENTICADO + ' && ' + GESTAO_EQUIPE
      col.updateRule = AUTENTICADO + ' && ' + GESTAO_EQUIPE
      app.save(col)
    }

    // Registros de execução da OS: mesmo recorte da leitura.
    for (const name of [
      'ordem_entregaveis',
      'ordem_aceites',
      'ofertas_parceiro',
      'estoque_movimentacoes',
    ]) {
      const col = app.findCollectionByNameOrId(name)
      col.createRule = AUTENTICADO + ' && ' + PROPRIA_OS
      col.updateRule = AUTENTICADO + ' && ' + PROPRIA_OS
      app.save(col)
    }
  },
  (app) => {
    // Rollback: restaura o estado das migrações 07/09 (autenticado escreve).
    for (const name of [
      'clientes',
      'plantas',
      'ativos',
      'contratos',
      'tipos_servico',
      'pessoas',
      'pecas',
      'estoque_saldos',
      'ordem_entregaveis',
      'ordem_aceites',
      'ofertas_parceiro',
      'estoque_movimentacoes',
    ]) {
      const col = app.findCollectionByNameOrId(name)
      col.createRule = '@request.auth.id != ""'
      col.updateRule = '@request.auth.id != ""'
      app.save(col)
    }
  },
)
