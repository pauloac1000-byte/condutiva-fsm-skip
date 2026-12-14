/**
 * Hook: cópia de segurança de todos os dados (só Gestor, resolvido no
 * servidor).
 *
 * Rotas (namespace de hooks, /backend/v1/ — nunca /api/):
 *
 *   GET  /backend/v1/condutiva/backup/status
 *     → 200 { ultimaExportacao: "ISO|null", exportadoPorNome: string,
 *             exportadoPorEmail: string, totalColecoes: number }
 *     → 401 sem sessão / 403 sem papel gestor
 *
 *   POST /backend/v1/condutiva/backup/exportar
 *     → 200 { ok: true, nomeArquivo, zipBase64, geradoEm, colecoes: [...] }
 *     Um CSV por coleção (nome da coleção.csv), ; como separador, \r\n e BOM
 *     UTF-8 (abre direto no Excel pt-BR). O .zip vem em base64 no corpo e é
 *     montado no cliente; o LOG (quem/quando) fica em exportacoes_backup.
 *
 * Regras de segurança:
 * - Papel gestor SEMPRE resolvido no servidor (user_profiles.user = auth.id).
 * - Campos sensíveis NUNCA entram no CSV: password, tokenKey, secret, api_key.
 * - SMTP e segredos ficam nos settings do PocketBase (não em coleção) — nada
 *   deles aparece em qualquer CSV.
 *
 * Notas técnicas do JSVM: cada callback é autossuficiente — declarações de
 * TOPO não são visíveis dentro deles (pool de VMs), então TODOS os auxiliares
 * vivem DENTRO de cada callback; filtro não aceita NOT IN.
 */

/** Status da última exportação. */
routerAdd('GET', '/backend/v1/condutiva/backup/status', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }
  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor pode ver o backup.' })
  }

  try {
    const ultimas = $app.findRecordsByFilter('exportacoes_backup', '', '-created', 1, 0) || []
    if (ultimas.length === 0) {
      return e.json(200, {
        ultimaExportacao: null,
        exportadoPorNome: '',
        exportadoPorEmail: '',
        totalColecoes: 0,
      })
    }
    const ultima = ultimas[0]
    return e.json(200, {
      ultimaExportacao: ultima.get('created') ? String(ultima.get('created')) : null,
      exportadoPorNome: ultima.getString('nome_gestor') || '',
      exportadoPorEmail: ultima.getString('email_gestor') || '',
      totalColecoes: ultima.getInt('total_colecoes'),
    })
  } catch (erro) {
    console.error('[backup] status: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Falha ao consultar o status do backup.' })
  }
})

