'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Material = {
  id: string
  name_en: string
  name_ar: string
  base_unit: string
  purchase_unit: string
  conversion: number
  min_qty: number
  qty_on_hand: number
  avg_cost: number
  default_supplier_id: string | null
  category_id: string | null
  is_active: boolean
  material_categories: { name_en: string; name_ar: string } | null
}
type Supplier = { id: string; name: string; phone: string | null; balance: number; is_active: boolean }
type Category = { id: string; name_en: string; name_ar: string }
type Movement = { id: string; movement_type: string; qty: number; unit_cost: number; note: string | null; occurred_at: string }
type RecipeLink = { id: string; name_en: string; name_ar: string }

type Status = 'ok' | 'low' | 'out'

function statusOf(m: Material): Status {
  if (m.qty_on_hand <= 0 || m.qty_on_hand < m.min_qty * 0.25) return 'out'
  if (m.qty_on_hand < m.min_qty) return 'low'
  return 'ok'
}
const statusOrder: Record<Status, number> = { out: 0, low: 1, ok: 2 }

type PurchaseLine = { material_id: string; qty: string; unit_cost: string }

function InventoryContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [materials, setMaterials] = useState<Material[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [recipeItems, setRecipeItems] = useState<{ material_id: string; recipe: RecipeLink }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' } | null>(null)

  // table filters
  const [q, setQ] = useState('')
  const [catFilter, setCatFilter] = useState<string>('all')
  const [lowOnly, setLowOnly] = useState(false)

  // panels
  const [panel, setPanel] = useState<'purchase' | 'waste' | 'detail' | null>(null)
  const closeAll = () => setPanel(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([
      api(db).rawMaterials(),
      api(db).suppliers(),
      api(db).materialCategories(),
      db.from('recipe_items').select('material_id, recipes(id,name_en,name_ar)'),
    ])
      .then(([m, s, c, ri]) => {
        setMaterials(m as Material[])
        setSuppliers(s as Supplier[])
        setCategories(c as Category[])
        if (!ri.error && ri.data) {
          setRecipeItems(
            (ri.data as any[])
              .filter((row) => row.recipes)
              .map((row) => ({ material_id: row.material_id as string, recipe: row.recipes as RecipeLink }))
          )
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  const byId = useMemo(() => {
    const map: Record<string, Material> = {}
    materials.forEach((m) => (map[m.id] = m))
    return map
  }, [materials])

  const usedIn = (materialId: string) => recipeItems.filter((r) => r.material_id === materialId).map((r) => name(r.recipe.name_en, r.recipe.name_ar))

  const totalValue = materials.reduce((a, m) => a + m.qty_on_hand * m.avg_cost, 0)
  const lowCount = materials.filter((m) => statusOf(m) !== 'ok').length

  const shown = materials
    .filter((m) => (catFilter === 'all' || m.category_id === catFilter) && (!lowOnly || statusOf(m) !== 'ok') && (!q || name(m.name_en, m.name_ar).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => statusOrder[statusOf(a)] - statusOrder[statusOf(b)])
  const shownValue = shown.reduce((a, m) => a + m.qty_on_hand * m.avg_cost, 0)

  const statusStyle = (s: Status) =>
    s === 'out' ? { background: '#F9DADA', color: '#8E1F1F' } : s === 'low' ? { background: '#FDEFCF', color: '#7A4A00' } : { background: '#DFF3E6', color: '#1F5C36' }
  const statusLabel = (s: Status) => t(s === 'out' ? 'inv_status_out' : s === 'low' ? 'inv_status_low' : 'inv_status_ok')

  // ===== purchase panel =====
  const [pSupplier, setPSupplier] = useState<string | null>(null)
  const [pInvoice, setPInvoice] = useState('')
  const [pPaid, setPPaid] = useState(false)
  const [pLines, setPLines] = useState<PurchaseLine[]>([{ material_id: '', qty: '', unit_cost: '' }])
  const [pErr, setPErr] = useState('')

  const openPurchase = (materialId?: string) => {
    setPSupplier(null)
    setPInvoice('')
    setPPaid(false)
    setPErr('')
    setPLines([{ material_id: materialId ?? materials[0]?.id ?? '', qty: '1', unit_cost: '' }])
    setPanel('purchase')
  }
  const setLine = (i: number, patch: Partial<PurchaseLine>) => {
    setPLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
    setPErr('')
  }
  const pTotal = pLines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unit_cost) || 0), 0)
  const savePurchase = async () => {
    if (!db) return
    const valid = pLines.every((l) => l.material_id && Number(l.qty) > 0 && l.unit_cost !== '' && Number(l.unit_cost) >= 0)
    if (!valid || pLines.length === 0) {
      setPErr(t('inv_err_invalid_lines'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const items = pLines.map((l) => ({ material_id: l.material_id, qty: Number(l.qty), unit_cost: toAgorot(Number(l.unit_cost)) }))
      await api(db).receivePurchase(pSupplier, items, pInvoice || undefined, undefined, pPaid)
      setToast({ text: `${t('inv_toast_purchase_saved')} · ${pLines.length} ${t('inv_items_word')} · ${formatShekel(toAgorot(pTotal), lang)}`, tone: 'success' })
      closeAll()
      load()
    } catch (e: any) {
      setPErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== waste panel =====
  const [wMat, setWMat] = useState('')
  const [wQty, setWQty] = useState('')
  const [wReasonIdx, setWReasonIdx] = useState(-1)
  const [wOther, setWOther] = useState('')
  const [wErr, setWErr] = useState('')
  const reasonKeys = ['inv_reason_expired', 'inv_reason_spilled', 'inv_reason_quality'] as const

  const openWaste = (materialId?: string) => {
    setWMat(materialId ?? materials.find((m) => m.qty_on_hand > 0)?.id ?? materials[0]?.id ?? '')
    setWQty('')
    setWReasonIdx(-1)
    setWOther('')
    setWErr('')
    setPanel('waste')
  }
  const wMaterial = byId[wMat]
  const saveWaste = async () => {
    if (!db || !wMaterial) return
    const q2 = Number(wQty)
    if (!(q2 > 0)) {
      setWErr(t('inv_err_invalid_qty'))
      return
    }
    if (q2 > wMaterial.qty_on_hand) {
      setWErr(`${t('inv_err_too_much')} (${wMaterial.qty_on_hand.toLocaleString()} ${wMaterial.base_unit})`)
      return
    }
    const reason = wReasonIdx >= 0 ? t(reasonKeys[wReasonIdx]) : wOther.trim()
    if (!reason) {
      setWErr(t('inv_err_pick_reason'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(db).recordWaste('raw', wMaterial.id, q2, reason)
      setToast({ text: `${t('inv_toast_waste_saved')} · ${q2} ${wMaterial.base_unit} · ${name(wMaterial.name_en, wMaterial.name_ar)}`, tone: 'info' })
      closeAll()
      load()
    } catch (e: any) {
      setWErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== detail panel =====
  const [dMatId, setDMatId] = useState<string | null>(null)
  const [dMin, setDMin] = useState('')
  const [dMovements, setDMovements] = useState<Movement[]>([])
  const [dLoadingMoves, setDLoadingMoves] = useState(false)
  const dMaterial = dMatId ? byId[dMatId] : null

  const openDetail = (materialId: string) => {
    setDMatId(materialId)
    setDMin(String(byId[materialId]?.min_qty ?? ''))
    setPanel('detail')
    if (db) {
      setDLoadingMoves(true)
      api(db)
        .materialMovements(materialId, 10)
        .then((rows) => setDMovements(rows))
        .catch(() => setDMovements([]))
        .finally(() => setDLoadingMoves(false))
    }
  }
  const saveDetail = async () => {
    if (!db || !dMaterial) return
    const v = Number(dMin)
    if (!(v >= 0)) return
    setBusy(true)
    setError(null)
    try {
      await api(db).updateRawMaterial(dMaterial.id, { min_qty: v })
      setToast({ text: `${name(dMaterial.name_en, dMaterial.name_ar)} ${t('inv_toast_detail_saved')}`, tone: 'success' })
      closeAll()
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('inv_subtitle')}</p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_inventory')}</h1>
        </div>
        <div className="flex gap-2.5 flex-wrap items-center">
          <button className="basha-btn-secondary" onClick={() => openWaste()}>{t('inv_record_waste_btn')}</button>
          <button className="basha-btn-primary" onClick={() => openPurchase()}>+ {t('inv_new_purchase_title')}</button>
        </div>
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p
          role="status"
          className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm"
          style={toast.tone === 'success' ? { background: '#DFF3E6', color: '#1F5C36' } : { background: '#FDEFCF', color: '#7A4A00' }}
        >
          {toast.text}
        </p>
      )}

      {/* summary cards */}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))' }}>
        {seeCosts && (
          <div className="basha-card">
            <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('inv_total_value')}</p>
            <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28, fontVariantNumeric: 'tabular-nums' }}>{formatShekel(totalValue, lang)}</p>
          </div>
        )}
        <div className="basha-card">
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('inv_materials_tracked')}</p>
          <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28 }}>{materials.length}</p>
        </div>
        <button
          onClick={() => setLowOnly((v) => !v)}
          className="basha-card text-start"
          style={{ border: `2px solid ${lowOnly ? '#F5A524' : 'transparent'}`, background: '#FDEFCF', cursor: 'pointer', fontFamily: 'inherit' }}
        >
          <p className="m-0 text-sm" style={{ color: '#7A4A00' }}>{t('inv_below_min')}</p>
          <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28, color: '#7A4A00' }}>{lowCount} {t('inv_materials_word')}</p>
        </button>
      </div>

      {/* search + filters */}
      <div className="flex flex-wrap gap-2.5 items-center">
        <input className="basha-input" style={{ flex: '1 1 260px' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('inv_search_placeholder')} aria-label={t('inv_search_placeholder')} />
        <button
          onClick={() => setCatFilter('all')}
          className="rounded-full font-bold text-sm border-0"
          style={{ height: 44, padding: '0 16px', cursor: 'pointer', background: catFilter === 'all' ? '#2B1A12' : '#fff', color: catFilter === 'all' ? '#fff' : '#2B1A12' }}
        >
          {t('inv_all')}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCatFilter(c.id)}
            className="rounded-full font-bold text-sm border-0"
            style={{ height: 44, padding: '0 16px', cursor: 'pointer', background: catFilter === c.id ? '#2B1A12' : '#fff', color: catFilter === c.id ? '#fff' : '#2B1A12' }}
          >
            {name(c.name_en, c.name_ar)}
          </button>
        ))}
        <button
          onClick={() => setLowOnly((v) => !v)}
          aria-pressed={lowOnly}
          className="rounded-full font-bold text-sm"
          style={{ height: 44, padding: '0 16px', cursor: 'pointer', border: '1.5px solid #F5A524', background: lowOnly ? '#FDEFCF' : '#fff', color: '#7A4A00' }}
        >
          {t('inv_low_only')}
        </button>
      </div>

      {/* table */}
      <section className="basha-card overflow-x-auto">
        <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 900 }}>
          <thead>
            <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
              <th className="pb-2 font-semibold">{t('inv_col_material')}</th>
              <th className="pb-2 font-semibold">{t('inv_col_category')}</th>
              <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('inv_col_onhand')}</th>
              {seeCosts && <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('inv_avg_cost')}</th>}
              {seeCosts && <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('inv_stock_value')}</th>}
              <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('inv_min_qty')}</th>
              <th className="pb-2 font-semibold">{t('common_status')}</th>
              <th className="pb-2 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => {
              const s = statusOf(m)
              return (
                <tr key={m.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <th scope="row" className="py-2.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <button
                      onClick={() => openDetail(m.id)}
                      className="border-0 bg-transparent p-0 font-semibold cursor-pointer"
                      style={{ textDecoration: 'underline', textDecorationColor: '#E6CFC0', textUnderlineOffset: 4, color: '#2B1A12' }}
                    >
                      {name(m.name_en, m.name_ar)}
                    </button>
                  </th>
                  <td className="py-2.5" style={{ color: '#6E5446' }}>{m.material_categories ? name(m.material_categories.name_en, m.material_categories.name_ar) : '—'}</td>
                  <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{Number(m.qty_on_hand).toLocaleString()} {m.base_unit}</td>
                  {seeCosts && <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(m.avg_cost, lang)}</td>}
                  {seeCosts && <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(m.qty_on_hand * m.avg_cost, lang)}</td>}
                  <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums', color: '#6E5446' }}>{Number(m.min_qty).toLocaleString()} {m.base_unit}</td>
                  <td className="py-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={statusStyle(s)}>{statusLabel(s)}</span>
                  </td>
                  <td className="py-2.5">
                    <button
                      onClick={() => openPurchase(m.id)}
                      className="rounded-lg border-0 font-bold text-xs cursor-pointer"
                      style={{ height: 36, padding: '0 12px', background: s === 'ok' ? '#FFF8F2' : '#C94A12', color: s === 'ok' ? '#2B1A12' : '#fff' }}
                    >
                      {t('inv_buy')}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="pt-2.5 font-bold" style={{ textAlign: lang === 'ar' ? 'right' : 'left', background: '#FFE8DC' }}>{t('inv_total_row')}</th>
              <td style={{ background: '#FFE8DC' }} />
              <td style={{ background: '#FFE8DC' }} />
              {seeCosts && <td style={{ background: '#FFE8DC' }} />}
              {seeCosts && <td className="font-bold" style={{ textAlign: 'end', background: '#FFE8DC', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(shownValue, lang)}</td>}
              <td style={{ background: '#FFE8DC' }} />
              <td style={{ background: '#FFE8DC' }} />
              <td style={{ background: '#FFE8DC' }} />
            </tr>
          </tfoot>
        </table>
        {shown.length === 0 && <p className="text-center text-sm py-4 m-0" style={{ color: '#6E5446' }}>{t('inv_no_match')}</p>}
      </section>

      {/* ===== purchase slide-over ===== */}
      {panel === 'purchase' && (
        <SlideOver title={t('inv_new_purchase_title')} onClose={closeAll}>
          <Field label={t('inv_supplier_label')}>
            {suppliers.length === 0 ? (
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('inv_no_suppliers')}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {suppliers.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setPSupplier(s.id)}
                    className="rounded-full font-semibold text-sm"
                    style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${pSupplier === s.id ? '#F26522' : '#F1E2D6'}`, background: pSupplier === s.id ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label={t('inv_invoice_no')}>
            <input className="basha-input" value={pInvoice} onChange={(e) => setPInvoice(e.target.value)} placeholder="INV-2041" />
          </Field>

          {pLines.map((ln, i) => {
            const m = byId[ln.material_id]
            return (
              <div key={i} className="grid gap-2 items-end rounded-2xl p-3" style={{ gridTemplateColumns: '2fr 1fr 1.3fr auto', background: '#FFF8F2' }}>
                <Field label={t('inv_item_label')}>
                  <select className="basha-input" value={ln.material_id} onChange={(e) => setLine(i, { material_id: e.target.value })}>
                    <option value="">—</option>
                    {materials.map((mm) => <option key={mm.id} value={mm.id}>{name(mm.name_en, mm.name_ar)}</option>)}
                  </select>
                  {m && <span className="text-xs" style={{ color: '#6E5446' }}>{m.purchase_unit} = {Number(m.conversion).toLocaleString()} {m.base_unit}</span>}
                </Field>
                <Field label={t('inv_qty_label')}>
                  <input className="basha-input" inputMode="decimal" value={ln.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                </Field>
                <Field label={t('inv_unit_price_label')}>
                  <input className="basha-input" inputMode="decimal" value={ln.unit_cost} onChange={(e) => setLine(i, { unit_cost: e.target.value })} />
                  <span className="text-xs" style={{ color: '#6E5446' }}>= {formatShekel(toAgorot((Number(ln.qty) || 0) * (Number(ln.unit_cost) || 0)), lang)}</span>
                </Field>
                <button
                  onClick={() => pLines.length > 1 && setPLines(pLines.filter((_, j) => j !== i))}
                  aria-label={t('common_delete')}
                  className="rounded-xl border-0 font-bold text-lg cursor-pointer"
                  style={{ width: 44, height: 46, marginBottom: 2, background: '#F9DADA', color: '#8E1F1F' }}
                >
                  −
                </button>
              </div>
            )
          })}
          <button className="basha-btn-secondary self-start" style={{ alignSelf: 'flex-start' }} onClick={() => setPLines([...pLines, { material_id: materials[0]?.id ?? '', qty: '1', unit_cost: '' }])}>
            + {t('inv_add_line_title')}
          </button>

          <div className="flex justify-between items-center pt-3" style={{ borderTop: '1px dashed #E6CFC0' }}>
            <span className="font-semibold">{t('inv_purchase_total')}</span>
            <b style={{ fontSize: 24 }}>{formatShekel(toAgorot(pTotal), lang)}</b>
          </div>
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={pPaid} onChange={(e) => setPPaid(e.target.checked)} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('inv_paid_now')}
          </label>
          {pErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{pErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={savePurchase}>{t('inv_save_purchase')}</button>
            <button className="basha-btn-secondary" onClick={closeAll}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== waste slide-over ===== */}
      {panel === 'waste' && wMaterial && (
        <SlideOver title={t('inv_record_waste_btn')} onClose={closeAll}>
          <Field label={t('inv_col_material')}>
            <select className="basha-input" value={wMat} onChange={(e) => { setWMat(e.target.value); setWErr('') }}>
              {materials.map((mm) => <option key={mm.id} value={mm.id}>{name(mm.name_en, mm.name_ar)}</option>)}
            </select>
            <span className="text-sm" style={{ color: '#6E5446' }}>{wMaterial.qty_on_hand.toLocaleString()} {wMaterial.base_unit}</span>
          </Field>
          <Field label={`${t('inv_qty_label')} (${wMaterial.base_unit})`}>
            <input className="basha-input" inputMode="decimal" value={wQty} onChange={(e) => { setWQty(e.target.value); setWErr('') }} />
          </Field>
          <Field label={t('inv_reason_label')}>
            <div className="flex flex-wrap gap-2">
              {reasonKeys.map((rk, i) => (
                <button
                  key={rk}
                  onClick={() => { setWReasonIdx(i); setWErr('') }}
                  className="rounded-full font-semibold text-sm"
                  style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${wReasonIdx === i ? '#F26522' : '#F1E2D6'}`, background: wReasonIdx === i ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {t(rk)}
                </button>
              ))}
              <button
                onClick={() => { setWReasonIdx(-1); setWErr('') }}
                className="rounded-full font-semibold text-sm"
                style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${wReasonIdx === -1 && wOther !== '' ? '#F26522' : '#F1E2D6'}`, background: wReasonIdx === -1 && wOther !== '' ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
              >
                {t('inv_reason_other')}
              </button>
            </div>
            {wReasonIdx === -1 && (
              <input className="basha-input" value={wOther} onChange={(e) => { setWOther(e.target.value); setWErr('') }} placeholder={t('inv_waste_other_placeholder')} />
            )}
          </Field>
          {wErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{wErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="flex-1 rounded-xl border-0 font-bold text-white cursor-pointer" style={{ height: 46, background: '#C62F2F' }} disabled={busy} onClick={saveWaste}>{t('inv_save_waste')}</button>
            <button className="basha-btn-secondary" onClick={closeAll}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== detail slide-over ===== */}
      {panel === 'detail' && dMaterial && (
        <SlideOver
          title={name(dMaterial.name_en, dMaterial.name_ar)}
          subtitle={dMaterial.material_categories ? name(dMaterial.material_categories.name_en, dMaterial.material_categories.name_ar) : undefined}
          onClose={closeAll}
        >
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
            <div className="rounded-2xl p-3" style={{ background: '#FFF8F2' }}>
              <p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('inv_col_onhand')}</p>
              <p className="font-extrabold" style={{ margin: '2px 0 0', fontSize: 20 }}>{dMaterial.qty_on_hand.toLocaleString()} {dMaterial.base_unit}</p>
            </div>
            {seeCosts && (
              <div className="rounded-2xl p-3" style={{ background: '#FFF8F2' }}>
                <p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('inv_avg_cost')}</p>
                <p className="font-extrabold" style={{ margin: '2px 0 0', fontSize: 20 }}>{formatShekel(dMaterial.avg_cost, lang)}</p>
              </div>
            )}
            {seeCosts && (
              <div className="rounded-2xl p-3" style={{ background: '#FFF8F2' }}>
                <p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('inv_stock_value')}</p>
                <p className="font-extrabold" style={{ margin: '2px 0 0', fontSize: 20 }}>{formatShekel(dMaterial.qty_on_hand * dMaterial.avg_cost, lang)}</p>
              </div>
            )}
          </div>
          <p className="m-0 text-sm">
            <span style={{ color: '#6E5446' }}>{t('inv_used_in')}</span>{' '}
            {usedIn(dMaterial.id).length > 0 ? usedIn(dMaterial.id).join(lang === 'ar' ? '، ' : ', ') : t('inv_not_used')}
          </p>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('inv_purchase_unit')}>
              <div className="basha-input flex items-center" style={{ background: '#F8F1EB' }}>{dMaterial.purchase_unit}</div>
            </Field>
            <Field label={t('inv_units_per_purchase')}>
              <div className="basha-input flex items-center" style={{ background: '#F8F1EB', fontVariantNumeric: 'tabular-nums' }}>{Number(dMaterial.conversion).toLocaleString()} {dMaterial.base_unit}</div>
            </Field>
          </div>
          <Field label={`${t('inv_min_qty')} (${dMaterial.base_unit})`}>
            <input className="basha-input" inputMode="decimal" value={dMin} onChange={(e) => setDMin(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold" style={{ color: '#6E5446' }}>{t('inv_movements')}</span>
            {dLoadingMoves ? (
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('loading')}</p>
            ) : dMovements.length === 0 ? (
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('inv_no_movements')}</p>
            ) : (
              dMovements.map((mv) => (
                <div key={mv.id} className="flex justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm" style={{ background: '#FFF8F2' }}>
                  <span>{new Date(mv.occurred_at).toLocaleDateString(lang === 'ar' ? 'ar-PS' : 'en-IL')} · {mv.movement_type}{mv.note ? ` · ${mv.note}` : ''}</span>
                  <b style={{ color: mv.qty >= 0 ? '#1F5C36' : '#8E1F1F', fontVariantNumeric: 'tabular-nums' }}>{mv.qty >= 0 ? '+' : ''}{Number(mv.qty).toLocaleString()} {dMaterial.base_unit}</b>
                </div>
              ))
            )}
          </div>
          <div className="flex gap-2.5 flex-wrap" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveDetail}>{t('inv_save_changes')}</button>
            <button className="basha-btn-secondary" onClick={() => openPurchase(dMaterial.id)}>{t('inv_buy')}</button>
            <button className="basha-btn-secondary" style={{ color: '#8E1F1F' }} onClick={() => openWaste(dMaterial.id)}>{t('inv_record_waste_btn')}</button>
          </div>
        </SlideOver>
      )}
    </div>
  )
}

function SlideOver({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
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
          <div>
            {subtitle && <p className="m-0 text-sm font-semibold" style={{ color: '#6E5446' }}>{subtitle}</p>}
            <h2 className="m-0 font-brand font-bold" style={{ fontSize: 24 }}>{title}</h2>
          </div>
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

export default function InventoryPage() {
  return (
    <RequirePermission perms={['materials_manage']}>
      <InventoryContent />
    </RequirePermission>
  )
}
