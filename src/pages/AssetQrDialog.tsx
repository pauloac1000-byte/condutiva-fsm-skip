import { Loader2, Download, Printer } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { AssetView } from '@/services/assetService'

/** URL pública da página do ativo (usada tanto no QR quanto na exibição). */
export function assetUrl(assetId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/ativos/${assetId}`
}

interface AssetQrDialogProps {
  asset?: AssetView
  onClose: () => void
}

/** Diálogo com o QR code de um ativo: escanear abre a página do ativo. */
export function AssetQrDialog({ asset, onClose }: AssetQrDialogProps) {
  if (!asset) return null

  const url = assetUrl(asset.id)

  const download = () => {
    const svg = document.querySelector<SVGElement>('#asset-qr-code')
    if (!svg) return
    const xml = new XMLSerializer().serializeToString(svg)
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      const size = 512
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext('2d')
      if (!context) return
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, size, size)
      context.drawImage(image, 0, 0, size, size)
      const link = document.createElement('a')
      link.download = `qr-${asset.serialNumber || asset.id}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    }
    image.src = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(xml)))}`
  }

  return (
    <Dialog open={Boolean(asset)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QR code do ativo</DialogTitle>
          <DialogDescription>
            Escaneie para abrir a página do ativo {asset.model} (nº de série {asset.serialNumber}).
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3 py-2">
          <div id="asset-qr-print" className="rounded-lg bg-white p-4">
            <QRCodeSVG
              id="asset-qr-code"
              value={url}
              size={220}
              marginSize={2}
              aria-label={`QR code do ativo ${asset.model}, número de série ${asset.serialNumber}`}
            />
          </div>
          <p className="max-w-full break-all text-center text-xs text-muted-foreground">{url}</p>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={download}>
            <Download className="mr-2 size-4" aria-hidden="true" />
            Baixar PNG
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" aria-hidden="true" />
            Imprimir
          </Button>
          <Button type="button" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Esqueleto do QR enquanto a página do ativo carrega. */
export function AssetQrSkeleton() {
  return (
    <div className="flex items-center justify-center rounded-lg border border-dashed p-6 text-muted-foreground">
      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
    </div>
  )
}
