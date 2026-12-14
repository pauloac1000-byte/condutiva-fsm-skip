import { useEffect } from 'react'
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  FileBarChart2,
  PenLine,
  Play,
  Route,
  ShieldCheck,
  UserCheck,
  UsersRound,
  Wifi,
  WifiOff,
  Receipt,
  Boxes,
  type LucideIcon,
} from 'lucide-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useProfile } from '@/contexts/ProfileContext'
import type { ProfileRole } from '@/services/sessionService'

interface GuiaPasso {
  icon: LucideIcon
  titulo: string
  texto: string
}

const PERFIL_LABEL: Record<ProfileRole, string> = {
  gestor: 'Gestor',
  lider: 'Líder Técnico',
  comercial: 'Comercial',
  tecnico: 'Técnico',
  parceiro: 'Parceiro Externo',
}

/** Guia rápido por perfil: no máximo 6 passos curtos, só texto e ícones. */
const GUIAS: Record<ProfileRole, GuiaPasso[]> = {
  tecnico: [
    {
      icon: ClipboardList,
      titulo: 'Abra a OS do dia',
      texto: 'Em "Minhas OS de hoje" estão as ordens agendadas para você, por prioridade.',
    },
    {
      icon: Route,
      titulo: 'Navegue até o cliente',
      texto: 'Toque no endereço da OS para abrir o mapa e chegar ao local.',
    },
    {
      icon: Play,
      titulo: 'Execute o serviço',
      texto: 'Registre as etapas, as fotos e o relatório técnico direto na OS.',
    },
    {
      icon: Boxes,
      titulo: 'Use as peças',
      texto: 'Dê baixa das peças usadas em "Estoque & Peças" para manter o saldo certo.',
    },
    {
      icon: PenLine,
      titulo: 'Feche com o aceite do cliente',
      texto: 'Colete a assinatura do cliente na própria OS. Aceite por WhatsApp ou print não vale.',
    },
    {
      icon: WifiOff,
      titulo: 'Trabalhe sem internet',
      texto:
        'Sem sinal, continue normalmente: a fila offline guarda tudo e envia ao voltar a conexão. O cabeçalho mostra os itens pendentes.',
    },
  ],
  parceiro: [
    {
      icon: ClipboardList,
      titulo: 'Abra a OS do dia',
      texto: 'Em "Minhas OS de hoje" estão as ordens agendadas para a sua equipe.',
    },
    {
      icon: Route,
      titulo: 'Navegue até o cliente',
      texto: 'Toque no endereço da OS para abrir o mapa e chegar ao local.',
    },
    {
      icon: Play,
      titulo: 'Execute o serviço',
      texto: 'Registre as etapas, as fotos e o relatório técnico direto na OS.',
    },
    {
      icon: Boxes,
      titulo: 'Use as peças',
      texto: 'Dê baixa das peças usadas em "Estoque & Peças" para manter o saldo certo.',
    },
    {
      icon: PenLine,
      titulo: 'Feche com o aceite do cliente',
      texto: 'Colete a assinatura do cliente na própria OS. Aceite por WhatsApp ou print não vale.',
    },
    {
      icon: WifiOff,
      titulo: 'Trabalhe sem internet',
      texto:
        'Sem sinal, continue normalmente: a fila offline guarda tudo e envia ao voltar a conexão. O cabeçalho mostra os itens pendentes.',
    },
  ],
  gestor: [
    {
      icon: ClipboardList,
      titulo: 'Abra e cadastre OS',
      texto: 'Em "Ordens de Serviço" você acompanha todas as OS e cria uma nova com "Nova OS".',
    },
    {
      icon: CalendarPlus,
      titulo: 'Agende a OS',
      texto:
        'Na "Agenda", distribua a OS por dia e por técnico. A sugestão indica quem é o mais indicado.',
    },
    {
      icon: UserCheck,
      titulo: 'Aprove acessos',
      texto: 'Em "Usuários" você cadastra pessoas, define o perfil e ativa ou desativa o acesso.',
    },
    {
      icon: ShieldCheck,
      titulo: 'Valide a OS',
      texto: 'Confira a execução e o aceite do cliente antes de encerrar a OS.',
    },
    {
      icon: FileBarChart2,
      titulo: 'Leia os relatórios',
      texto: 'Em "Relatórios" veja produtividade, status das OS e receita por período.',
    },
    {
      icon: CheckCircle2,
      titulo: 'Acompanhe o Painel',
      texto: 'No "Painel" ficam os alertas e as OS que pedem atenção agora.',
    },
  ],
  lider: [
    {
      icon: ClipboardList,
      titulo: 'Abra e cadastre OS',
      texto: 'Em "Ordens de Serviço" você acompanha todas as OS e cria uma nova com "Nova OS".',
    },
    {
      icon: CalendarPlus,
      titulo: 'Agende a OS',
      texto:
        'Na "Agenda", distribua a OS por dia e por técnico. A sugestão indica quem é o mais indicado.',
    },
    {
      icon: UserCheck,
      titulo: 'Acessos',
      texto: 'Pedidos de acesso são aprovados pelo Gestor no módulo "Usuários".',
    },
    {
      icon: ShieldCheck,
      titulo: 'Valide a OS',
      texto: 'Confira a execução e o aceite do cliente antes de encerrar a OS.',
    },
    {
      icon: FileBarChart2,
      titulo: 'Leia os relatórios',
      texto: 'Em "Relatórios" veja produtividade, status das OS e receita por período.',
    },
    {
      icon: CheckCircle2,
      titulo: 'Acompanhe o Painel',
      texto: 'No "Painel" ficam os alertas e as OS que pedem atenção agora.',
    },
  ],
  comercial: [
    {
      icon: UsersRound,
      titulo: 'Cadastre o cliente',
      texto: 'Em "Clientes" você cadastra a empresa e as plantas onde o serviço acontece.',
    },
    {
      icon: Receipt,
      titulo: 'Crie a proposta',
      texto: 'Em "Ordens de Serviço" use "Nova OS" para registrar a proposta do cliente.',
    },
    {
      icon: FileBarChart2,
      titulo: 'Acompanhe propostas e receita',
      texto: 'No "Painel" veja as propostas em andamento e a receita do período.',
    },
    {
      icon: CalendarPlus,
      titulo: 'Confira a agenda',
      texto: 'Em "Agenda" você vê quando as OS aprovadas serão atendidas.',
    },
    {
      icon: ShieldCheck,
      titulo: 'Contratos e serviços',
      texto:
        'Em "Contratos" ficam os contratos ativos; em "Serviços" o catálogo do que é oferecido.',
    },
    {
      icon: Wifi,
      titulo: 'Relatórios',
      texto: 'Em "Relatórios" você acompanha os números de clientes e receita do período.',
    },
  ],
}

export default function AjudaPage() {
  const { profile } = useProfile()

  useEffect(() => {
    document.title = 'Ajuda | Condutiva FSM'
  }, [])

  const guia = GUIAS[profile] ?? GUIAS.tecnico
  const perfilLabel = PERFIL_LABEL[profile] ?? PERFIL_LABEL.tecnico

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111311]">Ajuda</h1>
        <p className="text-sm text-[#6B6B6B]">Guia rápido para o perfil {perfilLabel}.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Primeiros passos</CardTitle>
          <CardDescription>
            Siga estes {guia.length} passos para usar o app no dia a dia.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {guia.map((passo, index) => {
              const Icon = passo.icon
              return (
                <li key={passo.titulo} className="flex gap-4">
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#B9D232]/15 text-[#111311]"
                    aria-hidden="true"
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-[#111311]">
                      <span className="sr-only">Passo {index + 1}: </span>
                      {passo.titulo}
                    </h2>
                    <p className="text-sm leading-relaxed text-[#6B6B6B]">{passo.texto}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>
    </div>
  )
}
