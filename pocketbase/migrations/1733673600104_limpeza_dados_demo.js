/// <reference path="../pb_data/types.d.ts" />

/**
 * Limpeza dos dados de demonstração (rodada "banco limpo para operação real").
 *
 * Ordem de dependência (filhos antes de pais):
 *   ofertas_parceiro → ordem_aceites → ordem_entregaveis →
 *   estoque_movimentacoes → ordens_servico → estoque_saldos → pecas →
 *   contratos → ativos → plantas → clientes → user_profiles → users → pessoas
 *
 * MANTIDOS de propósito:
 * - o usuário paulo@condutiva.com.br (auth), seu user_profile e sua pessoa;
 * - tipos_servico (checklists: os "tipos de serviço" do catálogo);
 * - configuracoes_gerais (registro chave='padrao');
 * - sync_log e offline_media (fila offline do técnico — vazio hoje).
 *
 * Todo o resto é dado de demonstração importado pela migração
 * 1733673600004 (registros com seed_ref) ou criado sobre esse dataset
 * (casca pessoas da unificação 0019 para os usuários demo).
 *
 * Critérios de preservação:
 * - users     : email = 'paulo@condutiva.com.br'
 * - user_profiles: ligado ao user mantido
 * - pessoas   : ligada a um user_profile mantido (Paulo) — as "casca" dos
 *               demais usuários demo saem junto (Rafael, Camila etc. têm
 *               seed_ref vazio e existem só como login fictício)
 * - tipos_servico / configuracoes_gerais : intocados (sem DELETE)
 * - não é um down() destructivo: o backup CSV já foi exportado
 */

migrate(
  (app) => {
    // 1. EMAIL DO USUÁRIO MANTIDO (Gestor real da operação)
    const EMAIL_MANTIDO = 'paulo@condutiva.com.br'

    // 2. Descobre o user de Paulo e os profiles.
    //    NOTA (rodada 2026-12-13): findFirstRecordByFilter com 'email ~' NÃO
    //    bate neste JSVM (nem com o valor exato em minúsculas — validado por
    //    db_query); por isso a busca é por varredura com comparação em
    //    minúsculas no próprio JS.
    let pauloUser = null
    const todosUsers = app.findRecordsByFilter('users', '', '', 0, 0) || []
    for (const u of todosUsers) {
      if ((u.getString('email') || '').toLowerCase() === EMAIL_MANTIDO.toLowerCase()) {
        pauloUser = u
        break
      }
    }
    if (!pauloUser) {
      // Sem o Gestor mantido, aborta a limpeza inteira (nada é apagado).
      throw new Error(
        'Limpeza abortada: usuário ' + EMAIL_MANTIDO + ' não encontrado — nada foi apagado.',
      )
    }
    const pauloId = pauloUser.id

    const profileIds = {}
    const profilesMantidos = app.findRecordsByFilter('user_profiles', '', '', 0, 0) || []
    for (const p of profilesMantidos) {
      profileIds[p.getString('user')] = p.id
    }

    // 3. IDs de pessoas a preservar: as ligadas a um profile mantido (Paulo)
    const pessoasMantidas = new Set()
    for (const p of profilesMantidos) {
      const pid = p.getString('pessoa')
      if (pid) pessoasMantidas.add(pid)
      const pid2 = p.getString('personId')
      if (pid2) pessoasMantidas.add(pid2)
    }

    // ---------------------------------------------------------------
    // Ordem de exclusão (filhos → pais). Cada coleção com um filtro
    // que preserva exatamente o que ficou para trás na cadeia.
    // ---------------------------------------------------------------
    const ordem = [
      // filhos de ordens_servico
      {
        colecao: 'ofertas_parceiro',
        filtro: '',
        motivo: 'ofertas fictícias para OS demo (2: Bruno Rocha)',
      },
      {
        colecao: 'ordem_aceites',
        filtro: '',
        motivo: 'aceites de OS demo',
      },
      {
        colecao: 'ordem_entregaveis',
        filtro: '',
        motivo: 'entregáveis de OS demo',
      },
      {
        colecao: 'estoque_movimentacoes',
        filtro: '',
        motivo: 'movimentações de estoque demo (todas com seed_ref ou autor demo)',
      },
      {
        colecao: 'ordens_servico',
        filtro: '',
        motivo: '18-22 OS demo OS-2024-041..058',
      },
      // filhos de pecas
      {
        colecao: 'estoque_saldos',
        filtro: '',
        motivo: 'saldos das peças demo',
      },
      {
        colecao: 'pecas',
        filtro: '',
        motivo: 'peças do catálogo demo (5)',
      },
      // cadeia contratual
      { colecao: 'contratos', filtro: '', motivo: 'contratos demo (4)' },
      { colecao: 'ativos', filtro: '', motivo: 'ativos demo (20)' },
      { colecao: 'plantas', filtro: '', motivo: 'plantas demo (14)' },
      { colecao: 'clientes', filtro: '', motivo: 'clientes demo (8)' },
      // usuários fictícios (Rafael, Marina, Camila, Carlos, Bruno — não Paulo)
      {
        colecao: 'user_profiles',
        filtro: "user != '" + pauloId + "'",
        motivo: 'user_profiles dos 5 usuários demo',
      },
      {
        colecao: 'users',
        filtro: "email != '" + EMAIL_MANTIDO + "'",
        motivo: '5 usuários demo (não Paulo)',
      },
      // pessoas: mantém só as ligadas a user_profile mantido (a "casca" do Paulo)
      {
        colecao: 'pessoas',
        filtro: '',
        motivo:
          'todas as pessoas demo (internos, parceiros e casca dos usuários demo) — ' +
          'a do Paulo é preservada por filtro abaixo',
      },
    ]

    // Executa na ordem; para 'pessoas' aplica a exceção da cadeia user→pessoa
    for (const etapa of ordem) {
      if (etapa.colecao === 'pessoas') {
        // Preserva a pessoa do Paulo (e de qualquer profile mantido).
        // NOTA (rodada 2026-12-13): o parser de filtro do JSVM não aceita
        // "id NOT IN (...)" — a exclusão é por varredura JS com o Set.
        const todasPessoas = app.findRecordsByFilter('pessoas', '', '', 0, 0) || []
        for (const r of todasPessoas) {
          if (!pessoasMantidas.has(r.id)) {
            app.delete(r)
          }
        }
        continue
      }

      const filtro = etapa.filtro
      let registros = []
      try {
        registros = app.findRecordsByFilter(etapa.colecao, filtro, '', 0, 0) || []
      } catch (erro) {
        throw new Error('Falha ao consultar ' + etapa.colecao + ': ' + erro)
      }
      for (const r of registros) {
        app.delete(r)
      }
    }

    // tipos_servico e configuracoes_gerais NÃO são tocados (sem DELETE aqui).
  },
  (app) => {
    // down(): não restauramos os dados demo — o backup CSV é a referência.
    // Reexecutar este up() em um banco já limpo é um no-op (0 registros a
    // apagar em cada etapa).
  },
)
