/**
 * Camada remota do módulo Estoque: leitura/escrita nas coleções reais
 * pecas, estoque_saldos e estoque_movimentacoes (Skip Cloud/PocketBase).
 * Escreve sempre direto no banco; o espelho local (inventoryTypes.inventoryStore)
 * é apenas cache de leitura para as telas.
 */
import pb from '@/lib/pocketbase/client'
import { toRemoteError, type PbRecord } from '@/services/remoteStore'
import type { Part, PartMovement } from './inventoryTypes'

const PECAS = 'pecas'
const SALDOS = 'estoque_saldos'
const MOVIMENTACOES = 'estoque_movimentacoes'
const SEED_REF_PREFIX = 'inventory-seed:'

/* ------------------------------------------------------------------ */
/* Ids locais <-> PocketBase                                           */
/* ------------------------------------------------------------------ */

/** Verdadeiro quando o valor parece um id do PocketBase (15 chars [a-z0-9]). */
export function isPocketBaseId(value: string): boolean {
  return /^[a-z0-9]{15}$/.test(value)
}

/** Id local estável para refs/saldos de peça (preserva os ids de semente). */
function pecaLocalId(record: PbRecord): string {
  const seedRef = typeof record.seed_ref === 'string' ? record.seed_ref : ''
  if (seedRef.startsWith(SEED_REF_PREFIX)) return seedRef.slice(SEED_REF_PREFIX.length)
  return record.id as string
}

/** Chave de seed_ref de uma peça de demonstração (idempotência da importação). */
export function seedRefFor(partId: string): string {
  return `${SEED_REF_PREFIX}${partId}`
}

/* ------------------------------------------------------------------ */
/* Mapeamento registro <-> modelo                                      */
/* ------------------------------------------------------------------ */

function partFromRecord(record: PbRecord): Part {
  return {
    id: pecaLocalId(record),
    code: String(record.codigo ?? ''),
    description: String(record.descricao ?? ''),
    compatibleEquipment: Array.isArray(record.equipamentos) ? record.equipamentos.map(String) : [],
    cost: Number(record.custo ?? 0),
    reorderPoint: Number(record.ponto_reposicao ?? 0),
    createdAt: String(record.created ?? new Date().toISOString()),
    pbId: record.id as string,
  }
}

function partToRecord(part: Part): Record<string, unknown> {
  return {
    codigo: part.code,
    descricao: part.description,
    equipamentos: part.compatibleEquipment,
    custo: part.cost,
    ponto_reposicao: part.reorderPoint,
  }
}

/** Reconstrói a movimentação a partir do registro do banco (para a tela). */
export function movimentoFromRecord(record: PbRecord): PartMovement {
  return {
    id: String(record.id),
    partId:
      record.peca && typeof record.peca === 'object'
        ? String((record.peca as PbRecord).id)
        : String(record.peca ?? ''),
    kind: String(record.tipo ?? 'ajuste') as PartMovement['kind'],
    quantity: Number(record.quantidade ?? 0),
    fromLocationId: record.local_origem ? String(record.local_origem) : undefined,
    toLocationId: record.local_destino ? String(record.local_destino) : undefined,
    orderId: record.os ? String(record.os) : undefined,
    author: String(record.autor ?? ''),
    date: String(record.created ?? new Date().toISOString()),
    note: record.nota ? String(record.nota) : undefined,
  }
}

/* ------------------------------------------------------------------ */
/* Leituras                                                            */
/* ------------------------------------------------------------------ */

/** Carrega todas as peças do banco. */
export async function fetchPecas(): Promise<Part[]> {
  try {
    const records = (await pb.collection(PECAS).getFullList({
      sort: 'codigo',
      requestKey: null,
    })) as unknown as PbRecord[]
    return records.map(partFromRecord)
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar as peças do servidor.')
  }
}

/** Carrega todos os saldos por local. */
export async function fetchSaldos(): Promise<
  Array<{ peca: string; local: string; quantidade: number }>
