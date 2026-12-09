/// <reference path="../pb_data/types.d.ts" />
/**
 * Coleções do negócio Condutiva FSM — espelho de src/data/exampleData.ts.
 *
 * Estratégia (após 3 falhas de "referenced collection does not exist"):
 * FASE 1 — cria TODAS as coleções SEM nenhum campo de relação, em ordem
 *          natural de dependência (clientes → plantas → ativos → ...).
 * FASE 2 — adiciona TODOS os campos de relação em passos separados, sempre
 *          depois de ambas as coleções envolvidas existirem. Autorreferências
 *          (ativos.controlador, ordens_servico.origem_os) também em passo
 *          próprio, fora do createCollection.
 *
 * Coleções preservadas e intocadas: users, user_profiles, sync_log, offline_media.
 */
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // FASE 1 — criação das coleções (sem campos de relação)
    // ------------------------------------------------------------------

    // 1. clientes
    app.save(
      new Collection({
        type: 'base',
        name: 'clientes',
        fields: [
          { type: 'text', name: 'nome', required: true },
          { type: 'text', name: 'cnpj' },
          { type: 'text', name: 'codigo_erp' },
          { type: 'text', name: 'segmento' },
          { type: 'text', name: 'cidade' },
          { type: 'text', name: 'estado' },
          { type: 'text', name: 'contato' },
          { type: 'text', name: 'telefone' },
          { type: 'text', name: 'status' },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_clientes_cnpj ON clientes (cnpj) WHERE cnpj != ''"],
      }),
    )

    // 2. plantas (depende de nada na criação)
    app.save(
      new Collection({
        type: 'base',
        name: 'plantas',
        fields: [
          { type: 'text', name: 'nome', required: true },
          { type: 'text', name: 'endereco' },
          { type: 'text', name: 'cidade' },
          { type: 'text', name: 'estado' },
          { type: 'number', name: 'latitude' },
          { type: 'number', name: 'longitude' },
          { type: 'text', name: 'horario_acesso' },
          { type: 'text', name: 'requisitos_seguranca' },
          { type: 'text', name: 'email_contato' },
        ],
      }),
    )

    // 3. ativos (sem relação na criação; planta e controlador entram na FASE 2)
    app.save(
      new Collection({
        type: 'base',
        name: 'ativos',
        fields: [
          { type: 'text', name: 'tipo', required: true },
          { type: 'text', name: 'modelo' },
          { type: 'text', name: 'numero_serie' },
          { type: 'date', name: 'instalado_em' },
          { type: 'date', name: 'garantia_ate' },
          { type: 'text', name: 'ponto_instalacao' },
          { type: 'text', name: 'versao_programa' },
          { type: 'text', name: 'observacoes' },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_ativos_numero_serie ON ativos (numero_serie) WHERE numero_serie != ''",
        ],
      }),
    )

    // 4. pessoas (equipe técnica: internos e parceiros)
    app.save(
      new Collection({
        type: 'base',
        name: 'pessoas',
        fields: [
          { type: 'text', name: 'nome', required: true },
          { type: 'text', name: 'tipo' },
          { type: 'text', name: 'especialidade' },
          { type: 'text', name: 'regiao' },
          { type: 'text', name: 'cidade_base' },
          { type: 'json', name: 'estados' },
          { type: 'number', name: 'custo_hora' },
          { type: 'number', name: 'custo_km' },
          { type: 'number', name: 'diaria_deslocamento' },
          { type: 'text', name: 'telefone' },
          { type: 'text', name: 'email' },
          { type: 'text', name: 'perfil_login' },
          { type: 'json', name: 'habilidades' },
          { type: 'json', name: 'certificacoes' },
          { type: 'bool', name: 'ativo' },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_pessoas_email ON pessoas (email) WHERE email != ''"],
      }),
    )

    // 5. tipos_servico (catálogo)
    app.save(
      new Collection({
        type: 'base',
        name: 'tipos_servico',
        fields: [
          { type: 'text', name: 'nome', required: true },
          { type: 'text', name: 'descricao' },
          { type: 'number', name: 'duracao_padrao_horas' },
          { type: 'text', name: 'habilidade_exigida' },
          { type: 'json', name: 'pecas_tipicas' },
          { type: 'json', name: 'passos' },
          { type: 'json', name: 'entregaveis' },
          { type: 'json', name: 'tipos_atividade_relatorio' },
          { type: 'json', name: 'perfis_designados' },
          { type: 'bool', name: 'arquivado' },
        ],
      }),
    )

    // 6. contratos (relações cliente e plantas na FASE 2)
    app.save(
      new Collection({
        type: 'base',
        name: 'contratos',
        fields: [
          { type: 'date', name: 'inicia_em' },
          { type: 'date', name: 'termina_em' },
          { type: 'number', name: 'valor_mensal' },
          { type: 'number', name: 'visitas_preventivas_ano' },
          { type: 'json', name: 'sla' },
        ],
      }),
    )

    // 7. ordens_servico (relações — incluindo a autorreferência origem_os — na FASE 2)
    app.save(
      new Collection({
        type: 'base',
        name: 'ordens_servico',
        fields: [
          { type: 'text', name: 'numero', required: true },
          { type: 'text', name: 'titulo' },
          { type: 'text', name: 'tipo' },
          { type: 'text', name: 'modalidade' },
          { type: 'text', name: 'status' },
          { type: 'text', name: 'prioridade' },
          { type: 'text', name: 'origem' },
          { type: 'date', name: 'aberta_em' },
          { type: 'date', name: 'agendada_para' },
          { type: 'date', name: 'prazo' },
          { type: 'date', name: 'concluida_em' },
          { type: 'number', name: 'valor' },
          { type: 'text', name: 'local' },
          { type: 'text', name: 'descricao' },
          { type: 'text', name: 'notas_internas' },
          { type: 'date', name: 'prazo_proposta' },
          { type: 'text', name: 'numero_erp' },
          { type: 'text', name: 'vendedor' },
          { type: 'text', name: 'escopo_contratado' },
          { type: 'number', name: 'horas_previstas' },
          { type: 'number', name: 'horas_deslocamento_previstas' },
          { type: 'bool', name: 'validacao_pendente' },
          { type: 'json', name: 'historico' },
          // --- Campos de inteligência da OS ---
          { type: 'number', name: 'visitas_quantidade' },
          { type: 'bool', name: 'resolvida_primeira_visita' },
          { type: 'text', name: 'causa_raiz_codigo' },
          { type: 'text', name: 'causa_raiz_texto' },
          { type: 'number', name: 'km_deslocamento' },
          { type: 'number', name: 'minutos_deslocamento' },
          { type: 'number', name: 'minutos_espera_cliente' },
          { type: 'number', name: 'minutos_execucao' },
          { type: 'number', name: 'devolucoes_conferencia' },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_ordens_numero ON ordens_servico (numero)'],
      }),
    )

    // 8. ordem_entregaveis (checklist por OS)
    app.save(
      new Collection({
        type: 'base',
        name: 'ordem_entregaveis',
        fields: [
          { type: 'text', name: 'chave', required: true },
          { type: 'text', name: 'titulo' },
          { type: 'bool', name: 'concluido' },
          { type: 'text', name: 'conferido_por' },
          { type: 'date', name: 'conferido_em' },
        ],
      }),
    )

    // 9. ordem_aceites (aceite do cliente: assinatura, e-mail, local)
    app.save(
      new Collection({
        type: 'base',
        name: 'ordem_aceites',
        fields: [
          { type: 'text', name: 'tipo' },
          { type: 'text', name: 'documento' },
          { type: 'text', name: 'assinatura' },
          { type: 'text', name: 'assinado_por' },
          { type: 'text', name: 'cargo_assinante' },
          { type: 'text', name: 'email_destinatario' },
          { type: 'text', name: 'status' },
          { type: 'text', name: 'motivo' },
          { type: 'date', name: 'capturado_em' },
          { type: 'date', name: 'expira_em' },
          { type: 'number', name: 'latitude' },
          { type: 'number', name: 'longitude' },
        ],
      }),
    )

    // 10. pecas (catálogo de peças)
    app.save(
      new Collection({
        type: 'base',
        name: 'pecas',
        fields: [
          { type: 'text', name: 'codigo', required: true },
          { type: 'text', name: 'descricao' },
          { type: 'json', name: 'equipamentos_compativeis' },
          { type: 'number', name: 'custo' },
          { type: 'number', name: 'ponto_reposicao' },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_pecas_codigo ON pecas (codigo)'],
      }),
    )

    // 11. estoque_saldos (saldo por peça × local)
    app.save(
      new Collection({
        type: 'base',
        name: 'estoque_saldos',
        fields: [
          { type: 'text', name: 'local', required: true },
          { type: 'number', name: 'quantidade' },
        ],
        indexes: [],
      }),
    )

    // 12. estoque_movimentacoes (histórico: entrada/transferência/baixa-os/ajuste)
    app.save(
      new Collection({
        type: 'base',
        name: 'estoque_movimentacoes',
        fields: [
          { type: 'text', name: 'tipo', required: true },
          { type: 'number', name: 'quantidade' },
          { type: 'text', name: 'local_origem' },
          { type: 'text', name: 'local_destino' },
          { type: 'text', name: 'autor' },
          { type: 'date', name: 'data' },
          { type: 'text', name: 'observacao' },
        ],
      }),
    )

    // 13. ofertas_parceiro (oferta de OS a parceiro externo, janela de 2h)
    app.save(
      new Collection({
        type: 'base',
        name: 'ofertas_parceiro',
        fields: [
          { type: 'text', name: 'parceiro_nome' },
          { type: 'number', name: 'valor' },
          { type: 'text', name: 'oferecida_por' },
          { type: 'date', name: 'oferecida_em' },
          { type: 'date', name: 'expira_em' },
          { type: 'text', name: 'status' },
          { type: 'text', name: 'motivo_recusa' },
          { type: 'date', name: 'decidida_em' },
        ],
      }),
    )

    // ------------------------------------------------------------------
    // FASE 2 — campos de relação, sempre em passo próprio, depois das
    // DUAS coleções que conectam já existirem.
    // ------------------------------------------------------------------

    const idOf = (name) => app.findCollectionByNameOrId(name).id
    const addRel = (collectionName, fieldName, targetName, opts) => {
      const collection = app.findCollectionByNameOrId(collectionName)
      collection.fields.add(
        new RelationField({
          name: fieldName,
          collectionId: idOf(targetName),
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
          ...opts,
        }),
      )
      app.save(collection)
    }

    // plantas → clientes
    addRel('plantas', 'cliente', 'clientes')

    // ativos → plantas
    addRel('ativos', 'planta', 'plantas')

    // ativos → ativos (autorreferência: sensor ligado ao controlador)
    addRel('ativos', 'controlador', 'ativos')

    // contratos → clientes e plantas (multi)
    addRel('contratos', 'cliente', 'clientes')
    addRel('contratos', 'plantas', 'plantas', { maxSelect: 99 })

    // ordens_servico → clientes, plantas, ativos, contratos, pessoas
    addRel('ordens_servico', 'cliente', 'clientes')
    addRel('ordens_servico', 'planta', 'plantas')
    addRel('ordens_servico', 'ativo', 'ativos')
    addRel('ordens_servico', 'contrato', 'contratos')
    addRel('ordens_servico', 'tecnico', 'pessoas')

    // ordens_servico → ordens_servico (autorreferência: OS de origem do retrabalho)
    addRel('ordens_servico', 'origem_os', 'ordens_servico')

    // ordem_entregaveis → ordens_servico
    addRel('ordem_entregaveis', 'ordem', 'ordens_servico', { cascadeDelete: true })

    // ordem_aceites → ordens_servico
    addRel('ordem_aceites', 'ordem', 'ordens_servico', { cascadeDelete: true })

    // estoque_saldos → pecas
    addRel('estoque_saldos', 'peca', 'pecas')

    // estoque_movimentacoes → pecas e ordens_servico
    addRel('estoque_movimentacoes', 'peca', 'pecas')
    addRel('estoque_movimentacoes', 'ordem', 'ordens_servico')

    // ofertas_parceiro → ordens_servico e pessoas (parceiro)
    addRel('ofertas_parceiro', 'ordem', 'ordens_servico')
    addRel('ofertas_parceiro', 'parceiro', 'pessoas')
  },
  (app) => {
    // Rollback: apaga em ordem REVERSA de criação (relações morrem junto).
    const names = [
      'ofertas_parceiro',
      'estoque_movimentacoes',
      'estoque_saldos',
      'pecas',
      'ordem_aceites',
      'ordem_entregaveis',
      'ordens_servico',
      'contratos',
      'tipos_servico',
      'pessoas',
      'ativos',
      'plantas',
      'clientes',
    ]
    names.forEach((name) => {
      try {
        const collection = app.findCollectionByNameOrId(name)
        app.delete(collection)
      } catch (e) {
        // já não existe — rollback idempotente
      }
    })
  },
)