/** Gera um CSV por coleção, loga a exportação e devolve o .zip em base64. */
routerAdd('POST', '/backend/v1/condutiva/backup/exportar', (e) => {
  function papelDoRequisitante() {
    const info = e.requestInfo()
    try {
      const uid = info.auth ? info.auth.id : ''
      if (!uid) return ''
      const perfil = $app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', { uid: uid })
      return perfil ? perfil.getString('role') : ''
    } catch (_) {
      return ''
    }
  }

  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Sessão expirada. Entre novamente.' })
  }
  if (papelDoRequisitante() !== 'gestor') {
    return e.json(403, { error: 'Apenas o Gestor pode exportar o backup.' })
  }

  function escapeCsv(valor) {
    const texto = valor === null || valor === undefined ? '' : String(valor)
    const precisa =
      texto.indexOf(';') !== -1 ||
      texto.indexOf('"') !== -1 ||
      texto.indexOf('\n') !== -1 ||
      texto.indexOf('\r') !== -1
    const escapado = texto.replace(/"/g, '""')
    return precisa ? '"' + escapado + '"' : escapado
  }

  // Campos sensíveis NUNCA entram no arquivo.
  const SENSIVEL =
    /^(password|passwordhash|passwordconfirm|tokenkey|secret|secrets|apikey|api_key|chave_smtp|smtp_pass|smtp_password|token|tokens|access_token|refresh_token)/

  function csvDaColecao(nomeColecao) {
    const colecao = $app.findCollectionByNameOrId(nomeColecao)
    const registros = $app.findRecordsByFilter(nomeColecao, '', '', 0, 0) || []
    const colunas = []
    for (const campo of colecao.fields) {
      const nomeCampo = String(campo.name)
      if (SENSIVEL.test(nomeCampo)) continue
      colunas.push(nomeCampo)
    }

    const linhas = []
    for (const registro of registros) {
      const linha = []
      for (const nome of colunas) {
        let bruto = ''
        try {
          bruto = registro.get(nome)
        } catch (_) {
          bruto = ''
        }
        if (bruto === null || bruto === undefined) {
          linha.push('')
          continue
        }
        if (Array.isArray(bruto)) {
          linha.push(escapeCsv(bruto.join(' | ')))
        } else if (typeof bruto === 'object') {
          try {
            linha.push(escapeCsv(JSON.stringify(bruto)))
          } catch (_) {
            linha.push('')
          }
        } else {
          linha.push(escapeCsv(bruto))
        }
      }
      linhas.push(linha)
    }

    // BOM UTF-8 + ; + \r\n: abre correto no Excel pt-BR.
    const bom = String.fromCharCode(0xef, 0xbb, 0xbf)
    let csv = bom + colunas.join(';') + '\r\n'
    for (const linha of linhas) {
      csv += linha.join(';') + '\r\n'
    }
    return { nome: nomeColecao + '.csv', conteudo: csv }
  }

  // Coleções de dados do app. users entra por último, com os campos sensíveis
  // (password*, tokenKey) já filtrados pela regex SENSIVEL.
  const nomes = [
    'clientes',
    'plantas',
    'ativos',
    'pessoas',
    'tipos_servico',
    'contratos',
    'ordens_servico',
    'ordem_entregaveis',
    'ordem_aceites',
    'pecas',
    'estoque_saldos',
    'estoque_movimentacoes',
    'ofertas_parceiro',
    'user_profiles',
    'sync_log',
    'offline_media',
    'configuracoes_gerais',
    'users',
  ]

  let arquivos = []
  try {
    for (const nome of nomes) {
      arquivos.push(csvDaColecao(nome))
    }
  } catch (erro) {
    console.error('[backup] exportar: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Falha ao gerar os CSVs do backup.' })
  }

  // ---- .zip montado à mão (stored, sem compressão) -------------------------
  function utf8Bytes(texto) {
    const bytes = []
    for (let i = 0; i < texto.length; i++) {
      let code = texto.charCodeAt(i)
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < texto.length) {
        const low = texto.charCodeAt(i + 1)
        if (low >= 0xdc00 && low <= 0xdfff) {
          code = 0x10000 + (code - 0xd800) * 0x400 + (low - 0xdc00)
          i++
        }
      }
      if (code < 0x80) {
        bytes.push(code)
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
      } else if (code < 0x10000) {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
      } else {
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        )
      }
    }
    return bytes
  }

  function crc32(bytes) {
    const tabela = []
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      }
      tabela.push(c >>> 0)
    }
    let crc = 0xffffffff
    for (const b of bytes) {
      crc = (crc >>> 8) ^ tabela[(crc ^ b) & 0xff]
    }
    return (crc ^ 0xffffffff) >>> 0
  }

  function montarZip(lista) {
    const locais = []
    const centrais = []
    let offset = 0
    function u16(v) {
      return [v & 0xff, (v >>> 8) & 0xff]
    }
    function u32(v) {
      return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]
    }
    const agora = new Date()
    const tempoDos =
      (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1)
    const dataDos =
      ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate()

    for (const item of lista) {
      const nomeBytes = utf8Bytes(item.nome)
      const dados = utf8Bytes(item.conteudo)
      const crc = crc32(dados)

      const cabecalho = []
      cabecalho.push.apply(cabecalho, u32(0x04034b50))
      cabecalho.push.apply(cabecalho, u16(20)) // versão necessária
      cabecalho.push.apply(cabecalho, u16(0x0800)) // flags: nomes em UTF-8
      cabecalho.push.apply(cabecalho, u16(0)) // stored, sem compressão
      cabecalho.push.apply(cabecalho, u16(tempoDos))
      cabecalho.push.apply(cabecalho, u16(dataDos))
      cabecalho.push.apply(cabecalho, u32(crc))
      cabecalho.push.apply(cabecalho, u32(dados.length))
      cabecalho.push.apply(cabecalho, u32(dados.length))
      cabecalho.push.apply(cabecalho, u16(nomeBytes.length))
      cabecalho.push.apply(cabecalho, u16(0)) // extra length
      const local = cabecalho.concat(nomeBytes, dados)
      locais.push(local)

      const central = []
      central.push.apply(central, u32(0x02014b50))
      central.push.apply(central, u16(20))
      central.push.apply(central, u16(20))
      central.push.apply(central, u16(0x0800))
      central.push.apply(central, u16(0))
      central.push.apply(central, u16(tempoDos))
      central.push.apply(central, u16(dataDos))
      central.push.apply(central, u32(crc))
      central.push.apply(central, u32(dados.length))
      central.push.apply(central, u32(dados.length))
      central.push.apply(central, u16(nomeBytes.length))
      central.push.apply(central, u16(0)) // extra
      central.push.apply(central, u16(0)) // comentário
      central.push.apply(central, u16(0)) // disco inicial
      central.push.apply(central, u16(0)) // atributos internos
      central.push.apply(central, u32(0)) // atributos externos
      central.push.apply(central, u32(offset))
      central.push.apply(central, nomeBytes)
      centrais.push(central)

      offset += local.length
    }

    const fim = []
    fim.push.apply(fim, u32(0x06054b50))
    fim.push.apply(fim, u16(0))
    fim.push.apply(fim, u16(0))
    fim.push.apply(fim, u16(lista.length))
    fim.push.apply(fim, u16(lista.length))
    fim.push.apply(
      fim,
      u32(
        centrais.reduce(function (s, c) {
          return s + c.length
        }, 0),
      ),
    )
    fim.push.apply(fim, u32(offset))
    fim.push.apply(fim, u16(0))

    const bytes = []
    for (const l of locais) bytes.push.apply(bytes, l)
    for (const c of centrais) bytes.push.apply(bytes, c)
    bytes.push.apply(bytes, fim)
    return bytes
  }

  let bytesZip = []
  try {
    bytesZip = montarZip(arquivos)
  } catch (erro) {
    console.error('[backup] exportar: zip: ' + String((erro && erro.message) || erro || ''))
    return e.json(500, { error: 'Falha ao montar o arquivo .zip do backup.' })
  }

  // base64 manual (btoa não existe na JSVM).
  function paraBase64(bytes) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    let saida = ''
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i]
      const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
      const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
      saida += chars[b0 >> 2]
      saida += chars[((b0 & 3) << 4) | (b1 >> 4)]
      saida += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '='
      saida += i + 2 < bytes.length ? chars[b2 & 63] : '='
    }
    return saida
  }

  const geradoEm = new Date().toISOString()
  const nomeArquivo =
    'condutiva-backup-' + geradoEm.slice(0, 10) + '-' + String(Date.now()).slice(-6) + '.zip'

  // LOG da exportação: quem, quando, quantas coleções.
  try {
    const colecao = $app.findCollectionByNameOrId('exportacoes_backup')
    const registro = new Record(colecao)
    registro.set('user', auth.id)
    registro.set('nome_gestor', auth.getString('name') || '')
    registro.set('email_gestor', auth.getString('email') || '')
    registro.set('total_colecoes', arquivos.length)
    $app.save(registro)
  } catch (erro) {
    // O LOG é importante mas não pode impedir o download do backup.
    console.error('[backup] exportar: log: ' + String((erro && erro.message) || erro || ''))
  }

  console.log(
    '[backup] exportado: ' +
      arquivos.length +
      ' coleções por ' +
      (auth.getString('email') || auth.id),
  )
  return e.json(200, {
    ok: true,
    nomeArquivo: nomeArquivo,
    geradoEm: geradoEm,
    totalColecoes: arquivos.length,
    colecoes: arquivos.map(function (a) {
      return a.nome
    }),
    zipBase64: paraBase64(bytesZip),
  })
})
