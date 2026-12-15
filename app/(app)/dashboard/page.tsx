'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type DashboardData = {
  date: string
  sales: number
  orders: number
  avg_ticket: number | null
  cogs: number | null
  gross_profit: number | null
  donuts_sold: number
  by_hour: { hour: string; revenue: number }[]
  top_flavors: { flavor_id: string; name_en: string; name_ar: string; qty: number }[]
  low_stock: { item_id: string; name_en: string; name_ar: string; qty: number; unit: string; status: string }[]
  open_shifts: { employee_id: string; name: string; since: string; balance: number }[]
}

function DashboardContent() {
  const { db, whoami } = useAuth()
  const { t, lang } = useLang()
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!db) return
    let cancelled = false
    setLoading(true)
    api(db)
      .dashboard()
      .then((d) => {
        if (!cancelled) setData(d as DashboardData)
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [db])

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>
  if (error) return <p className="text-[#8E1F1F] font-semibold">{t('common_error')}: {error}</p>
  if (!data) return null

  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const maxBar = Math.max(1, ...data.by_hour.map((h) => h.revenue || 0))

  const kpis = [
    { label: t('dashboard_sales'), value: formatShekel(data.sales, lang), dark: false },
    { label: t('dashboard_orders'), value: String(data.orders), dark: false },
    { label: t('dashboard_avg_ticket'), value: data.avg_ticket != null ? formatShekel(data.avg_ticket, lang) : '—', dark: false },
    ...(data.gross_profit != null ? [{ label: t('dashboard_gross_profit'), value: formatShekel(data.gross_profit, lang), dark: false }] : []),
    { label: t('dashboard_donuts_sold'), value: String(data.donuts_sold), dark: true },
  ]

  const greeting = new Date().getHours() < 12 ? t('dashboard_good_morning') : t('dashboard_good_evening')
  const today = new Date().toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-4 items-end justify-between">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{today}</p>
          <h1 className="m-0 mt-0.5 font-brand font-extrabold" style={{ fontSize: 36 }}>{greeting}</h1>
        </div>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        {kpis.map((k) => (
          <div
            key={k.label}
            className="basha-card"
            style={k.dark ? { background: '#2B1A12', color: '#fff' } : undefined}
          >
            <p className="text-sm m-0" style={{ color: k.dark ? '#E6CFC0' : '#6E5446' }}>{k.label}</p>
            <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-4">
        <section className="basha-card" style={{ flex: '2 1 420px' }}>
          <h2 className="font-brand text-xl font-bold m-0 mb-3">{t('dashboard_by_hour')}</h2>
          {data.by_hour.length === 0 ? (
            <p className="text-[#6E5446] text-sm">{t('dashboard_no_data')}</p>
          ) : (
            <div dir="ltr" style={{ borderBottom: '1.5px solid #F1E2D6' }}>
              <div className="flex items-end gap-1.5" style={{ height: 180 }}>
                {data.by_hour.map((h) => (
                  <div key={h.hour} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
                    <span className="text-xs text-[#6E5446]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {h.revenue}
                    </span>
                    <div
                      className="w-full rounded-t-lg"
                      style={{ background: h.revenue === maxBar ? '#F26522' : '#F7B48F', height: `${Math.max(4, (h.revenue / maxBar) * 170)}px` }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-1.5 mt-2">
                {data.by_hour.map((h) => (
                  <span key={h.hour} className="flex-1 text-center text-xs" style={{ color: '#6E5446' }}>
                    {h.hour}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
        <section className="basha-card flex flex-col gap-3" style={{ flex: '1 1 260px' }}>
          <h2 className="font-brand text-xl font-bold m-0">{t('dashboard_top_flavors')}</h2>
          {data.top_flavors.length === 0 && <p className="text-[#6E5446] text-sm">{t('dashboard_no_data')}</p>}
          {(() => {
            const maxQty = Math.max(1, ...data.top_flavors.map((f) => f.qty))
            return data.top_flavors.map((f) => (
              <div key={f.flavor_id} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">{name(f.name_en, f.name_ar)}</span>
                  <span style={{ color: '#6E5446', fontVariantNumeric: 'tabular-nums' }}>{f.qty}</span>
                </div>
                <div className="rounded-full" style={{ height: 10, background: '#FFE8DC' }}>
                  <div className="rounded-full" style={{ height: 10, background: '#F26522', width: `${Math.round((f.qty / maxQty) * 100)}%` }} />
                </div>
              </div>
            ))
          })()}
        </section>
      </div>

      <div className="flex flex-wrap gap-4">
        <section className="basha-card" style={{ flex: '1 1 320px' }}>
          <h2 className="font-brand text-xl font-bold m-0 mb-2">{t('dashboard_low_stock')}</h2>
          {data.low_stock.length === 0 && <p className="text-[#6E5446] text-sm">{t('dashboard_no_data')}</p>}
          {data.low_stock.map((l) => (
            <div key={l.item_id} className="flex justify-between items-center py-2 border-b border-[#F1E2D6] text-sm last:border-0">
              <span>{name(l.name_en, l.name_ar)}</span>
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
                style={{ background: l.status === 'out' ? '#F9DADA' : '#FDEFCF', color: l.status === 'out' ? '#8E1F1F' : '#7A4A00' }}
              >
                {l.qty} {l.unit}
              </span>
            </div>
          ))}
        </section>
        <section className="basha-card" style={{ flex: '1 1 320px' }}>
          <h2 className="font-brand text-xl font-bold m-0 mb-2">{t('dashboard_open_shifts')}</h2>
          {data.open_shifts.length === 0 && <p className="text-[#6E5446] text-sm">{t('dashboard_no_data')}</p>}
          {data.open_shifts.map((s) => (
            <div key={s.employee_id} className="flex justify-between items-center py-2 border-b border-[#F1E2D6] text-sm last:border-0">
              <span>
                <b>{s.name}</b> · {t('dashboard_since')} {new Date(s.since).toLocaleTimeString(lang === 'ar' ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(s.balance, lang)}</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  return (
    <RequirePermission perms={['dashboard']}>
      <DashboardContent />
    </RequirePermission>
  )
}
