'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type Stocktake = {
  id: string
  code: string
  from_date: string
  to_date: string
  scope: 'raw' | 'finished' | 'both'
  status: 'counting' | 'approved' | 'cancelled'
  created_at: string
}
type Item = {
  id: string
  item_type: string
  name_en: string
  name_ar: string
  unit: string
  opening: number
  inflow: number
  outflow: number
  expected: number
  counted: number | null
  variance_qty: number
  unit_cost: number | null
  variance_value: number | null
}

const fq = (x: number) => {
  const r = Math.round(x * 1000) / 1000
  return r.toLocaleString(undefined, { maximumFractionDigits: 3 })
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
  const [toast, setToast] = useState<{ text: string; warn?: boolean } | null>(null)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [varOnly, setVarOnly] = useState(false)
  const [panel, setPanel] = useState<'new' | 'confirm' | null>(null)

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
        it.forEach((i: Item) => {
          if (i.counted != null) c[i.id] = String(i.counted)
        })
        setCounts(c)
      } else {
        setItems([])
        setCounts({})
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db])

  // ===== new stocktake panel =====
  const todayISO = new Date().toISOString().slice(0, 10)
  const [nf, setNf] = useState({ from: '', to: todayISO, scope: 'both' as 'raw' | 'finished' | 'both' })
  const [nErr, setNErr] = useState('')
  const openNew = () => {
    setNf({ from: open?.to_date ?? '', to: todayISO, scope: 'both' })
    setNErr('')
    setPanel('new')
  }
  const scopeLabel = (s: string) => t(s === 'raw' ? 'st_scope_raw' : s === 'finished' ? 'st_scope_finished' : 'st_scope_both')
  const startNew = async () => {
    if (!db) return
    if (!nf.from || !nf.to || nf.to < nf.from) {
      setNErr(t('st_bad_dates'))
      return
    }
    if (nf.to > todayISO) {
      setNErr(t('st_future_date'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(db).startStocktake(nf.from, nf.to, nf.scope)
      setPanel(null)
      setToast({ text: t('st_toast_started').replace('{code}', `ST-${nf.to.slice(0, 7)}`) })
      load()
    } catch (e: any) {
      setNErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const saveCount = async (itemId: string, value: string) => {
    if (!db) return
    try {
      await api(db).setStocktakeCount(itemId, value === '' || value == null ? null : Number(value))
    } catch (e: any) {
      setError(e.message)
      load()
    }
  }
  const onCountChange = (itemId: string, value: string) => {
    setCounts((c) => ({ ...c, [itemId]: value }))
  }
  const onCountBlur = (itemId: string) => {
    saveCount(itemId, counts[itemId] ?? '').then(() => load())
  }

  const fillRest = async () => {
    if (!db) return
    setBusy(true)
    try {
      const todo = items.filter((i) => counts[i.id] == null || counts[i.id] === '')
      for (const i of todo) {
        await api(db).setStocktakeCount(i.id, i.expected)
      }
      await load()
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
      const res: any = await api(db).approveStocktake(open.id)
      setPanel(null)
      setToast({ text: t('st_toast_approved').replace('{n}', String(res?.adjustments ?? res?.n ?? '')) })
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const doCancel = async () => {
    if (!db || !open) return
    if (typeof window !== 'undefined' && !window.confirm(t('st_confirm_cancel'))) return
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

  const n = items.filter((i) => counts[i.id] != null && counts[i.id] !== '').length
  const total = items.length
  const complete = total > 0 && n === total
  const progressPct = total > 0 ? Math.round((n / total) * 100) : 0
  const netVariance = items.reduce((a, i) => a + (i.variance_value ?? 0), 0)
  const adjCount = items.filter((i) => i.counted != null && i.variance_qty !== 0).length

  type StepState = 'done' | 'now' | 'todo'
  const steps: { label: string; state: StepState }[] = [
    { label: `1 · ${t('st_step_period')}`, state: 'done' },
    { label: `2 · ${t('st_step_counted')}`, state: complete ? 'done' : open ? 'now' : 'todo' },
    { label: `3 · ${t('st_step_review')}`, state: open?.status === 'approved' ? 'done' : complete && open ? 'now' : 'todo' },
    { label: `4 · ${t('st_step_locked')}`, state: 'todo' },
  ]
  const stepStyle = (s: 'done' | 'now' | 'todo') =>
    s === 'now' ? { background: '#2B1A12', color: '#fff' } : s === 'done' ? { background: '#DFF3E6', color: '#1F5C36' } : { background: '#fff', color: '#6E5446' }

  const shownItems = items.filter((i) => !varOnly || (i.counted != null && i.variance_qty !== 0))

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>
            {open ? t('st_kicker').replace('{code}', open.code).replace('{scope}', scopeLabel(open.scope)) : t('nav_stocktake')}
          </p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>
            {open ? `${open.from_date} → ${open.to_date}` : t('nav_stocktake')}
          </h1>
        </div>
        {approve && (
          <div className="flex gap-2.5 flex-wrap items-center">
            {open && (
              <button className="basha-btn-secondary" disabled={busy} onClick={doCancel}>
                {t('st_cancel_take')}
              </button>
            )}
            <button className="basha-btn-primary" disabled={busy} onClick={openNew}>
              + {t('st_new_title')}
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p role="status" className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm" style={toast.warn ? { background: '#FDEFCF', color: '#7A4A00' } : { background: '#DFF3E6', color: '#1F5C36' }}>
          {toast.text}
        </p>
      )}

      {!open && !approve && <p className="text-[#6E5446]">{t('st_no_open')}</p>}
      {!open && approve && <p className="text-[#6E5446]">{t('st_no_open')}</p>}

      {open && (
        <>
          <ol aria-label={t('nav_stocktake')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {steps.map((sp, i) => (
              <li key={i} className="rounded-full font-semibold text-xs" style={{ padding: '8px 14px', ...stepStyle(sp.state) }}>
                {sp.label}
              </li>
            ))}
          </ol>

          {open.status === 'approved' && (
            <p role="status" className="m-0 rounded-2xl px-4 py-3.5 font-semibold" style={{ background: '#DFF3E6', color: '#1F5C36' }}>
              {t('st_done_text').replace('{to}', open.to_date)}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5 items-center">
            <span className="font-bold">{t('st_progress').replace('{n}', String(n)).replace('{t}', String(total))}</span>
            <div className="rounded-full" style={{ flex: '1 1 160px', height: 10, background: '#FFE8DC' }}>
              <div className="rounded-full" style={{ height: 10, background: '#F26522', width: `${progressPct}%` }} />
            </div>
            {approve && (
              <button className="rounded-full font-semibold text-sm" style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: '1.5px solid #E6CFC0', background: '#fff', color: '#2B1A12' }} disabled={busy} onClick={fillRest}>
                {t('st_fill_rest')}
              </button>
            )}
            <button
              onClick={() => setVarOnly((v) => !v)}
              aria-pressed={varOnly}
              className="rounded-full font-semibold text-sm"
              style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: '1.5px solid #F5A524', background: varOnly ? '#FDEFCF' : '#fff', color: '#7A4A00' }}
            >
              {t('st_variances_only')}
            </button>
          </div>

          <section className="basha-card overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 900 }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="pb-2 font-semibold">{t('st_col_item')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_col_opening')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_col_received')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_col_used_waste')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_expected')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_col_counted')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('st_col_variance')}</th>
                  {seeCosts && <th className="pb-2 font-semibold">{t('st_col_value')}</th>}
                </tr>
              </thead>
              <tbody>
                {shownItems.map((i) => {
                  const has = i.counted != null
                  const varColor = !has ? '#6E5446' : i.variance_qty < 0 ? '#8E1F1F' : i.variance_qty > 0 ? '#7A4A00' : '#1F5C36'
                  return (
                    <tr key={i.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <th scope="row" className="py-2.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>
                        {name(i.name_en, i.name_ar)} <span className="font-normal" style={{ color: '#6E5446' }}>({i.unit})</span>
                      </th>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{fq(i.opening)}</td>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{fq(i.inflow)}</td>
                      <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{fq(i.outflow)}</td>
                      <td className="py-2.5 font-semibold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{fq(i.expected)}</td>
                      <td className="py-2.5" style={{ textAlign: 'end' }}>
                        <input
                          aria-label={`${t('st_col_counted')} ${name(i.name_en, i.name_ar)}`}
                          className="basha-input"
                          style={{ height: 38, width: 96, textAlign: 'end', borderColor: has ? '#E6CFC0' : '#F5A524' }}
                          inputMode="decimal"
                          disabled={!can('stocktake_count') || open.status === 'approved'}
                          value={counts[i.id] ?? ''}
                          onChange={(e) => onCountChange(i.id, e.target.value)}
                          onBlur={() => onCountBlur(i.id)}
                        />
                      </td>
                      <td className="py-2.5 font-bold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums', color: varColor }}>
                        {has ? (i.variance_qty > 0 ? '+' : '') + fq(i.variance_qty) : '—'}
                      </td>
                      {seeCosts && (
                        <td className="py-2.5 font-bold" style={{ fontVariantNumeric: 'tabular-nums', color: varColor }}>
                          {has && i.variance_value != null ? formatShekel(i.variance_value, lang) : '—'}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
              {seeCosts && (
                <tfoot>
                  <tr>
                    <th scope="row" className="pt-2.5 font-bold" style={{ textAlign: lang === 'ar' ? 'right' : 'left', background: '#FFE8DC' }}>
                      {t('st_net_variance')}
                    </th>
                    <td style={{ background: '#FFE8DC' }} />
                    <td style={{ background: '#FFE8DC' }} />
                    <td style={{ background: '#FFE8DC' }} />
                    <td style={{ background: '#FFE8DC' }} />
                    <td style={{ background: '#FFE8DC' }} />
                    <td style={{ background: '#FFE8DC' }} />
                    <td className="font-bold" style={{ background: '#FFE8DC', fontVariantNumeric: 'tabular-nums', color: netVariance < 0 ? '#8E1F1F' : '#1F5C36' }}>
                      {formatShekel(netVariance, lang)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </section>

          <div className="flex flex-wrap gap-3 justify-end items-center">
            {approve ? (
              <>
                <span className="text-sm" style={{ color: '#6E5446', marginInlineEnd: 'auto' }}>{t('st_formula_note')}</span>
                <button
                  className="basha-btn-primary"
                  disabled={open.status === 'approved' || !complete}
                  style={{ opacity: open.status === 'approved' || !complete ? 0.5 : 1 }}
                  onClick={() => setPanel('confirm')}
                >
                  {open.status === 'approved' ? t('st_approved_label') : t('st_approve_lock')}
                </button>
              </>
            ) : (
              <span className="text-sm" style={{ color: '#6E5446' }}>{t('st_baker_note')}</span>
            )}
          </div>
        </>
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
              {takes
                .filter((s) => s.status !== 'counting')
                .map((s) => (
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

      {/* ===== new stocktake slide-over ===== */}
      {panel === 'new' && (
        <SlideOver title={t('st_new_title')} onClose={() => setPanel(null)}>
          {open && (
            <p className="m-0 rounded-xl p-3 font-semibold" style={{ background: '#FDEFCF', color: '#7A4A00' }}>
              {t('st_new_replaces')}
            </p>
          )}
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('common_from')}>
              <input className="basha-input" type="date" value={nf.from} onChange={(e) => { setNf({ ...nf, from: e.target.value }); setNErr('') }} />
            </Field>
            <Field label={t('common_to')}>
              <input className="basha-input" type="date" value={nf.to} onChange={(e) => { setNf({ ...nf, to: e.target.value }); setNErr('') }} />
            </Field>
          </div>
          <Field label={t('st_scope')}>
            <div className="flex flex-wrap gap-2">
              {(['raw', 'finished', 'both'] as const).map((sc) => (
                <button
                  key={sc}
                  onClick={() => setNf({ ...nf, scope: sc })}
                  className="rounded-full font-semibold text-sm"
                  style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${nf.scope === sc ? '#F26522' : '#F1E2D6'}`, background: nf.scope === sc ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {scopeLabel(sc)}
                </button>
              ))}
            </div>
          </Field>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('st_lock_note')}</p>
          {nErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{nErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={startNew}>{t('st_start_counting')}</button>
            <button className="basha-btn-secondary" onClick={() => setPanel(null)}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== approve confirm slide-over ===== */}
      {panel === 'confirm' && open && (
        <SlideOver title={t('st_confirm_title')} onClose={() => setPanel(null)}>
          <p className="m-0" style={{ fontSize: 16, lineHeight: 1.6 }}>
            {t('st_confirm_body').replace('{n}', String(adjCount)).replace('{v}', formatShekel(netVariance, lang)).replace('{to}', open.to_date)}
          </p>
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={doApprove}>{t('st_approve_and_lock')}</button>
            <button className="basha-btn-secondary" onClick={() => setPanel(null)}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}
    </div>
  )
}

function SlideOver({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useLang()
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(18,18,18,.35)', zIndex: 30 }} />
      <section
        aria-label={title}
        className="flex flex-col gap-4 box-border overflow-auto"
        style={{ position: 'fixed', top: 0, bottom: 0, insetInlineEnd: 0, width: 'min(520px,100%)', background: '#fff', boxShadow: '0 0 40px rgba(43,26,18,.25)', padding: 28, zIndex: 31 }}
      >
        <div className="flex justify-between items-center gap-3">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 24 }}>{title}</h2>
          <button className="basha-btn-secondary flex-none" style={{ width: 46, padding: 0 }} aria-label={t('common_close')} onClick={onClose}>✕</button>
        </div>
        {children}
      </section>
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span style={{ color: '#6E5446', fontWeight: 600 }}>{label}</span>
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
