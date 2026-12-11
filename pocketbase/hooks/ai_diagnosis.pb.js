/// <reference path="../pb_data/types.d.ts" />

/**
 * IA de diagnóstico (Groq) — roteado PELO SERVIDOR, sem expor a chave.
 *
 * Duas rotas sob o namespace de hooks (/backend/v1/, nunca /api/):
 *
 *   POST /backend/v1/condutiva/ai/causas-provaveis
 *     body: { orderId, sintoma }  →  { causes: [ {titulo, motivo} x3 ] }
 *
 *   POST /backend/v1/condutiva/ai/causa-raiz
 *     body: { orderId }           →  { text: "..." }
 *
 * Contexto enviado ao modelo (SEM valores, custos ou dados financeiros):
 *   - descrição/sintoma da própria OS;
 *   - histórico do ativo (ordens anteriores do mesmo ativo, sem valores);
 *   - até 5 OS mais parecidas (mesmo ativo, depois mesmo tipo; sem valores).
 *
 * Configuração (sem mexer no código):
 *   - GROQ_API_KEY: segredo do ambiente ($os.getenv); sem chave → 503.
 *   - GROQ_MODEL: nome do modelo; padrão "openai/gpt-oss-120b".
 *
 * Nota técnica do JSVM: cada callback é autossuficiente — declarações de
 * topo não são visíveis dentro deles (lógica inline, sem helpers externos).
 */

const AI_ROUTES = {
  causas: '/backend/v1/condutiva/ai/causas-provaveis',
  causaRaiz: '/backend/v1/condutiva/ai/causa-raiz',
}

