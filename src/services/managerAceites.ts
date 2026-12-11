/**
 * Coleção remota ordem_aceites (somente leitura) para os indicadores do
 * Gestor: aval do Gestor ("avali_gestor", status "aval") dá a data de
 * validação da OS. Mesmo padrão de RemoteCollection dos demais módulos.
 */
import { RemoteCollection } from '@/services/remoteStore'

export interface AceiteIndicatorRow {
  id: string
  ordemId: string
  tipo: string
  status: string
  capturadoEm: string
}

function aceiteFromRecord(record: {
  id: string
  ordem?: unknown
  tipo?: unknown
  status?: unknown
  capturado_em?: unknown
}): AceiteIndicatorRow {
  return {
    id: record.id,
    ordemId: typeof record.ordem === 'string' ? record.ordem : '',
    tipo: typeof record.tipo === 'string' ? record.tipo : '',
    status: typeof record.status === 'string' ? record.status : '',
    capturadoEm: typeof record.capturado_em === 'string' ? record.capturado_em : '',
  }
}

function aceiteToRecord(row: AceiteIndicatorRow): Record<string, unknown> {
  return {
    ordem: row.ordemId,
    tipo: row.tipo,
    status: row.status,
    capturado_em: row.capturadoEm,
  }
}

export const aceitesRemote = new RemoteCollection<AceiteIndicatorRow>(
  'ordem_aceites',
  aceiteFromRecord,
  aceiteToRecord,
  'condutiva.remote.ordem_aceites.indicadores',
)
