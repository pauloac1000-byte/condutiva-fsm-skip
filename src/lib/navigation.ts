import {
  Boxes,
  CalendarDays,
  ClipboardList,
  FileBarChart2,
  FileCheck2,
  Handshake,
  HelpCircle,
  LayoutDashboard,
  Package,
  Settings,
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
  /** Perfis que veem o item; ausente = todos. */
  profiles?: ProfileRole[]
}

/**
 * Fonte única dos itens do menu (usada pela Sidebar e pelo título do cabeçalho).
 * Todo item tem tela real — nada de "Em breve" no menu.
 */
export const navItems: NavItem[] = [
  {
    label: 'Painel',
    icon: LayoutDashboard,
    href: '/',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Minhas OS de hoje',
    icon: ClipboardList,
    href: '/minhas-os-hoje',
    profiles: ['tecnico', 'parceiro'],
  },
  { label: 'Ordens de Serviço', icon: ClipboardList, href: '/ordens' },
  {
    label: 'Clientes',
    icon: UsersRound,
    href: '/clientes',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  { label: 'Ativos', icon: Package, href: '/ativos', profiles: ['gestor', 'lider', 'comercial'] },
  {
    label: 'Serviços',
    icon: Wrench,
    href: '/catalogo-servicos',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Contratos',
    icon: FileCheck2,
    href: '/contratos',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Agenda',
    icon: CalendarDays,
    href: '/agenda',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Rede de Parceiros',
    icon: Handshake,
    href: '/rede-parceiros',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Relatórios',
    icon: FileBarChart2,
    href: '/relatorios',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  {
    label: 'Usuários',
    icon: Users,
    href: '/usuarios',
    profiles: ['gestor'],
  },
  {
    label: 'Estoque & Peças',
    icon: Boxes,
    href: '/estoque',
    profiles: ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro'],
  },
  { label: 'Configurações', icon: Settings, href: '/configuracoes', profiles: ['gestor'] },
  { label: 'Ajuda', icon: HelpCircle, href: '/ajuda' },
]

/** Item do menu ativo conforme a rota atual. */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (!item.href) return false
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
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
