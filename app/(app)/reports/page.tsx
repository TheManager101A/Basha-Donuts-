'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'
import { ReportPrintSheet } from '@/components/ReportPrintSheet'
import { exportElementToPdf } from '@/lib/pdfExport'

type Group = 'day' | 'product' | 'flavor' | 'employee' | 'payment'
type Row = { key: string; label_en: string; label_ar: string; qty: number | null; orders: number; revenue: number | null }
type Tab = 'sales' | 'profit' | 'inventory' | 'production' | 'cash'
type Range = 'today' | 'week' | 'month'

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
function monthStartStr() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)
}
function weekStartStr() {
  const d = new Date()
  const day = d.getDay() // 0 = Sunday
  const s = new Date(d)
  s.setDate(d.getDate() - day)
  return s.toISOString().slice(0, 10)
}
function rangeDates(range: Range): { from: string; to: string } {
  const to = todayStr()
  if (range === 'today') return { from: to, to }
  if (range === 'week') return { from: weekStartStr(), to }
  return { from: monthStartStr(), to }
}

function ReportsContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [tab, setTab] = useState<Tab>('sales')
  const [range, setRange] = useState<Range>('month')
  const { from, to } = rangeDates(range)
  const [group, setGroup] = useState<Group>('product')
  const [rows, setRows] = useState<Row[]>([])
  const [dayRows, setDayRows] = useState<Row[]>([])
  const [cashierRows, setCashierRows] = useState<Row[]>([])
  const [profit, setProfit] = useState<Record<string, any> | null>(null)
  const [paymentRows, setPaymentRows] = useState<Row[]>([])
  const [stock, setStock] = useState<any[]>([])
  const [production, setProduction] = useState<any[]>([])
  const [waste, setWaste] = useState<{ qty: number; unit_cost: number }[]>([])
  const [balances, setBalances] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [branchName, setBranchName] = useState('Basha Donuts')
  const printRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!db) return
    api(db).branch().then((b) => setBranchName(b.name)).catch(() => {})
  }, [db])

  useEffect(() => {
    if (!db) return
    setLoading(true)
    setError(null)
    const toExclusive = new Date(to + 'T00:00:00Z')
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1)

    const tasks: Promise<any>[] = []
    if (tab === 'sales') {
      tasks.push(
        api(db).salesReport(from, to, 'day').then(setDayRows),
        api(db).salesReport(from, to, 'employee').then(setCashierRows),
        api(db).salesReport(from, to, group).then(setRows)
      )
    } else if (tab === 'profit' && seeCosts) {
      tasks.push(
        api(db).profitReport(from, to).then(setProfit),
        api(db).salesReport(from, to, 'payment').then(setPaymentRows)
      )
    } else if (tab === 'inventory') {
      tasks.push(api(db).stockLevels().then(setStock))
    } else if (tab === 'production' && seeCosts) {
      tasks.push(
        api(db).productionInRange(from, to).then(setProduction),
        api(db).wasteInRange(from + 'T00:00:00Z', toExclusive.toISOString()).then(setWaste)
      )
    } else if (tab === 'cash') {
      tasks.push(api(db).employeeBalances().then(setBalances))
    }
    Promise.all(tasks)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, tab, from, to, group, seeCosts])

  const download = async (format: 'xlsx' | 'csv') => {
    if (!db) return
    const report = tab === 'cash' ? 'employee_cash' : tab === 'production' ? null : (tab as 'sales' | 'profit' | 'inventory')
    if (!report) {
      window.print()
      return
    }
    setExporting(true)
    try {
      const blob = await api(db).exportReport({ report, from, to, group, format, lang })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `basha-${report}-${from}-${to}.${format}`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setError(e.message ?? String(e))
    } finally {
      setExporting(false)
    }
  }

  const downloadPdf = async () => {
    if (!printRef.current) return
    setExportingPdf(true)
    setError(null)
    try {
      await exportElementToPdf(printRef.current, `basha-${tab}-${from}-${to}.pdf`)
    } catch (e: any) {
      setError(e.message ?? String(e))
    } finally {
      setExportingPdf(false)
    }
  }

  const totalRevenue = dayRows.reduce((s, r) => s + (r.revenue ?? 0), 0)
  const totalOrders = dayRows.reduce((s, r) => s + r.orders, 0)
  const maxDay = Math.max(1, ...dayRows.map((r) => r.revenue ?? 0))

  const stockByCategory = useMemo(() => {
    const raw = stock.filter((s) => s.item_type === 'raw')
    const map: Record<string, { name_en: string; name_ar: string; items: number; value: number }> = {}
    raw.forEach((s) => {
      const key = s.category_en ?? '—'
      if (!map[key]) map[key] = { name_en: s.category_en ?? '—', name_ar: s.category_ar ?? '—', items: 0, value: 0 }
      map[key].items += 1
      map[key].value += s.stock_value ?? 0
    })
    return Object.values(map)
  }, [stock])
  const stockTotalItems = stockByCategory.reduce((s, c) => s + c.items, 0)
  const stockTotalValue = stockByCategory.reduce((s, c) => s + c.value, 0)

  const productionAgg = useMemo(() => {
    const batches = production.reduce((s, p) => s + Number(p.batches), 0)
    const produced = production.reduce((s, p) => s + Number(p.actual_yield), 0)
    const expected = production.reduce((s, p) => s + Number(p.expected_yield), 0)
    const loss = expected - produced
    const lossPct = expected > 0 ? (loss / expected) * 100 : 0
    const wasteValue = Math.round(waste.reduce((s, w) => s - w.qty * w.unit_cost, 0))
    const byFlavor: Record<string, { name_en: string; name_ar: string; qty: number }> = {}
    production.forEach((p) => {
      const f = p.flavors
      const key = p.flavor_id
      if (!byFlavor[key]) byFlavor[key] = { name_en: f?.name_en ?? '—', name_ar: f?.name_ar ?? '—', qty: 0 }
      byFlavor[key].qty += Number(p.actual_yield)
    })
    const flavorList = Object.values(byFlavor).sort((a, b) => b.qty - a.qty)
    const maxFlavor = Math.max(1, ...flavorList.map((f) => f.qty))
    return { batches, produced, loss, lossPct, wasteValue, flavorList, maxFlavor }
  }, [production, waste])

  const rangeLabel = (r: Range) => t(r === 'today' ? 'rep_range_today' : r === 'week' ? 'rep_range_week' : 'rep_range_month')

  const tabs: { key: Tab; label: string; needsCosts?: boolean }[] = [
    { key: 'sales', label: t('rep_sales') },
    { key: 'profit', label: t('rep_profit'), needsCosts: true },
    { key: 'inventory', label: t('rep_tab_inventory') },
    { key: 'production', label: t('rep_tab_production'), needsCosts: true },
    { key: 'cash', label: t('rep_tab_cash') },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_reports')}</h1>
        <div className="flex gap-2 flex-wrap items-center">
          <div className="flex gap-0.5 p-1 rounded-xl" style={{ background: '#fff', border: '1.5px solid #E6CFC0' }}>
            {(['today', 'week', 'month'] as Range[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className="h-9 px-3 rounded-lg text-sm font-bold border-0 cursor-pointer"
                style={{ background: range === r ? '#2B1A12' : 'transparent', color: range === r ? '#fff' : '#2B1A12' }}
              >
                {rangeLabel(r)}
              </button>
            ))}
          </div>
          {tab !== 'production' && tab !== 'cash' && (
            <>
              <button className="basha-btn-secondary" disabled={exporting} onClick={() => download('xlsx')}>{t('rep_export_xlsx')}</button>
              <button className="basha-btn-secondary" disabled={exporting} onClick={() => download('csv')}>{t('rep_export_csv')}</button>
            </>
          )}
          <button className="basha-btn-primary" disabled={exportingPdf || loading} onClick={downloadPdf}>{t('rep_download_pdf')}</button>
        </div>
      </div>

      <nav aria-label={t('nav_reports')} className="flex flex-wrap gap-2">
        {tabs.filter((tb) => !tb.needsCosts || seeCosts).map((tb) => (
          <button
            key={tb.key}
            role="tab"
            aria-selected={tab === tb.key}
            onClick={() => setTab(tb.key)}
            className="h-11 px-4 rounded-full border-0 text-sm font-bold cursor-pointer"
            style={{ background: tab === tb.key ? '#2B1A12' : '#fff', color: tab === tb.key ? '#fff' : '#2B1A12' }}
          >
            {tb.label}
          </button>
        ))}
      </nav>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {loading && <p className="text-[#6E5446]">{t('loading')}</p>}

      {!loading && tab === 'sales' && (
        <>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_revenue')}</p>
              <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(totalRevenue, lang)}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_orders')}</p>
              <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{totalOrders}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_avg_ticket')}</p>
              <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{totalOrders > 0 ? formatShekel(Math.round(totalRevenue / totalOrders), lang) : '—'}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 items-start">
            <section className="basha-card" style={{ flex: '2 1 480px' }}>
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_sales_by_day')}</h2>
              {dayRows.length === 0 ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
                <div dir="ltr">
                  <div style={{ height: 180, marginTop: 16, display: 'flex', alignItems: 'flex-end', gap: 8, borderBottom: '1.5px solid #F1E2D6' }}>
                    {dayRows.map((r) => (
                      <div key={r.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, justifyContent: 'flex-end', height: '100%' }}>
                        <span style={{ fontSize: 11, color: '#6E5446' }}>{formatShekel(r.revenue ?? 0, 'en').replace('₪', '')}</span>
                        <div style={{ width: '100%', borderRadius: '8px 8px 0 0', background: (r.revenue ?? 0) === maxDay ? '#F26522' : '#F7B48F', height: `${Math.max(4, Math.round(((r.revenue ?? 0) / maxDay) * 140))}px` }} />
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    {dayRows.map((r) => <span key={r.key} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: '#6E5446' }}>{name(r.label_en, r.label_ar)}</span>)}
                  </div>
                </div>
              )}
            </section>
            <section className="flex flex-col gap-3" style={{ flex: '1 1 320px' }}>
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_by_cashier')}</h2>
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('rep_col_employee')}</th>
                    <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_orders')}</th>
                    <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_revenue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cashierRows.map((r) => (
                    <tr key={r.key} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <th scope="row" className="py-2.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{name(r.label_en, r.label_ar)}</th>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{r.orders}</td>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(r.revenue ?? 0, lang)}</td>
                    </tr>
                  ))}
                  {cashierRows.length === 0 && <tr><td colSpan={3} className="py-2.5 text-sm" style={{ color: '#6E5446' }}>{t('rep_no_data')}</td></tr>}
                </tbody>
              </table>
            </section>
          </div>

          <section className="basha-card overflow-x-auto flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_group')}</h2>
              <select className="basha-input" style={{ width: 200 }} value={group} onChange={(e) => setGroup(e.target.value as Group)}>
                <option value="product">{t('rep_by_product')}</option>
                <option value="flavor">{t('rep_by_flavor')}</option>
                <option value="employee">{t('rep_by_employee')}</option>
                <option value="payment">{t('rep_by_payment')}</option>
              </select>
            </div>
            {rows.length === 0 ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    {group !== 'payment' && <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_qty')}</th>}
                    <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_orders')}</th>
                    <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_revenue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(r.label_en, r.label_ar)}</td>
                      {group !== 'payment' && <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{r.qty ?? '—'}</td>}
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{r.orders}</td>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{r.revenue != null ? formatShekel(r.revenue, lang) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {!loading && tab === 'profit' && !seeCosts && <p className="text-[#6E5446]">{t('rep_need_costs')}</p>}

      {!loading && tab === 'profit' && seeCosts && profit && (
        <>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            {[
              [t('rep_revenue'), profit.revenue],
              [t('rep_cogs'), profit.cogs],
              [t('rep_gross_profit'), profit.gross_profit],
              [t('rep_expenses'), profit.expenses],
            ].map(([label, v]) => (
              <div key={label as string} className="basha-card">
                <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{label}</p>
                <p className="text-2xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(v as number, lang)}</p>
                {label === t('rep_gross_profit') && profit.gross_margin_pct != null && (
                  <p className="m-0 mt-0.5 text-sm font-semibold" style={{ color: '#1F5C36' }}>{profit.gross_margin_pct}% {t('rep_margin')}</p>
                )}
              </div>
            ))}
            <div className="basha-card" style={{ background: '#2B1A12', color: '#fff' }}>
              <p className="m-0 text-sm" style={{ color: '#E6CFC0' }}>{t('rep_net_profit')}</p>
              <p className="text-2xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums', color: '#FFD31A' }}>{formatShekel(profit.net_profit, lang)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 items-start">
            <section className="flex flex-col gap-2" style={{ flex: '2 1 560px', minWidth: 0 }}>
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_profit_by_product')}</h2>
              <div className="overflow-x-auto">
                {(!profit.by_product || profit.by_product.length === 0) ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
                  <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                        <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                        <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_qty')}</th>
                        <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_revenue')}</th>
                        <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_cogs')}</th>
                        <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('rep_gross_profit')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {profit.by_product.map((p: any) => (
                        <tr key={p.product_id} style={{ borderTop: '1px solid #F1E2D6' }}>
                          <td className="py-2.5 font-semibold">{name(p.name_en, p.name_ar)}</td>
                          <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{p.sold}</td>
                          <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.revenue, lang)}</td>
                          <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.cost, lang)}</td>
                          <td className="py-2.5 font-semibold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.profit, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
            <section className="basha-card flex flex-col gap-3" style={{ flex: '1 1 300px' }}>
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_payment_methods')}</h2>
              {(() => {
                const cash = paymentRows.find((r) => r.key === 'cash')?.revenue ?? 0
                const card = paymentRows.find((r) => r.key === 'card')?.revenue ?? 0
                const tot = cash + card || 1
                return (
                  <>
                    <div style={{ display: 'flex', height: 16, borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.round((cash / tot) * 100)}%`, background: '#F26522' }} />
                      <div style={{ width: `${Math.round((card / tot) * 100)}%`, background: '#2B1A12' }} />
                    </div>
                    <div className="flex justify-between text-sm flex-wrap gap-2">
                      <span><b style={{ color: '#C94A12' }}>■</b> {t('pos_pay_cash')} {Math.round((cash / tot) * 100)}% · {formatShekel(cash, lang)}</span>
                      <span><b>■</b> {t('exp_card')} {Math.round((card / tot) * 100)}% · {formatShekel(card, lang)}</span>
                    </div>
                  </>
                )
              })()}
              <hr style={{ border: 0, borderTop: '1px solid #F1E2D6', margin: '6px 0' }} />
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_expenses_in_period')}</h2>
              {(!profit.expenses_by_category || profit.expenses_by_category.length === 0) ? <p className="text-[#6E5446] text-sm m-0">{t('rep_no_data')}</p> : (
                profit.expenses_by_category.map((c: any, i: number) => (
                  <div key={i} className="flex justify-between text-sm py-1">
                    <span>{name(c.name_en, c.name_ar)}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(c.amount, lang)}</span>
                  </div>
                ))
              )}
              <a href="/expenses" className="text-sm font-semibold">{t('rep_open_expenses')}</a>
            </section>
          </div>
        </>
      )}

      {!loading && tab === 'inventory' && (
        <section className="flex flex-col gap-3">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <h2 className="m-0 font-brand font-bold text-xl">{t('rep_stock_value_by_category')}</h2>
            <a href="/inventory" className="text-sm font-semibold">{t('rep_open_inventory')}</a>
          </div>
          <div className="basha-card overflow-x-auto" style={{ maxWidth: 720, padding: 0 }}>
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="p-3 font-semibold">{t('rep_col_category')}</th>
                  <th className="p-3 font-semibold" style={{ textAlign: 'end' }}>{t('rep_col_items')}</th>
                  {seeCosts && <th className="p-3 font-semibold" style={{ textAlign: 'end' }}>{t('rep_col_value')}</th>}
                </tr>
              </thead>
              <tbody>
                {stockByCategory.map((c, i) => (
                  <tr key={i} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <th scope="row" className="p-3 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{name(c.name_en, c.name_ar)}</th>
                    <td className="p-3" style={{ textAlign: 'end' }}>{c.items}</td>
                    {seeCosts && <td className="p-3" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(c.value, lang)}</td>}
                  </tr>
                ))}
                {stockByCategory.length === 0 && <tr><td colSpan={3} className="p-3 text-sm" style={{ color: '#6E5446' }}>{t('rep_no_data')}</td></tr>}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="p-3 font-bold" style={{ textAlign: lang === 'ar' ? 'right' : 'left', background: '#FFE8DC' }}>{t('common_total')}</th>
                  <td className="p-3 font-bold" style={{ textAlign: 'end', background: '#FFE8DC' }}>{stockTotalItems}</td>
                  {seeCosts && <td className="p-3 font-bold" style={{ textAlign: 'end', background: '#FFE8DC', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(stockTotalValue, lang)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {!loading && tab === 'production' && !seeCosts && <p className="text-[#6E5446]">{t('rep_no_production_access')}</p>}

      {!loading && tab === 'production' && seeCosts && (
        <>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_batches')}</p>
              <p className="text-2xl font-extrabold mt-1.5">{productionAgg.batches}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_donuts_produced')}</p>
              <p className="text-2xl font-extrabold mt-1.5">{Math.round(productionAgg.produced).toLocaleString()}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_production_loss')}</p>
              <p className="text-2xl font-extrabold mt-1.5">{Math.round(productionAgg.loss)} · {productionAgg.lossPct.toFixed(1)}%</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_waste_value')}</p>
              <p className="text-2xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(productionAgg.wasteValue, lang)}</p>
            </div>
          </div>
          <section className="flex flex-col gap-2">
            <div className="flex justify-between items-center gap-2 flex-wrap">
              <h2 className="m-0 font-brand font-bold text-xl">{t('rep_produced_by_flavor')}</h2>
              <a href="/recipes" className="text-sm font-semibold">{t('rep_open_recipes')}</a>
            </div>
            <div className="basha-card flex flex-col gap-3" style={{ maxWidth: 720 }}>
              {productionAgg.flavorList.length === 0 ? <p className="text-[#6E5446] text-sm m-0">{t('rep_no_data')}</p> : productionAgg.flavorList.map((f, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">{name(f.name_en, f.name_ar)}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(f.qty).toLocaleString()}</span>
                  </div>
                  <div style={{ height: 10, borderRadius: 999, background: '#FFE8DC' }}>
                    <div style={{ height: 10, borderRadius: 999, background: '#F26522', width: `${Math.round((f.qty / productionAgg.maxFlavor) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {!loading && tab === 'cash' && (
        <section className="flex flex-col gap-3">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <h2 className="m-0 font-brand font-bold text-xl">{t('rep_tab_cash')}</h2>
            <a href="/employees" className="text-sm font-semibold">{t('rep_open_employees')}</a>
          </div>
          <div className="basha-card overflow-x-auto" style={{ maxWidth: 860, padding: 0 }}>
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="p-3 font-semibold">{t('rep_col_employee')}</th>
                  <th className="p-3 font-semibold">{t('rep_col_role')}</th>
                  <th className="p-3 font-semibold">{t('rep_col_open_shift')}</th>
                  <th className="p-3 font-semibold" style={{ textAlign: 'end' }}>{t('rep_col_balance')}</th>
                </tr>
              </thead>
              <tbody>
                {balances.map((b) => (
                  <tr key={b.employee_id} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <th scope="row" className="p-3 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{b.full_name}</th>
                    <td className="p-3">{name(b.role_en, b.role_ar)}</td>
                    <td className="p-3">{b.open_shift_id ? t('common_yes') : t('common_no')}</td>
                    <td className="p-3" style={{ textAlign: 'end', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: b.balance < 0 ? '#7A4A00' : '#2B1A12' }}>
                      <a href="/shift" style={{ color: 'inherit' }}>{formatShekel(b.balance, lang)}</a>
                    </td>
                  </tr>
                ))}
                {balances.length === 0 && <tr><td colSpan={4} className="p-3 text-sm" style={{ color: '#6E5446' }}>{t('rep_no_data')}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', top: 0, left: -99999, zIndex: -1 }} aria-hidden="true">
          <div ref={printRef}>
            <ReportPrintSheet
              tab={tab}
              lang={lang}
              t={t}
              branchName={branchName}
              from={from}
              to={to}
              rangeLabel={rangeLabel(range)}
              group={group}
              dayRows={dayRows}
              cashierRows={cashierRows}
              rows={rows}
              profit={profit}
              paymentRows={paymentRows}
              stockByCategory={stockByCategory}
              seeCosts={seeCosts}
              production={tab === 'production' ? productionAgg : undefined}
              balances={balances}
            />
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

export default function ReportsPage() {
  return (
    <RequirePermission perms={['reports_view']}>
      <ReportsContent />
    </RequirePermission>
  )
}