routerAdd('POST', AI_ROUTES.causas, (e) => {
  const request = (() => {
    try {
      return e.requestInfo().body || {}
    } catch (_) {
      return {}
    }
  })()
  const orderId = String(request.orderId || '').trim()
  const sintoma = String(request.sintoma || '').trim()
  if (!orderId || !sintoma) {
    return e.json(400, { error: 'Informe a OS e a descrição do sintoma.' })
  }
  // Autenticação obrigatória: nenhum dado da OS sai para anônimo.
  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }

  let apiKey = ''
  try {
    apiKey = $os.getenv('GROQ_API_KEY') || ''
  } catch (_) {
    apiKey = ''
  }
  if (!apiKey) {
    return e.json(503, { error: 'IA indisponível' })
  }

  let model = 'openai/gpt-oss-120b'
  try {
    model = $os.getenv('GROQ_MODEL') || model
  } catch (_) {
    model = 'openai/gpt-oss-120b'
  }

  // ---- Contexto da OS, sem quaisquer valores/custos ----------------------
  let ordem = null
  try {
    ordem = $app.findFirstRecordByFilter('ordens_servico', "numero = '" + orderId + "'")
  } catch (_) {
    ordem = null
  }
  if (!ordem) {
    return e.json(404, { error: 'Ordem de serviço não encontrada.' })
  }

  const linhasOrdem = [
    'OS: ' + (ordem.getString('numero') || orderId),
    'Tipo: ' + (ordem.getString('tipo') || '—'),
    'Sintoma relatado: ' + sintoma,
  ]
  const ativoId = ordem.getString('ativo') || ''
  if (ativoId) {
    try {
      const ativo = $app.findRecordById('ativos', ativoId)
      linhasOrdem.push(
        'Ativo: ' +
          (ativo.getString('tipo') || '') +
          ' ' +
          (ativo.getString('modelo') || '') +
          ' (nº série ' +
          (ativo.getString('numero_serie') || '—') +
          ')',
      )
    } catch (_) {}
  }

  // Histórico do ativo (ordens anteriores, sem valores).
  const linhasHistorico = []
  if (ativoId) {
    try {
      const anteriores = $app.findRecordsByFilter(
        'ordens_servico',
        'ativo = "' + ativoId + '"',
        '-created',
        10,
        0,
      )
      for (const anterior of anteriores) {
        if (anterior.getString('numero') === orderId) continue
        linhasHistorico.push(
          '- ' +
            (anterior.getString('numero') || '') +
            ' [' +
            (anterior.getString('status') || '') +
            '] ' +
            (anterior.getString('descricao') || 'sem descrição'),
        )
      }
    } catch (_) {
      // Sem histórico acessível: segue com o mínimo.
    }
  }

  // Até 5 OS mais parecidas: mesmo ativo, depois mesmo tipo de serviço.
  const parecidas = []
  const jaVistas = {}
  jaVistas[orderId] = true
  try {
    const mesmosAtivos = ativoId
      ? $app.findRecordsByFilter('ordens_servico', 'ativo = "' + ativoId + '"', '-created', 5, 0)
      : []
    for (const rec of mesmosAtivos) {
      const num = rec.getString('numero')
      if (num === orderId || jaVistas[num]) continue
      jaVistas[num] = true
      parecidas.push(rec)
    }
  } catch (_) {}
  try {
    if (parecidas.length < 5) {
      const tipo = ordem.getString('tipo') || ''
      if (tipo) {
        const mesmoTipo = $app.findRecordsByFilter(
          'ordens_servico',
          'tipo = "' + tipo + '"',
          '-created',
          10,
          0,
        )
        for (const rec of mesmoTipo) {
          if (parecidas.length >= 5) break
          const num = rec.getString('numero')
          if (jaVistas[num]) continue
          jaVistas[num] = true
          parecidas.push(rec)
        }
      }
    }
  } catch (_) {}

  const linhasParecidas = parecidas.map(function (rec) {
    return (
      '- ' +
      (rec.getString('numero') || '') +
      ' [' +
      (rec.getString('tipo') || '') +
      '] ' +
      (rec.getString('descricao') || 'sem descrição')
    )
  })

  const contexto = [
    linhasOrdem.join('\n'),
    linhasHistorico.length ? 'Histórico do ativo:\n' + linhasHistorico.join('\n') : '',
    linhasParecidas.length
      ? 'Ordens de serviço parecidas (mesmo ativo ou mesmo tipo):\n' + linhasParecidas.join('\n')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  const prompt =
    'Você é um assistente técnico de manutenção (controladores e sensores de umidade para silos). ' +
    'Com base APENAS no contexto abaixo (sem dados financeiros), liste as 3 causas mais prováveis ' +
    'para o sintoma relatado. Responda APENAS com JSON válido, sem texto fora dele, no formato: ' +
    '{"causes":[{"titulo":"...","motivo":"..."}]} — exatamente 3 itens, "titulo" curto (máx. 60 caracteres) ' +
    'e "motivo" em uma frase explicando a hipótese.\n\nContexto:\n' +
    contexto

  let resposta = null
  try {
    resposta = $http.send({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model: model,
        temperature: 0.2,
        max_tokens: 600,
        messages: [
          { role: 'system', content: 'Responda apenas com JSON válido, sem markdown.' },
          { role: 'user', content: prompt },
        ],
      }),
      timeout: 30,
    })
  } catch (erro) {
    console.log('groq causas: falha de rede: ' + erro)
    return e.json(503, { error: 'IA indisponível' })
  }
  if (!resposta || resposta.statusCode >= 400 || resposta.statusCode < 200) {
    console.log('groq causas: http ' + (resposta ? resposta.statusCode : 'sem resposta'))
    return e.json(503, { error: 'IA indisponível' })
  }

  let causas = []
  try {
    const payload = (() => {
      if (resposta.json) return resposta.json
      let raw = resposta.raw || ''
      if (!raw && resposta.body) {
        try {
          raw = toString(resposta.body)
        } catch (_) {
          raw = String.fromCharCode.apply(null, resposta.body)
        }
      }
      return JSON.parse(raw)
    })()
    const conteudo = payload.choices && payload.choices[0] ? payload.choices[0].message.content : ''
    let textoJson = String(conteudo || '')
    // Modelos às vezes cercam o JSON em ```json ... ``` — remove os cercas.
    const cerca = textoJson.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (cerca) textoJson = cerca[1]
    const inicio = textoJson.indexOf('{')
    const fim = textoJson.lastIndexOf('}')
    if (inicio >= 0 && fim > inicio) textoJson = textoJson.slice(inicio, fim + 1)
    const parsed = JSON.parse(textoJson)
    causas = Array.isArray(parsed.causes) ? parsed.causes.slice(0, 3) : []
  } catch (erro) {
    console.log('groq causas: resposta ilegível: ' + erro)
    return e.json(503, { error: 'IA indisponível' })
  }
  causas = causas
    .map(function (c) {
      return {
        titulo: String((c && c.titulo) || '').trim(),
        motivo: String((c && c.motivo) || '').trim(),
      }
    })
    .filter(function (c) {
      return c.titulo
    })
  if (causas.length === 0) {
    return e.json(503, { error: 'IA indisponível' })
  }
  return e.json(200, { causes: causas })
})

