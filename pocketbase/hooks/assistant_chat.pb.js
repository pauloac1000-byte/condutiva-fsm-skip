/// <reference path="../pb_data/types.d.ts" />

/**
 * Assistente IA da OS — conversa por agente nativo Skip Cloud, roteada
 * PELO SERVIDOR (a chave da IA nunca chega ao frontend).
 *
 * Rota (namespace de hooks, /backend/v1/ — nunca /api/):
 *
 *   POST /backend/v1/condutiva/assistant/chat
 *     body: { orderId?: string, message: string, history: [{role,content}] }
 *     → 200 { reply: "..." }
 *
 * Regras:
 *   - sessão obrigatória (401 sem auth);
 *   - técnico/parceiro: só pode conversar sobre OS atribuídas a ele
 *     (ordens_servico.tecnico = perfil.pessoa) — 403 caso contrário;
 *   - gestor/líder/comercial: qualquer OS;
 *   - o agente nativo "assistente-os" é definido por migração (número
 *     1733673600100); a chave do provedor fica só no servidor ($os.getenv).
 *
 * Nota técnica do JSVM: cada callback é autossuficiente — declarações de
 * topo não são visíveis dentro deles (lógica inline, sem helpers externos).
 */

routerAdd(
  'POST',
  '/backend/v1/condutiva/assistant/chat',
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

    const message = String(request.message || '').trim()
    if (!message) {
      return e.json(400, { error: 'Escreva uma mensagem para o assistente.' })
    }
    if (message.length > 4000) {
      return e.json(400, { error: 'Mensagem muito longa (máx. 4000 caracteres).' })
    }
    const orderId = String(request.orderId || '').trim()
    let history = Array.isArray(request.history) ? request.history : []
    history = history
      .filter(function (item) {
        return item && (item.role === 'user' || item.role === 'assistant') && item.content
      })
      .slice(-12)
      .map(function (item) {
        return { role: item.role, content: String(item.content).slice(0, 4000) }
      })

    // ---- Perfil do usuário autenticado -------------------------------------
    let role = ''
    let pessoaId = ''
    try {
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:user}', {
        user: auth.id,
      })
      role = perfil.getString('role') || ''
      pessoaId = perfil.getString('pessoa') || ''
    } catch (_) {
      role = ''
    }
    if (!role) {
      return e.json(403, { error: 'Sem perfil de acesso para usar o assistente.' })
    }

    // ---- OS e regra de OS própria p/ técnico e parceiro ---------------------
    let ordem = null
    if (orderId) {
      try {
        ordem = $app.findFirstRecordByFilter('ordens_servico', "numero = '" + orderId + "'")
      } catch (_) {
        ordem = null
      }
      if (!ordem) {
        return e.json(404, { error: 'Ordem de serviço não encontrada.' })
      }
      if (role === 'tecnico' || role === 'parceiro') {
        if (!pessoaId || ordem.getString('tecnico') !== pessoaId) {
          return e.json(403, {
            error: 'Você só pode conversar com o assistente sobre as suas próprias OS.',
          })
        }
      }
    }

    // ---- Contexto da OS (montado no SERVIDOR, nunca no cliente) ------------
    let contexto = ''
    if (ordem) {
      const linhas = []
      linhas.push('OS: ' + (ordem.getString('numero') || orderId))
      linhas.push('Título: ' + (ordem.getString('titulo') || '—'))
      linhas.push('Tipo: ' + (ordem.getString('tipo') || '—'))
      linhas.push('Status: ' + (ordem.getString('status') || '—'))
      linhas.push('Prioridade: ' + (ordem.getString('prioridade') || '—'))
      linhas.push('Sintoma relatado: ' + (ordem.getString('descricao') || '—'))
      try {
        const cliente = $app.findRecordById('clientes', ordem.getString('cliente') || '________')
        linhas.push('Cliente: ' + (cliente.getString('nome') || '—'))
      } catch (_) {}
      try {
        const planta = $app.findRecordById('plantas', ordem.getString('planta') || '________')
        linhas.push('Planta: ' + (planta.getString('nome') || '—'))
        linhas.push('Endereço: ' + (planta.getString('endereco') || '—'))
      } catch (_) {}
      try {
        const ativo = $app.findRecordById('ativos', ordem.getString('ativo') || '________')
        linhas.push(
          'Ativo: ' +
            (ativo.getString('tipo') || '') +
            ' ' +
            (ativo.getString('modelo') || '') +
            ' (nº série ' +
            (ativo.getString('numero_serie') || '—') +
            ')',
        )
      } catch (_) {}
      try {
        const tecnico = $app.findRecordById('pessoas', ordem.getString('tecnico') || '________')
        linhas.push('Técnico atribuído: ' + (tecnico.getString('nome') || '—'))
      } catch (_) {}

      // Histórico de eventos da própria OS (json "historico", últimos 8).
      try {
        const historico = ordem.get('historico') || []
        if (historico.length > 0) {
          const ultimos = historico.slice(-8)
          linhas.push(
            'Histórico recente da OS:\n' +
              ultimos
                .map(function (item) {
                  return '- ' + (item.event || '') + (item.author ? ' — ' + item.author : '')
                })
                .join('\n'),
          )
        }
      } catch (_) {}

      contexto =
        'Contexto da OS atual (use como base; não invente dados fora dele):\n' + linhas.join('\n')
    }

    const userPrompt = contexto ? contexto + '\n\nMensagem do usuário: ' + message : message

    let resposta = null
    try {
      resposta = $ai.agent('assistente-os').chat({
        user_id: auth.id,
        message: userPrompt,
      })
    } catch (erro) {
      console.log('assistant chat: erro do agente: ' + erro)
      return e.json(503, { error: 'IA indisponível no momento. Tente novamente.' })
    }

    let texto = String((resposta && resposta.content) || '').trim()
    // Agentes às vezes cercam o texto em ```...``` — remove cercas.
    const cerca = texto.match(/```(?:[a-z]*)\n?([\s\S]*?)```/)
    if (cerca) texto = cerca[1].trim()
    if (!texto) {
      return e.json(503, { error: 'IA indisponível no momento. Tente novamente.' })
    }
    return e.json(200, { reply: texto })
  },
  $apis.requireAuth(),
)
