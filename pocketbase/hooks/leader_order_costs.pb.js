/// <reference path="../pb_data/types.d.ts" />
/**
 * "Líder sem custos e valores" — recorte NO SERVIDOR.
 *
 * Regras de API não conseguem zerar campos, então este hook remove os dados
 * financeiros do registro de OS no momento da leitura (onRecordView e
 * onRecordEnrich — este último cobre também os registros devolvidos na
 * listagem, que passam pelo enrich antes de serializar) quando o perfil do
 * requisitante é Líder Técnico. Gestor continua recebendo tudo como hoje.
 *
 * Campos removidos do payload:
 *   - valor (coluna da OS)
 *   - extras.valores_proposta (valores/horas da proposta, se presentes)
 *   - extras.additionalItems[].value (valor de cada item adicional)
 *
 * O frontend já trata todos esses campos como opcionais (linhas condicionais
 * em OrderDetailDialog e DashboardOrder.value undefined), então o Líder
 * simplesmente deixa de ver os números — sem mudança de tela.
 *
 * Notas técnicas: cada callback é autossuficiente — o JSVM do PocketBase
 * executa callbacks em um pool separado e declarações de topo NÃO são
 * visíveis dentro deles (a lógica vai inline, sem helpers externos).
 */

onRecordView((e) => {
  if (e.collection.name !== 'ordens_servico') return
  let ehLider = false
  try {
    const profile = $app.findFirstRecordByFilter('user_profiles', "user = '" + e.auth.id + "'")
    ehLider = profile && profile.getString('role') === 'lider'
  } catch (_) {
    ehLider = false
  }
  if (!ehLider) return

  e.record.set('valor', 0)
  const extras = e.record.get('extras')
  if (extras && typeof extras === 'object' && !Array.isArray(extras)) {
    if ('valores_proposta' in extras) delete extras.valores_proposta
    if (Array.isArray(extras.additionalItems)) {
      extras.additionalItems = extras.additionalItems.map((item) =>
        item && typeof item === 'object' && 'value' in item ? { ...item, value: undefined } : item,
      )
    }
    e.record.set('extras', extras)
  }
})

onRecordEnrich((e) => {
  if (!e.record) return
  const colecao = e.record.collection().name
  if (colecao !== 'ordens_servico') return
  if (!e.auth) return
  let ehLider = false
  try {
    const profile = $app.findFirstRecordByFilter('user_profiles', "user = '" + e.auth.id + "'")
    ehLider = profile && profile.getString('role') === 'lider'
  } catch (_) {
    ehLider = false
  }
  if (!ehLider) return

  e.record.set('valor', 0)
  const extras = e.record.get('extras')
  if (extras && typeof extras === 'object' && !Array.isArray(extras)) {
    if ('valores_proposta' in extras) delete extras.valores_proposta
    if (Array.isArray(extras.additionalItems)) {
      extras.additionalItems = extras.additionalItems.map((item) =>
        item && typeof item === 'object' && 'value' in item ? { ...item, value: undefined } : item,
      )
    }
    e.record.set('extras', extras)
  }
})
