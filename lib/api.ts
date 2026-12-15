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
  profitReport: (from: string, to: string) => rpc<Record<string, any>>(db, 'report_profit', { p_from: from, p_to: to }),
  employeeCashReport: (employeeId: string, from: string, to: string) =>
    rpc<Record<string, any>>(db, 'report_employee_cash', { p_employee: employeeId, p_from: from, p_to: to }),

  // ============ inventory (raw materials, suppliers, purchases, waste) ============
  materialCategories: async () => {
    const r = await db.from('material_categories').select('*').order('name_en')
    if (r.error) throw r.error
    return r.data as { id: string; name_en: string; name_ar: string }[]
  },
  suppliers: async () => {
    const r = await db.from('suppliers').select('*').order('name')
    if (r.error) throw r.error
    return r.data as { id: string; name: string; phone: string | null; balance: number; is_active: boolean }[]
  },
  rawMaterials: async () => {
    const r = await db.from('raw_materials').select('*, material_categories(name_en,name_ar)').order('name_en')
    if (r.error) throw r.error
    return r.data as any[]
  },
  addSupplier: async (name: string, phone?: string, address?: string) => {
    const r = await db.from('suppliers').insert({ name, phone: phone || null, address: address || null }).select('id').single()
    if (r.error) throw r.error
    return r.data.id as string
  },
  addRawMaterial: async (m: {
    name_en: string
    name_ar: string
    category_id?: string | null
    base_unit: string
    purchase_unit: string
    conversion: number
    min_qty: number
    default_supplier_id?: string | null
  }) => {
    const r = await db.from('raw_materials').insert(m).select('id').single()
    if (r.error) throw r.error
    return r.data.id as string
  },
  updateRawMaterial: async (id: string, patch: Record<string, unknown>) => {
    const r = await db.from('raw_materials').update(patch).eq('id', id)
    if (r.error) throw r.error
  },
  receivePurchase: (
    supplierId: string | null,
    items: { material_id: string; qty: number; unit_cost: number }[],
    invoiceNo?: string,
    date?: string,
    paid = false
  ) =>
    rpc<string>(db, 'receive_purchase', {
      p_supplier_id: supplierId,
      p_items: items,
      p_invoice_no: invoiceNo ?? null,
      // the RPC's own default (today()) only applies when the argument is omitted entirely;
      // since supabase-js always sends every named key, an explicit null here would violate
      // purchases.purchase_date's NOT NULL constraint, so default to today's date client-side.
      p_date: date ?? new Date().toISOString().slice(0, 10),
      p_attachment_path: null,
      p_paid: paid,
    }),
  recordWaste: (itemType: 'raw' | 'finished', itemId: string, qty: number, reason: string) =>
    rpc<void>(db, 'record_waste', { p_item_type: itemType, p_item_id: itemId, p_qty: qty, p_reason: reason }),
  materialMovements: async (materialId: string, limit = 10) => {
    const r = await db
      .from('stock_movements')
      .select('id, movement_type, qty, unit_cost, note, occurred_at')
      .eq('item_type', 'raw')
      .eq('raw_material_id', materialId)
      .order('occurred_at', { ascending: false })
      .limit(limit)
    if (r.error) throw r.error
    return r.data as { id: string; movement_type: string; qty: number; unit_cost: number; note: string | null; occurred_at: string }[]
  },

  // ============ recipes & production ============
  recipes: async () => {
    // raw_materials(...) is nested so a baker (production_record only, no see_costs) still gets
    // ingredient names/units even though they cannot query raw_materials directly; Supabase/PostgREST
    // returns null for the embedded row where RLS blocks it, which the UI handles gracefully.
    const r = await db.from('recipes').select('*, recipe_items(id, material_id, qty, raw_materials(name_en, name_ar, base_unit))').order('name_en')
    if (r.error) throw r.error
    return r.data as any[]
  },
  addRecipe: async (r: { name_en: string; name_ar: string; type: 'base' | 'topping' | 'drink'; yield_qty: number }) => {
    const res = await db.from('recipes').insert(r).select('id').single()
    if (res.error) throw res.error
    return res.data.id as string
  },
  updateRecipe: async (id: string, patch: Record<string, unknown>) => {
    const r = await db.from('recipes').update(patch).eq('id', id)
    if (r.error) throw r.error
  },
  setRecipeItems: async (recipeId: string, items: { material_id: string; qty: number }[]) => {
    const del = await db.from('recipe_items').delete().eq('recipe_id', recipeId)
    if (del.error) throw del.error
    if (items.length === 0) return
    const ins = await db.from('recipe_items').insert(items.map((i) => ({ recipe_id: recipeId, ...i })))
    if (ins.error) throw ins.error
  },
  flavors: async () => {
    const r = await db.from('flavors').select('*').order('sort_order')
    if (r.error) throw r.error
    return r.data as any[]
  },
  addFlavor: async (f: { name_en: string; name_ar: string; extra_price?: number; topping_recipe_id?: string | null; color?: string; sort_order?: number }) => {
    const r = await db.from('flavors').insert(f).select('id').single()
    if (r.error) throw r.error
    return r.data.id as string
  },
  updateFlavor: async (id: string, patch: Record<string, unknown>) => {
    const r = await db.from('flavors').update(patch).eq('id', id)
    if (r.error) throw r.error
  },
  recordProduction: (recipeId: string, flavorId: string, batches: number, actualYield: number, date?: string, note?: string) =>
    rpc<Record<string, any>>(db, 'record_production', {
      p_recipe_id: recipeId,
      p_flavor_id: flavorId,
      p_batches: batches,
      p_actual_yield: actualYield,
      p_date: date ?? null,
      p_note: note ?? null,
    }),
  productionBatches: async () => {
    const r = await db.from('production_batches').select('*, flavors(name_en,name_ar), recipes(name_en,name_ar)').order('created_at', { ascending: false }).limit(50)
    if (r.error) throw r.error
    return r.data as any[]
  },

  // ============ products ============
  products: async () => {
    const r = await db.from('products').select('*').order('sort_order')
    if (r.error) throw r.error
    return r.data as any[]
  },
  addProduct: async (p: Record<string, unknown>) => {
    const r = await db.from('products').insert(p).select('id').single()
    if (r.error) throw r.error
    return r.data.id as string
  },
  updateProduct: async (id: string, patch: Record<string, unknown>) => {
    const r = await db.from('products').update(patch).eq('id', id)
    if (r.error) throw r.error
  },

  // ============ stocktake ============
  stocktakes: async () => {
    const r = await db.from('stocktakes').select('*').order('created_at', { ascending: false })
    if (r.error) throw r.error
    return r.data as any[]
  },
  stocktakeItems: async (stocktakeId: string) => {
    const r = await db.from('v_stocktake_items').select('*').eq('stocktake_id', stocktakeId)
    if (r.error) throw r.error
    return r.data as any[]
  },
  startStocktake: (from: string, to: string, scope: 'raw' | 'finished' | 'both' = 'both') =>
    rpc<string>(db, 'start_stocktake', { p_from: from, p_to: to, p_scope: scope }),
  setStocktakeCount: (itemId: string, counted: number | null) => rpc<void>(db, 'set_stocktake_count', { p_item_id: itemId, p_counted: counted }),
  cancelStocktake: (id: string) => rpc<void>(db, 'cancel_stocktake', { p_id: id }),
  approveStocktake: (id: string) => rpc<Record<string, any>>(db, 'approve_stocktake', { p_id: id }),

  // ============ employees ============
  profiles: async () => {
    const r = await db.from('v_profiles').select('*').order('full_name')
    if (r.error) throw r.error
    return r.data as any[]
  },
  roles: async () => {
    const r = await db.from('roles').select('*').order('is_owner', { ascending: false })
    if (r.error) throw r.error
    return r.data as any[]
  },
  employeeBalances: async () => {
    const r = await db.from('v_employee_balances').select('*')
    if (r.error) throw r.error
    return r.data as any[]
  },
  updateEmployee: (id: string, fullName: string, roleId: string, phone: string | null, isActive: boolean, language?: 'ar' | 'en') =>
    rpc<void>(db, 'update_employee', { p_id: id, p_full_name: fullName, p_role_id: roleId, p_phone: phone, p_is_active: isActive, p_language: language ?? null }),
  setEmployeePin: (id: string, pin: string) => rpc<void>(db, 'set_employee_pin', { p_id: id, p_pin: pin }),
  postEmployeeCash: (employeeId: string, type: 'advance' | 'deduction' | 'adjustment', amount: number, note: string) =>
    rpc<void>(db, 'post_employee_cash', { p_employee: employeeId, p_type: type, p_amount: amount, p_note: note }),
  employeeCashHistory: async (employeeId: string, limit = 15) => {
    const r = await db
      .from('cash_transactions')
      .select('id, type, amount, note, created_at')
      .eq('employee_id', employeeId)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (r.error) throw r.error
    return r.data as { id: string; type: string; amount: number; note: string | null; created_at: string }[]
  },
  updateRolePermissions: async (roleId: string, permissions: string[]) => {
    const r = await db.from('roles').update({ permissions }).eq('id', roleId)
    if (r.error) throw r.error
  },
  updateRoleDiscountLimit: async (roleId: string, pct: number) => {
    const r = await db.from('roles').update({ discount_limit_pct: pct }).eq('id', roleId)
    if (r.error) throw r.error
  },

  // ============ expenses ============
  expenseCategories: async () => {
    const r = await db.from('expense_categories').select('*').order('name_en')
    if (r.error) throw r.error
    return r.data as { id: string; name_en: string; name_ar: string }[]
  },
  expenses: async (limit = 200) => {
    const r = await db.from('expenses').select('*, expense_categories(name_en,name_ar)').order('expense_date', { ascending: false }).limit(limit)
    if (r.error) throw r.error
    return r.data as any[]
  },
  recordExpense: (
    categoryId: string,
    amount: number,
    paidFrom: 'owner_cash' | 'bank_transfer' | 'card' | 'employee_cash',
    date?: string,
    description?: string,
    recurring = false,
    employeeId?: string
  ) =>
    rpc<string>(db, 'record_expense', {
      p_category_id: categoryId,
      p_amount: amount,
      p_paid_from: paidFrom,
      p_date: date ?? null,
      p_description: description ?? null,
      p_attachment_path: null,
      p_recurring: recurring,
      p_employee_id: employeeId ?? null,
    }),
  updateExpense: async (id: string, patch: { description?: string | null; recurring?: boolean }) => {
    const r = await db.from('expenses').update(patch).eq('id', id)
    if (r.error) throw r.error
  },

  // ============ production & waste (reports) ============
  productionInRange: async (from: string, to: string) => {
    const r = await db
      .from('production_batches')
      .select('id, batches, expected_yield, actual_yield, total_cost, flavor_id, production_date, flavors(name_en,name_ar)')
      .gte('production_date', from)
      .lte('production_date', to)
    if (r.error) throw r.error
    return r.data as any[]
  },
  // from/toExclusive are ISO timestamps; toExclusive should be the start of the day after the range ends
  wasteInRange: async (fromIso: string, toExclusiveIso: string) => {
    const r = await db
      .from('stock_movements')
      .select('qty, unit_cost, occurred_at')
      .eq('movement_type', 'waste')
      .gte('occurred_at', fromIso)
      .lt('occurred_at', toExclusiveIso)
    if (r.error) throw r.error
    return r.data as { qty: number; unit_cost: number; occurred_at: string }[]
  },

  // ============ audit log (settings) ============
  auditLog: async (limit = 100) => {
    const r = await db
      .from('audit_log')
      .select('id, user_id, action, table_name, record_id, before, after, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (r.error) throw r.error
    return r.data as { id: number; user_id: string | null; action: string; table_name: string; record_id: string | null; before: any; after: any; created_at: string }[]
  },

  // ============ settings ============
  branch: async () => {
    const r = await db.from('branches').select('*').single()
    if (r.error) throw r.error
    return r.data as { id: string; name: string; address: string | null; phone: string | null; currency: string }
  },
  appSettings: async () => {
    const r = await db.from('app_settings').select('*').single()
    if (r.error) throw r.error
    return r.data as {
      branch_id: string
      allow_negative_stock: boolean
      show_vat: boolean
      vat_rate_pct: number
      default_language: 'ar' | 'en'
      receipt_footer: string | null
    }
  },
  updateBranch: async (patch: { name: string; address: string | null; phone: string | null }) => {
    const branch = await db.from('branches').select('id').single()
    if (branch.error) throw branch.error
    const r = await db.from('branches').update(patch).eq('id', branch.data.id)
    if (r.error) throw r.error
  },
  updateAppSettings: async (patch: Record<string, unknown>) => {
    const branch = await db.from('app_settings').select('branch_id').single()
    if (branch.error) throw branch.error
    const r = await db.from('app_settings').update(patch).eq('branch_id', branch.data.branch_id)
    if (r.error) throw r.error
  },

  // ============ edge functions ============
  createEmployee: async (payload: {
    full_name: string
    role_id: string
    phone?: string
    hire_date?: string
    language?: 'ar' | 'en'
    pin?: string
    email?: string
    password?: string
  }) => {
    const r = await db.functions.invoke('create-employee', { body: payload })
    if (r.error) throw new Error((r.error as any)?.context?.body ? JSON.stringify((r.error as any).context.body) : r.error.message)
    return r.data as { id: string }
  },
  exportReport: async (payload: {
    report: 'sales' | 'profit' | 'inventory' | 'employee_cash'
    from: string
    to: string
    group?: string
    employee_id?: string
    format?: 'xlsx' | 'csv'
    lang?: 'ar' | 'en'
  }) => {
    const r = await db.functions.invoke('export-report', { body: payload })
    if (r.error) throw r.error
    return r.data as Blob
  },
})
