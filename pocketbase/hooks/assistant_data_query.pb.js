/// <reference path="../pb_data/types.d.ts" />

/**
 * Assistente IA — "Perguntar sobre os dados" (Gestor, Líder e Comercial).
 *
 * Rota (namespace de hooks, /backend/v1/ — nunca /api/):
 *
 *   POST /backend/v1/condutiva/assistant/data-query
 *     body: { question: string }
 *     → 200 { reply: "...", osUsadas: ["OS-2025-001", ...] }
 *
 * Regras:
 *   - sessão obrigatória (401 sem auth);
 *   - técnico/parceiro: 403 — a rota existe só para Gestor, Líder e Comercial
 *     (o frontend esconde o botão, mas o servidor é quem recusa);
 *   - a matriz de visibilidade é a MESMA do app (accessControl.canViewOrder):
 *     gestor e líder veem todas as OS; comercial vê só as OS abertas por ele
 *     (histórico com event "created" e author = nome do usuário);
 *   - o bloco de contexto é montado NO SERVIDOR só com registros que o perfil
 *     pode ver; o agente nativo "assistente-os" responde citando as OS usadas;
 *   - se a pergunta não couber nos dados visíveis, o agente deve dizer isso.
 *
 * Nota técnica do JSVM: cada callback é autossuficiente — declarações de
 * topo não são visíveis dentro deles (lógica inline, sem helpers externos).
 */

routerAdd(
  'POST',
  '/backend/v1/condutiva/assistant/data-query',
  (e) => {
    const request = (() => {
      try {
        return e.requestInfo().body || {}
      } catch (_) {
        return {}
      }
    })()

    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
    }

    const question = String(request.question || '').trim()
    if (!question) {
      return e.json(400, { error: 'Escreva uma pergunta sobre os dados.' })
    }
    if (question.length > 1000) {
      return e.json(400, { error: 'Pergunta muito longa (máx. 1000 caracteres).' })
    }

    // ---- Papel do usuário autenticado (validação SEMPRE no servidor) --------
    // A matriz de visibilidade é a MESMA de canViewOrder no app
    // (src/services/accessControl.ts): gestor/líder veem tudo; comercial vê
    // apenas as OS abertas por ele (event "created" com o nome do usuário no
    // histórico); técnico/parceiro não têm dados gerais → 403.
    let role = ''
    try {
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:user}', {
        user: auth.id,
      })
      role = perfil.getString('role') || ''
    } catch (_) {
      role = ''
    }
    if (role !== 'gestor' && role !== 'lider' && role !== 'comercial') {
      return e.json(403, {
        error: 'Perguntas sobre os dados estão disponíveis apenas para Gestor, Líder e Comercial.',
      })
    }

    // Nome do usuário (a regra do comercial compara com o author do histórico
    // da OS — o MESMO critério de canViewOrder no app, event "created").
    let userName = ''
    try {
      userName = auth.getString('name') || ''
    } catch (_) {
      userName = ''
    }

    // ---- OS visíveis (mesma matriz de visibilidade do app) ------------------
    let ordens = []
    try {
      ordens = $app.findRecordsByFilter('ordens_servico', '', '-created', 150, 0)
    } catch (erro) {
      console.log('assistant data-query: erro ao buscar OS: ' + erro)
      return e.json(503, {
        error: 'Não foi possível consultar as ordens de serviço agora. Tente novamente.',
      })
    }

    const linhas = []
    const numeros = []
    const limite = role === 'comercial' ? 60 : 150
    for (const ordem of ordens) {
      if (linhas.length >= limite) break

      const numero = ordem.getString('numero') || ''
      if (!numero) continue

      // Comercial: apenas as OS abertas por ele (mesma regra de canViewOrder).
      if (role === 'comercial') {
        let abertaPorEle = false
        try {
          const historico = ordem.get('historico') || []
          for (const item of historico) {
            if (item && item.event === 'created' && String(item.author || '') === userName) {
              abertaPorEle = true
              break
            }
          }
        } catch (_) {}
        if (!abertaPorEle) continue
      }

      let clienteNome = '—'
      let cidade = ''
      try {
        const cliente = $app.findRecordById('clientes', ordem.getString('cliente') || '________')
        clienteNome = cliente.getString('nome') || '—'
        cidade = cliente.getString('cidade') || ''
      } catch (_) {}
      if (!cidade) {
        try {
          const planta = $app.findRecordById('plantas', ordem.getString('planta') || '________')
          cidade = planta.getString('cidade') || ''
        } catch (_) {}
      }

      numeros.push(numero)
      linhas.push(
        numero +
          ' | Cliente: ' +
          clienteNome +
          (cidade ? ' (' + cidade + ')' : '') +
          ' | Status: ' +
          (ordem.getString('status') || '—') +
          ' | Prioridade: ' +
          (ordem.getString('prioridade') || '—') +
          ' | Prazo SLA: ' +
          (ordem.getString('prazo') || '—') +
          ' | Agendada: ' +
          (ordem.getString('agendada_para') || '—'),
      )
    }

    const contexto = linhas.length
      ? 'Dados das ordens de serviço visíveis para o perfil "' +
        role +
        '" (uma OS por linha):\n' +
        linhas.join('\n')
      : 'Não há ordens de serviço visíveis para este perfil.'

    const prompt =
      'Você é o assistente de dados da Condutiva FSM. Responda em português, de forma direta.\n' +
      'Regras:\n' +
      '- Use SOMENTE os dados do bloco abaixo; nunca invente números.\n' +
      '- Cite explicitamente, na resposta, os números das OS usados (formato OS-AAAA-0000).\n' +
      '- Se a pergunta não puder ser respondida com esses dados, diga honestamente ' +
      'que não há dados suficientes visíveis para este perfil.\n\n' +
      contexto +
      '\n\nPergunta: ' +
      question

    let resposta = null
    try {
      resposta = $ai.agent('assistente-os').chat({
        user_id: auth.id,
        message: prompt,
      })
    } catch (erro) {
      console.log('assistant data-query: erro do agente: ' + erro)
      return e.json(503, { error: 'IA indisponível no momento. Tente novamente.' })
    }

    let texto = String((resposta && resposta.content) || '').trim()
    // Agentes às vezes cercam o texto em ```...``` — remove cercas.
    const cerca = texto.match(/```(?:[a-z]*)\n?([\s\S]*?)```/)
    if (cerca) texto = cerca[1].trim()
    if (!texto) {
      return e.json(503, { error: 'IA indisponível no momento. Tente novamente.' })
    }

    // OS citadas na resposta (apenas entre as que o perfil pode ver).
    const osUsadas = numeros.filter(function (numero) {
      return texto.indexOf(numero) !== -1
    })

    return e.json(200, { reply: texto, osUsadas: osUsadas })
  },
  $apis.requireAuth(),
)