routerAdd('POST', AI_ROUTES.causaRaiz, (e) => {
  const request = (() => {
    try {
      return e.requestInfo().body || {}
    } catch (_) {
      return {}
    }
  })()
  const orderId = String(request.orderId || '').trim()
  const anotacoes = String(request.anotacoes || '').trim()
  if (!orderId) {
    return e.json(400, { error: 'Ordem de serviço não informada.' })
  }
  const auth2 = e.auth
  if (!auth2 || !auth2.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }
  if (!anotacoes) {
    return e.json(400, { error: 'Registre as anotações do técnico antes de gerar o texto.' })
  }

  let apiKey = ''
  try {
    apiKey = $os.getenv('GROQ_API_KEY') || ''
  } catch (_) {
    apiKey = ''
  }
  if (!apiKey) {
    return e.json(503, { error: 'IA indisponível' })
  }
  let model = 'openai/gpt-oss-120b'
  try {
    model = $os.getenv('GROQ_MODEL') || model
  } catch (_) {
    model = 'openai/gpt-oss-120b'
  }

  const linhas = ['OS: ' + orderId]
  try {
    const ordem = $app.findFirstRecordByFilter('ordens_servico', "numero = '" + orderId + "'")
    linhas.push('Tipo de serviço: ' + (ordem.getString('tipo') || '—'))
    const ativoId = ordem.getString('ativo') || ''
    if (ativoId) {
      try {
        const ativo = $app.findRecordById('ativos', ativoId)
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
    }
  } catch (_) {}

  const prompt =
    'Você é um assistente técnico de manutenção. A partir das anotações do técnico abaixo, escreva ' +
    'um texto curto de "Causa raiz e solução" (2 a 4 frases, em português, tom técnico): ' +
    'primeiro a causa raiz identificada, depois a solução aplicada/recomendada. ' +
    'Não invente dados que não estão nas anotações. Não inclua valores ou custos.\n\n' +
    linhas.join('\n') +
    '\n\nAnotações do técnico:\n' +
    anotacoes

  let resposta = null
  try {
    resposta = $http.send({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model: model,
        temperature: 0.3,
        max_tokens: 400,
        messages: [{ role: 'user', content: prompt }],
      }),
      timeout: 30,
    })
  } catch (erro) {
    console.log('groq causa-raiz: falha de rede: ' + erro)
    return e.json(503, { error: 'IA indisponível' })
  }
  if (!resposta || resposta.statusCode >= 400 || resposta.statusCode < 200) {
    console.log('groq causa-raiz: http ' + (resposta ? resposta.statusCode : 'sem resposta'))
    return e.json(503, { error: 'IA indisponível' })
  }

  let texto = ''
  try {
    const payload = (() => {
      if (resposta.json) return resposta.json
      let raw = resposta.raw || ''
      if (!raw && resposta.body) {
        try {
          raw = toString(resposta.body)
        } catch (_) {
          raw = String.fromCharCode.apply(null, resposta.body)
        }
      }
      return JSON.parse(raw)
    })()
    texto = String(
      payload.choices && payload.choices[0] ? payload.choices[0].message.content : '',
    ).trim()
  } catch (erro) {
    console.log('groq causa-raiz: resposta ilegível: ' + erro)
    return e.json(503, { error: 'IA indisponível' })
  }
  if (!texto) {
    return e.json(503, { error: 'IA indisponível' })
  }
  return e.json(200, { text: texto })
})
