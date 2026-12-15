'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type Group = 'day' | 'product' | 'flavor' | 'employee' | 'payment'
type Row = { key: string; label_en: string; label_ar: string; qty: number | null; orders: number; revenue: number | null }

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
function monthStartStr() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)
}

function ReportsContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [tab, setTab] = useState<'sales' | 'profit'>('sales')
  const [from, setFrom] = useState(monthStartStr())
  const [to, setTo] = useState(todayStr())
  const [group, setGroup] = useState<Group>('day')
  const [rows, setRows] = useState<Row[]>([])
  const [profit, setProfit] = useState<Record<string, any> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const loadSales = () => {
    if (!db) return
    setLoading(true)
    setError(null)
    api(db)
      .salesReport(from, to, group)
      .then(setRows)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  const loadProfit = () => {
    if (!db || !seeCosts) return
    setLoading(true)
    setError(null)
    api(db)
      .profitReport(from, to)
      .then(setProfit)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (tab === 'sales') loadSales()
    else loadProfit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, tab, from, to, group])

  const download = async (format: 'xlsx' | 'csv') => {
    if (!db) return
    setExporting(true)
    try {
      const blob = await api(db).exportReport({ report: tab, from, to, group, format, lang })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `basha-${tab}-${from}-${to}.${format}`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setError(e.message ?? String(e))
    } finally {
      setExporting(false)
    }
  }

  const totalRevenue = rows.reduce((s, r) => s + (r.revenue ?? 0), 0)
  const totalOrders = rows.reduce((s, r) => s + r.orders, 0)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_reports')}</h1>
        <div className="flex gap-1 p-1 rounded-xl" style={{ background: '#FFE8DC' }}>
          <button onClick={() => setTab('sales')} className="h-9 px-4 rounded-lg text-sm font-bold" style={{ background: tab === 'sales' ? '#F26522' : 'transparent', color: tab === 'sales' ? '#fff' : '#6E5446' }}>{t('rep_sales')}</button>
          {seeCosts && (
            <button onClick={() => setTab('profit')} className="h-9 px-4 rounded-lg text-sm font-bold" style={{ background: tab === 'profit' ? '#F26522' : 'transparent', color: tab === 'profit' ? '#fff' : '#6E5446' }}>{t('rep_profit')}</button>
          )}
        </div>
      </div>

      <section className="basha-card flex flex-wrap gap-3 items-end">
        <Field label={t('common_from')}><input className="basha-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('common_to')}><input className="basha-input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        {tab === 'sales' && (
          <Field label={t('rep_group')}>
            <select className="basha-input" value={group} onChange={(e) => setGroup(e.target.value as Group)}>
              <option value="day">{t('rep_by_day')}</option>
              <option value="product">{t('rep_by_product')}</option>
              <option value="flavor">{t('rep_by_flavor')}</option>
              <option value="employee">{t('rep_by_employee')}</option>
              <option value="payment">{t('rep_by_payment')}</option>
            </select>
          </Field>
        )}
        <div className="flex gap-2">
          <button className="basha-btn-secondary" disabled={exporting} onClick={() => download('xlsx')}>{t('rep_export')} ({t('rep_export_xlsx')})</button>
          <button className="basha-btn-secondary" disabled={exporting} onClick={() => download('csv')}>{t('rep_export')} ({t('rep_export_csv')})</button>
        </div>
      </section>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {loading && <p className="text-[#6E5446]">{t('loading')}</p>}

      {!loading && tab === 'sales' && (
        <>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_revenue')}</p>
              <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(totalRevenue, lang)}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_orders')}</p>
              <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{totalOrders}</p>
            </div>
          </div>
          <section className="basha-card overflow-x-auto">
            {rows.length === 0 ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    {group !== 'payment' && <th className="pb-2 font-semibold">{t('rep_qty')}</th>}
                    <th className="pb-2 font-semibold">{t('rep_orders')}</th>
                    <th className="pb-2 font-semibold">{t('rep_revenue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(r.label_en, r.label_ar)}</td>
                      {group !== 'payment' && <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.qty ?? '—'}</td>}
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.orders}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.revenue != null ? formatShekel(r.revenue, lang) : '—'}</td>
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
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            {[
              [t('rep_revenue'), profit.revenue],
              [t('rep_cogs'), profit.cogs],
              [t('rep_gross_profit'), profit.gross_profit],
              [t('rep_expenses'), profit.expenses],
              [t('rep_net_profit'), profit.net_profit],
            ].map(([label, v]) => (
              <div key={label as string} className="basha-card">
                <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{label}</p>
                <p className="text-2xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(v as number, lang)}</p>
              </div>
            ))}
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rep_margin')}</p>
              <p className="text-2xl font-extrabold mt-1.5">{profit.gross_margin_pct != null ? `${profit.gross_margin_pct}%` : '—'}</p>
            </div>
          </div>

          <section className="basha-card overflow-x-auto">
            <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('rep_by_product')}</h2>
            {(!profit.by_product || profit.by_product.length === 0) ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    <th className="pb-2 font-semibold">{t('rep_qty')}</th>
                    <th className="pb-2 font-semibold">{t('rep_revenue')}</th>
                    <th className="pb-2 font-semibold">{t('rep_cogs')}</th>
                    <th className="pb-2 font-semibold">{t('rep_gross_profit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {profit.by_product.map((p: any) => (
                    <tr key={p.product_id} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(p.name_en, p.name_ar)}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{p.sold}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.revenue, lang)}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.cost, lang)}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.profit, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="basha-card overflow-x-auto">
            <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('rep_by_category')}</h2>
            {(!profit.expenses_by_category || profit.expenses_by_category.length === 0) ? <p className="text-[#6E5446] text-sm">{t('rep_no_data')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <tbody>
                  {profit.expenses_by_category.map((c: any, i: number) => (
                    <tr key={i} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(c.name_en, c.name_ar)}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums', textAlign: lang === 'ar' ? 'left' : 'right' }}>{formatShekel(c.amount, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm" style={{ flex: '1 1 160px' }}>
      <span style={{ color: '#6E5446' }}>{label}</span>
      {children}
    </label>
  )
}

export default function ReportsPage() {
  return (
    <RequirePermission perms={['reports_view']}>
      <ReportsContent />
    </RequirePermission>
  )
}
