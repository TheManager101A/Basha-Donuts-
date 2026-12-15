import type { DictKey } from './i18n'

export type NavItem = {
  href: string
  labelKey: DictKey
  perms: string[] // user needs ANY of these permissions to see/use this item
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', labelKey: 'nav_dashboard', perms: ['dashboard'] },
  { href: '/pos', labelKey: 'nav_pos', perms: ['pos_sell'] },
  { href: '/inventory', labelKey: 'nav_inventory', perms: ['materials_manage'] },
  { href: '/recipes', labelKey: 'nav_recipes', perms: ['recipes_manage', 'production_record'] },
  { href: '/products', labelKey: 'nav_products', perms: ['products_manage'] },
  { href: '/stocktake', labelKey: 'nav_stocktake', perms: ['stocktake_count', 'stocktake_approve'] },
  { href: '/shift', labelKey: 'nav_shift', perms: ['pos_sell', 'cash_all'] },
  { href: '/employees', labelKey: 'nav_employees', perms: ['employees_manage'] },
  { href: '/expenses', labelKey: 'nav_expenses', perms: ['expenses_manage'] },
  { href: '/reports', labelKey: 'nav_reports', perms: ['reports_view'] },
  { href: '/settings', labelKey: 'nav_settings', perms: ['settings_manage'] },
]

export function canSee(permissions: string[] | undefined, item: NavItem): boolean {
  if (!permissions) return false
  if (permissions.includes('*')) return true
  return item.perms.some((p) => permissions.includes(p))
}

export function firstAllowedHref(permissions: string[] | undefined): string {
  const item = NAV_ITEMS.find((i) => canSee(permissions, i))
  return item?.href ?? '/login'
}
