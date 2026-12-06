/**
 * Helpers do painel de execução offline.
 *
 * Extrai o checklist do tipo de serviço (passos com foto/medição obrigatórios)
 * do pacote baixado para o aparelho, e rotula cada passo com seu texto.
 */
import type { DownloadedOrder } from '@/services/offlineDb'
import type { ServiceCatalogStep } from '@/data/exampleData'

/** Passos do checklist a partir do bundle baixado (vazio quando sem catálogo). */
export function stepsFromBundle(bundle: DownloadedOrder): ServiceCatalogStep[] {
  return (bundle.checklist ?? []) as unknown as ServiceCatalogStep[]
}
