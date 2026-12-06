import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { AssetType } from '@/data/exampleData'

/** Rótulos em pt-BR dos tipos de ativo. */
export const assetTypeLabel: Record<AssetType, string> = {
  'Sensor de Umidade': 'Sensor de umidade',
  Controlador: 'Controlador',
  'Painel Elétrico': 'Painel elétrico',
  Supervisório: 'Supervisório',
  Outro: 'Outro',
}

const badgeClasses: Record<AssetType, string> = {
  'Sensor de Umidade': 'bg-[#F2F7DC] text-[#4D7C0F] border-[#B9D232]/60',
  Controlador: 'bg-sky-50 text-sky-800 border-sky-200',
  'Painel Elétrico': 'bg-amber-50 text-amber-800 border-amber-200',
  Supervisório: 'bg-violet-50 text-violet-800 border-violet-200',
  Outro: 'bg-muted text-muted-foreground border-border',
}

/** Selo colorido com o tipo do ativo. */
export function AssetTypeBadge({ type, className }: { type: AssetType; className?: string }) {
  return (
    <Badge variant="outline" className={cn('shrink-0', badgeClasses[type], className)}>
      {assetTypeLabel[type]}
    </Badge>
  )
}
