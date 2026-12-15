import type { SupabaseClient } from '@supabase/supabase-js'

export type PaymentMethod = 'cash' | 'card' | 'mixed'
export type SaleItem =
  | { product_id: string; qty: number; flavor_id?: string }
  | { product_id: string; qty: number; components: { flavor_id: string; pieces: number }[] }

export const toAgorot = (shekel: number) => Math.round(shekel * 100)
export const formatShekel = (agorot: number | null | undefined, lang: 'ar' | 'en' = 'ar') =>
  new Intl.NumberFormat(lang === 'ar' ? 'ar-PS' : 'en-IL', {
    style: 'currency',
    currency: 'ILS',
    numberingSystem: 'latn',
  }).format((agorot ?? 0) / 100)

export type Whoami = {
  id: string
  full_name: string
  branch_id: string
  language: 'ar' | 'en'
  role: string
  role_en: string
  role_ar: string
  is_owner: boolean
  permissions: string[]
  discount_limit_pct: number
  open_shift_id: string | null
}

export function hasPerm(permissions: string[] | undefined, perm: string): boolean {
  if (!permissions) return false
  return permissions.includes('*') || permissions.includes(perm)
}

async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
  return data as T
}

export const api = (db: SupabaseClient) => ({
  whoami: () => rpc<Whoami>(db, 'whoami'),

  // POS
  catalog: async () => {
    const [p, f] = await Promise.all([
      db.from('v_pos_catalog').select('*').order('sort_order'),
      db.from('v_pos_flavors').select('*').order('sort_order'),
    ])
    if (p.error) throw p.error
    if (f.error) throw f.error
    return { products: p.data, flavors: f.data }
  },
  createSale: (clientId: string, items: SaleItem[], payment: PaymentMethod = 'cash', discount = 0, cashAmount?: number) =>
    rpc<{ sale_id: string; receipt_no: number; subtotal: number; discount: number; total: number; cash: number; card: number; duplicate: boolean }>(
      db,
      'create_sale',
      { p_client_id: clientId, p_items: items, p_payment: payment, p_discount: discount, p_cash_amount: cashAmount ?? null }
    ),
  voidSale: (saleId: string, reason: string) => rpc<void>(db, 'void_sale', { p_sale_id: saleId, p_reason: reason }),
  getReceipt: (saleId: string) => rpc<Record<string, unknown>>(db, 'get_receipt', { p_sale_id: saleId }),

  // shifts and cash
  openShift: (openingFloat: number) => rpc<string>(db, 'open_shift', { p_opening_float: openingFloat }),
  shiftSummary: (shiftId?: string) => rpc<Record<string, number | string>>(db, 'shift_summary', { p_shift_id: shiftId ?? null }),
  cashPayout: (amount: number, note: string) => rpc<void>(db, 'cash_payout', { p_amount: amount, p_note: note }),
  closeShift: (counted: number, note?: string) =>
    rpc<{ shift_id: string; expected_cash: number; counted_cash: number; difference: number; status: string }>(db, 'close_shift', {
      p_counted_cash: counted,
      p_note: note ?? null,
    }),
  approveShift: (shiftId: string, note?: string) => rpc<void>(db, 'approve_shift', { p_shift_id: shiftId, p_note: note ?? null }),

  // inventory and production
  stockLevels: async () => {
    const r = await db.from('v_stock_levels').select('*')
    if (r.error) throw r.error
    return r.data
  },

  // reports
  dashboard: () => rpc<Record<string, any>>(db, 'dashboard_today'),
  salesReport: (from: string, to: string, group: 'day' | 'hour' | 'product' | 'flavor' | 'employee' | 'payment') =>
    rpc<{ key: string; label_en: string; label_ar: string; qty: number | null; orders: number; revenue: number | null }[]>(
      db,
      'report_sales',
      { p_from: from, p_to: to, p_group: group }
    ),
})
