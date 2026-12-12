import {
  BarChart3,
  Boxes,
  CalendarDays,
  ClipboardList,
  FileCheck2,
  Handshake,
  LayoutDashboard,
  Package,
  Settings,
  UserRound,
  Users,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

import type { ProfileRole } from '@/services/sessionService'

export interface NavItem {
  label: string
  icon: LucideIcon
  href?: string
  /** Item fixo "atual" (Painel) ou ainda sem tela ("Em breve"). */
  active?: boolean
  /** Perfis que veem o item; ausente = todos. */
  profiles?: ProfileRole[]
}

/** Fonte única dos itens do menu (usada pela Sidebar e pelo título do cabeçalho). */
export const navItems: NavItem[] = [
  { label: 'Painel', icon: LayoutDashboard, active: true },
  { label: 'Ordens de Serviço', icon: ClipboardList, href: '/ordens' },
  { label: 'Clientes', icon: UsersRound, href: '/clientes' },
  { label: 'Ativos', icon: Package, href: '/ativos' },
  { label: 'Serviços', icon: Wrench, href: '/catalogo-servicos' },
  { label: 'Contratos', icon: FileCheck2, href: '/contratos' },
  { label: 'Agenda', icon: CalendarDays, href: '/agenda' },
  {
    label: 'Rede de Parceiros',
    icon: Handshake,
    href: '/rede-parceiros',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Equipe e Acessos',
    icon: Users,
    href: '/equipe-acessos',
    profiles: ['gestor'],
  },
  {
    label: 'Estoque & Peças',
    icon: Boxes,
    href: '/estoque',
    profiles: ['gestor', 'lider', 'tecnico', 'comercial'],
  },
  { label: 'Relatórios', icon: BarChart3 },
  { label: 'Configurações', icon: Settings },
  {
    label: 'Meu perfil',
    icon: UserRound,
    href: '/meu-perfil',
    profiles: ['tecnico', 'parceiro'],
  },
]

/** Item do menu ativo conforme a rota atual (e não um estado fixo). */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.href) {
    return pathname === item.href || pathname.startsWith(`${item.href}/`)
  }
  // Painel é a rota raiz; os demais sem href são "Em breve" (nunca ativos).
  return item.label === 'Painel' && pathname === '/'
}

/** Rótulo do menu correspondente à tela atual, para o título do cabeçalho. */
export function activeRouteLabel(pathname: string): string {
  if (pathname === '/ordens/nova') return 'Nova OS'
  let best: NavItem | undefined
  for (const item of navItems) {
    if (!item.href) continue
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || (best.href && item.href.length > best.href.length)) best = item
    }
  }
  return best?.label ?? 'Painel'
}