> {
  try {
    const records = (await pb.collection(SALDOS).getFullList({
      requestKey: null,
    })) as unknown as PbRecord[]
    return records.map((record) => ({
      peca: String(record.peca ?? ''),
      local: String(record.local ?? ''),
      quantidade: Number(record.quantidade ?? 0),
    }))
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar os saldos do servidor.')
  }
}

/** Carrega o histórico de movimentações (mais recente primeiro). */
export async function fetchMovimentos(): Promise<PartMovement[]> {
  try {
    const records = (await pb.collection(MOVIMENTACOES).getFullList({
      sort: '-created',
      requestKey: null,
    })) as unknown as PbRecord[]
    return records.map(movimentoFromRecord)
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar as movimentações do servidor.')
  }
}

/* ------------------------------------------------------------------ */
/* Escritas                                                            */
/* ------------------------------------------------------------------ */

/** Cria a peça no banco; devolve o modelo com o id local estável preenchido. */
export async function createPecaRecord(part: Part): Promise<Part> {
  try {
    const isSeed = part.id !== '' && !isPocketBaseId(part.id)
    const payload = partToRecord(part)
    if (isSeed) payload.seed_ref = seedRefFor(part.id)
    const record = (await pb.collection(PECAS).create(payload, {
      requestKey: null,
    })) as unknown as PbRecord
    return { ...part, pbId: record.id, id: isSeed ? part.id : (record.id as string) }
  } catch (error) {
    throw toRemoteError(error, 'Falha ao salvar a peça no servidor.')
  }
}

/** Salva as alterações de cadastro da peça no banco. */
export async function updatePecaRecord(pbId: string, part: Part): Promise<void> {
  try {
    await pb.collection(PECAS).update(pbId, partToRecord(part), { requestKey: null })
  } catch (error) {
    throw toRemoteError(error, 'Falha ao atualizar a peça no servidor.')
  }
}

/** Remove a peça do banco (aceita id local ou pbId). */
export async function deletePecaRecord(partId: string): Promise<void> {
  try {
    await pb.collection(PECAS).delete(partId, { requestKey: null })
  } catch {
    // id local (semente): a peça não existe no banco — nada a remover.
  }
}

/** Grava o saldo de uma peça num local (uma linha por peça+local). */
export async function upsertSaldoRecord(
  pecaId: string,
  localId: string,
  quantidade: number,
): Promise<void> {
  try {
    const existing = (await pb.collection(SALDOS).getList(1, 1, {
      filter: `peca="${pecaId}" && local="${localId}"`,
      requestKey: null,
    })) as unknown as { items: PbRecord[] }
    if (existing.items.length > 0) {
      await pb.collection(SALDOS).update(existing.items[0].id, { quantidade }, { requestKey: null })
      return
    }
    await pb.collection(SALDOS).create(
      { peca: pecaId, local: localId, quantidade },
      {
        requestKey: null,
      },
    )
  } catch (error) {
    throw toRemoteError(error, 'Falha ao gravar o saldo no servidor.')
  }
}

/** Remove os saldos de uma peça (exclusão do cadastro). */
export async function deleteSaldosOfPeca(pecaId: string): Promise<void> {
  try {
    const existing = (await pb.collection(SALDOS).getFullList({
      filter: `peca="${pecaId}"`,
      requestKey: null,
    })) as unknown as PbRecord[]
    await Promise.all(
      existing.map((record) => pb.collection(SALDOS).delete(record.id, { requestKey: null })),
    )
  } catch (error) {
    throw toRemoteError(error, 'Falha ao remover os saldos no servidor.')
  }
}

/** Registra uma movimentação no histórico (peça por id real quando existe). */
export async function createMovimentoRecord(
  movement: PartMovement,
  pecaId?: string,
): Promise<void> {
  try {
    await pb.collection(MOVIMENTACOES).create(
      {
        peca: pecaId,
        tipo: movement.kind,
        quantidade: movement.quantity,
        local_origem: movement.fromLocationId,
        local_destino: movement.toLocationId,
        os: movement.orderId,
        autor: movement.author,
        nota: movement.note,
      },
      { requestKey: null },
    )
  } catch (error) {
    throw toRemoteError(error, 'Falha ao registrar a movimentação no servidor.')
  }
}
