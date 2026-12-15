'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type Stocktake = { id: string; code: string; from_date: string; to_date: string; scope: string; status: 'counting' | 'approved' | 'cancelled'; created_at: string }
type Item = {
  id: string; item_type: string; name_en: string; name_ar: string; unit: string
  opening: number; inflow: number; outflow: number; expected: number; counted: number | null; variance_qty: number
  unit_cost: number | null; variance_value: number | null
}

function StocktakeContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const approve = can('stocktake_approve')
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [takes, setTakes] = useState<Stocktake[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [counts, setCounts] = useState<Record<string, string>>({})

  const open = takes.find((s) => s.status === 'counting') ?? null

  const load = async () => {
    if (!db) return
    setLoading(true)
    try {
      const st = await api(db).stocktakes()
      setTakes(st)
      const o = st.find((s: Stocktake) => s.status === 'counting')
      if (o) {
        const it = await api(db).stocktakeItems(o.id)
        setItems(it)
        const c: Record<string, string> = {}
        it.forEach((i: Item) => { if (i.counted != null) c[i.id] = String(i.counted) })
        setCounts(c)
      } else {
        setItems([])
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [db])

  const [form, setForm] = useState({ from: '', to: new Date().toISOString().slice(0, 10), scope: 'both' as 'raw' | 'finished' | 'both' })
  const startNew = async () => {
    if (!db || !form.from || !form.to) return
    setBusy(true)
    setError(null)
    try {
      await api(db).startStocktake(form.from, form.to, form.scope)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const saveCount = async (itemId: string) => {
    if (!db) return
    const v = counts[itemId]
    setBusy(true)
    try {
      await api(db).setStocktakeCount(itemId, v === '' || v == null ? null : Number(v))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const doApprove = async () => {
    if (!db || !open) return
    setBusy(true)
    setError(null)
    try {
      await api(db).approveStocktake(open.id)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const doCancel = async () => {
    if (!db || !open) return
    setBusy(true)
    try {
      await api(db).cancelStocktake(open.id)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5">
      <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_stocktake')}</h1>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}

      {!open && approve && (
        <section className="basha-card flex flex-wrap gap-3 items-end max-w-2xl">
          <Field label={t('common_from')}><input className="basha-input" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
          <Field label={t('common_to')}><input className="basha-input" type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
          <Field label={t('st_scope')}>
            <select className="basha-input" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as any })}>
              <option value="both">{t('st_scope_both')}</option>
              <option value="raw">{t('st_scope_raw')}</option>
              <option value="finished">{t('st_scope_finished')}</option>
            </select>
          </Field>
          <button className="basha-btn-primary" disabled={busy} onClick={startNew}>{t('st_start_new')}</button>
        </section>
      )}

      {!open && !approve && <p className="text-[#6E5446]">{t('st_no_open')}</p>}

      {open && (
        <section className="basha-card flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 font-brand font-bold text-xl">{open.code}</h2>
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{open.from_date} → {open.to_date}</p>
            </div>
            {approve && (
              <div className="flex gap-2">
                <button className="basha-btn-secondary" disabled={busy} onClick={doCancel}>{t('st_cancel_take')}</button>
                <button className="basha-btn-primary" disabled={busy} onClick={doApprove}>{t('st_approve')}</button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                  <th className="pb-2 font-semibold">{t('st_expected')}</th>
                  <th className="pb-2 font-semibold">{t('st_counted')}</th>
                  <th className="pb-2 font-semibold">{t('st_variance')}</th>
                  {seeCosts && <th className="pb-2 font-semibold">{t('st_variance_value')}</th>}
                  <th className="pb-2 font-semibold">{t('common_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <td className="py-2.5 font-semibold">{name(i.name_en, i.name_ar)}</td>
                    <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(i.expected).toLocaleString()} {i.unit}</td>
                    <td className="py-2.5">
                      <input
                        className="basha-input"
                        style={{ height: 36, width: 100 }}
                        type="number"
                        value={counts[i.id] ?? ''}
                        onChange={(e) => setCounts({ ...counts, [i.id]: e.target.value })}
                      />
                    </td>
                    <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums', color: i.variance_qty === 0 ? undefined : i.variance_qty < 0 ? '#8E1F1F' : '#7A4A00' }}>
                      {i.counted != null ? Number(i.variance_qty).toLocaleString() : '—'}
                    </td>
                    {seeCosts && <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{i.variance_value != null ? formatShekel(i.variance_value, lang) : '—'}</td>}
                    <td className="py-2.5"><button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} disabled={busy} onClick={() => saveCount(i.id)}>{t('st_enter_count')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {takes.filter((s) => s.status !== 'counting').length > 0 && (
        <section className="basha-card overflow-x-auto">
          <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('st_history')}</h2>
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('st_code')}</th>
                <th className="pb-2 font-semibold">{t('common_from')}</th>
                <th className="pb-2 font-semibold">{t('common_to')}</th>
                <th className="pb-2 font-semibold">{t('common_status')}</th>
              </tr>
            </thead>
            <tbody>
              {takes.filter((s) => s.status !== 'counting').map((s) => (
                <tr key={s.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="py-2">{s.code}</td>
                  <td className="py-2">{s.from_date}</td>
                  <td className="py-2">{s.to_date}</td>
                  <td className="py-2">{t(s.status === 'approved' ? 'st_status_approved' : 'st_status_cancelled')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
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

export default function StocktakePage() {
  return (
    <RequirePermission perms={['stocktake_count', 'stocktake_approve']}>
      <StocktakeContent />
    </RequirePermission>
  )
}
