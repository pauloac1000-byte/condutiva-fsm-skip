/**
 * Seção "Cópia de segurança" da tela Configurações (só Gestor — a rota
 * /configuracoes já é RequireProfile(['gestor']) e o servidor também recusa).
 *
 * - Botão "Exportar tudo": baixa um .zip com um CSV por coleção.
 * - Mostra a data/hora e o nome de quem fez a ÚLTIMA exportação.
 * - Aviso claro quando passou de 7 dias (ou nunca exportou).
 *
 * O estado "nunca exportou" tem tratamento próprio: mostra "Nunca exportada"
 * com o aviso de primeira exportação — sem inventar data.
 */
import { useCallback, useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useToast } from '@/hooks/use-toast'
import { backupService, type BackupStatus } from '@/services/backupService'
import { cn } from '@/lib/utils'

const LIMITE_DIAS = 7

function formatarDataHora(iso: string): string {
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return iso
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function diasDesde(iso: string): number {
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return 0
  return Math.floor((Date.now() - data.getTime()) / 86_400_000)
}

export function BackupSection() {
  const { toast } = useToast()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [exportando, setExportando] = useState(false)

  const carregarStatus = useCallback(async () => {
    setCarregando(true)
    try {
      setStatus(await backupService.status())
    } catch (error) {
      toast({
        title: 'Backup',
        description: error instanceof Error ? error.message : 'Falha ao consultar o status.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [toast])

  useEffect(() => {
    void carregarStatus()
  }, [carregarStatus])

  const exportar = useCallback(async () => {
    setExportando(true)
    try {
      const resultado = await backupService.exportarTudo()
      toast({
        title: 'Backup gerado',
        description: `${resultado.totalColecoes} CSVs em ${resultado.nomeArquivo}.`,
      })
      await carregarStatus()
    } catch (error) {
      toast({
        title: 'Backup',
        description: error instanceof Error ? error.message : 'Falha ao exportar.',
        variant: 'destructive',
      })
    } finally {
      setExportando(false)
    }
  }, [carregarStatus, toast])

  const ultima = status?.ultimaExportacao ?? null
  const nuncaExportou = !carregando && !ultima
  const diasAtras = ultima ? diasDesde(ultima) : 0
  const atrasada = ultima !== null && diasAtras > LIMITE_DIAS

  const quemExportou = status?.exportadoPorNome || status?.exportadoPorEmail || ''

  return (
    <section aria-labelledby="backup-titulo" className="space-y-4">
      <div>
        <h2 id="backup-titulo" className="text-lg font-semibold">
          Cópia de segurança
        </h2>
        <p className="text-sm text-muted-foreground">
          Baixe um arquivo .zip com um CSV por coleção (abre no Excel). Senhas, tokens e segredos
          nunca entram no arquivo.
        </p>
      </div>

      {carregando ? (
        <p className="text-sm text-muted-foreground">Consultando a última exportação…</p>
      ) : nuncaExportou ? (
        <Alert>
          <AlertTitle>Nunca exportada</AlertTitle>
          <AlertDescription>
            Ainda não houve nenhuma exportação. Faça a primeira para ter uma cópia dos dados.
          </AlertDescription>
        </Alert>
      ) : ultima ? (
        <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-1">
          <p>
            <span className="font-medium">Última exportação:</span> {formatarDataHora(ultima)}
            {diasAtras === 0 && <span className="text-muted-foreground"> (hoje)</span>}
          </p>
          {quemExportou && (
            <p>
              <span className="font-medium">Exportada por:</span> {quemExportou}
            </p>
          )}
          {(status?.totalColecoes ?? 0) > 0 && (
            <p className="text-muted-foreground">{status?.totalColecoes} coleções incluídas.</p>
          )}
        </div>
      ) : null}

      {atrasada && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Backup desatualizado</AlertTitle>
          <AlertDescription>
            A última exportação foi há {diasAtras} dias — mais de {LIMITE_DIAS}. Exporte novamente
            para manter uma cópia recente.
          </AlertDescription>
        </Alert>
      )}

      <Button
        type="button"
        onClick={() => void exportar()}
        disabled={exportando || carregando}
        aria-label="Exportar todos os dados em arquivo .zip"
      >
        {exportando ? 'Gerando backup…' : 'Exportar tudo'}
      </Button>
    </section>
  )
}
