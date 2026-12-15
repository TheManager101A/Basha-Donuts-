'use client'
import { useEffect, useState } from 'react'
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

function statusOf(m: Material): 'ok' | 'low' | 'out' {
  if (m.qty_on_hand <= 0) return 'out'
  if (m.qty_on_hand < m.min_qty) return 'low'
  return 'ok'
}

function InventoryContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [materials, setMaterials] = useState<Material[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'materials' | 'purchase' | 'waste'>('materials')
  const [showAddMaterial, setShowAddMaterial] = useState(false)
  const [showAddSupplier, setShowAddSupplier] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).rawMaterials(), api(db).suppliers(), api(db).materialCategories()])
      .then(([m, s, c]) => {
        setMaterials(m as Material[])
        setSuppliers(s as Supplier[])
        setCategories(c as Category[])
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  // add material form
  const [newMat, setNewMat] = useState({ name_en: '', name_ar: '', category_id: '', base_unit: 'g', purchase_unit: '', conversion: '1', min_qty: '0', default_supplier_id: '' })
  const submitMaterial = async () => {
    if (!db || !newMat.name_en || !newMat.name_ar || !newMat.purchase_unit) return
    setBusy(true)
    setError(null)
    try {
      await api(db).addRawMaterial({
        name_en: newMat.name_en,
        name_ar: newMat.name_ar,
        category_id: newMat.category_id || null,
        base_unit: newMat.base_unit,
        purchase_unit: newMat.purchase_unit,
        conversion: Number(newMat.conversion) || 1,
        min_qty: Number(newMat.min_qty) || 0,
        default_supplier_id: newMat.default_supplier_id || null,
      })
      setNewMat({ name_en: '', name_ar: '', category_id: '', base_unit: 'g', purchase_unit: '', conversion: '1', min_qty: '0', default_supplier_id: '' })
      setShowAddMaterial(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  // add supplier
  const [newSup, setNewSup] = useState({ name: '', phone: '' })
  const submitSupplier = async () => {
    if (!db || !newSup.name) return
    setBusy(true)
    try {
      await api(db).addSupplier(newSup.name, newSup.phone || undefined)
      setNewSup({ name: '', phone: '' })
      setShowAddSupplier(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  // purchase form
  const [purchase, setPurchase] = useState<{ supplier_id: string; invoice_no: string; items: { material_id: string; qty: string; unit_cost: string }[] }>({
    supplier_id: '',
    invoice_no: '',
    items: [{ material_id: '', qty: '', unit_cost: '' }],
  })
  const purchaseTotal = purchase.items.reduce((s, it) => s + (Number(it.qty) || 0) * toAgorot(Number(it.unit_cost) || 0), 0)
  const submitPurchase = async () => {
    if (!db) return
    const items = purchase.items
      .filter((it) => it.material_id && Number(it.qty) > 0)
      .map((it) => ({ material_id: it.material_id, qty: Number(it.qty), unit_cost: toAgorot(Number(it.unit_cost) || 0) }))
    if (items.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await api(db).receivePurchase(purchase.supplier_id || null, items, purchase.invoice_no || undefined)
      setPurchase({ supplier_id: '', invoice_no: '', items: [{ material_id: '', qty: '', unit_cost: '' }] })
      setNotice(t('common_success'))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  // waste form
  const [waste, setWaste] = useState({ material_id: '', qty: '', reason: '' })
  const submitWaste = async () => {
    if (!db || !waste.material_id || !waste.qty || !waste.reason) return
    setBusy(true)
    setError(null)
    try {
      await api(db).recordWaste('raw', waste.material_id, Number(waste.qty), waste.reason)
      setWaste({ material_id: '', qty: '', reason: '' })
      setNotice(t('common_success'))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  const statusStyle = (s: 'ok' | 'low' | 'out') =>
    s === 'out'
      ? { background: '#F9DADA', color: '#8E1F1F' }
      : s === 'low'
        ? { background: '#FDEFCF', color: '#7A4A00' }
        : { background: '#DFF3E6', color: '#1F5C36' }
  const statusLabel = (s: 'ok' | 'low' | 'out') => t(s === 'out' ? 'inv_status_out' : s === 'low' ? 'inv_status_low' : 'inv_status_ok')

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_inventory')}</h1>
        <div className="flex gap-1 p-1 rounded-xl" style={{ background: '#FFE8DC' }}>
          {(['materials', 'purchase', 'waste'] as const).map((tb) => (
            <button
              key={tb}
              onClick={() => setTab(tb)}
              className="h-9 px-4 rounded-lg text-sm font-bold"
              style={{ background: tab === tb ? '#F26522' : 'transparent', color: tab === tb ? '#fff' : '#6E5446' }}
            >
              {tb === 'materials' ? t('inv_materials') : tb === 'purchase' ? t('inv_receive_purchase') : t('inv_record_waste')}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {notice && <p className="text-[#1F5C36] text-sm font-semibold">{notice}</p>}

      {tab === 'materials' && (
        <>
          <div className="flex justify-end gap-2">
            <button className="basha-btn-secondary" onClick={() => setShowAddSupplier((v) => !v)}>{t('inv_new_supplier')}</button>
            <button className="basha-btn-primary" onClick={() => setShowAddMaterial((v) => !v)}>{t('inv_add_material')}</button>
          </div>

          {showAddSupplier && (
            <section className="basha-card flex flex-wrap gap-3 items-end">
              <Field label={t('common_name_en') + ' / ' + t('common_name_ar')}>
                <input className="basha-input" value={newSup.name} onChange={(e) => setNewSup({ ...newSup, name: e.target.value })} />
              </Field>
              <Field label={t('common_phone')}>
                <input className="basha-input" value={newSup.phone} onChange={(e) => setNewSup({ ...newSup, phone: e.target.value })} />
              </Field>
              <button className="basha-btn-primary" disabled={busy || !newSup.name} onClick={submitSupplier}>{t('common_save')}</button>
            </section>
          )}

          {showAddMaterial && (
            <section className="basha-card flex flex-col gap-3">
              <div className="flex flex-wrap gap-3">
                <Field label={t('common_name_en')}><input className="basha-input" value={newMat.name_en} onChange={(e) => setNewMat({ ...newMat, name_en: e.target.value })} /></Field>
                <Field label={t('common_name_ar')}><input className="basha-input" value={newMat.name_ar} onChange={(e) => setNewMat({ ...newMat, name_ar: e.target.value })} /></Field>
                <Field label={t('inv_category')}>
                  <select className="basha-input" value={newMat.category_id} onChange={(e) => setNewMat({ ...newMat, category_id: e.target.value })}>
                    <option value="">{t('common_none')}</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{name(c.name_en, c.name_ar)}</option>)}
                  </select>
                </Field>
                <Field label={t('inv_base_unit')}>
                  <select className="basha-input" value={newMat.base_unit} onChange={(e) => setNewMat({ ...newMat, base_unit: e.target.value })}>
                    {['g', 'kg', 'ml', 'L', 'piece'].map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
                <Field label={t('inv_purchase_unit')}><input className="basha-input" placeholder="bag 25 kg" value={newMat.purchase_unit} onChange={(e) => setNewMat({ ...newMat, purchase_unit: e.target.value })} /></Field>
                <Field label={t('inv_conversion')}><input className="basha-input" type="number" value={newMat.conversion} onChange={(e) => setNewMat({ ...newMat, conversion: e.target.value })} /></Field>
                <Field label={t('inv_min_qty')}><input className="basha-input" type="number" value={newMat.min_qty} onChange={(e) => setNewMat({ ...newMat, min_qty: e.target.value })} /></Field>
                <Field label={t('inv_supplier')}>
                  <select className="basha-input" value={newMat.default_supplier_id} onChange={(e) => setNewMat({ ...newMat, default_supplier_id: e.target.value })}>
                    <option value="">{t('common_none')}</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
              </div>
              <div>
                <button className="basha-btn-primary" disabled={busy} onClick={submitMaterial}>{t('common_save')}</button>
              </div>
            </section>
          )}

          <section className="basha-card overflow-x-auto">
            {materials.length === 0 ? (
              <p className="text-[#6E5446] text-sm">{t('inv_no_materials')}</p>
            ) : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    <th className="pb-2 font-semibold">{t('inv_category')}</th>
                    <th className="pb-2 font-semibold">{t('inv_on_hand')}</th>
                    <th className="pb-2 font-semibold">{t('inv_min_qty')}</th>
                    {seeCosts && <th className="pb-2 font-semibold">{t('inv_avg_cost')}</th>}
                    {seeCosts && <th className="pb-2 font-semibold">{t('inv_stock_value')}</th>}
                    <th className="pb-2 font-semibold">{t('common_status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m) => {
                    const st = statusOf(m)
                    return (
                      <tr key={m.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                        <td className="py-2.5 font-semibold">{name(m.name_en, m.name_ar)}</td>
                        <td className="py-2.5" style={{ color: '#6E5446' }}>{m.material_categories ? name(m.material_categories.name_en, m.material_categories.name_ar) : '—'}</td>
                        <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(m.qty_on_hand).toLocaleString()} {m.base_unit}</td>
                        <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums', color: '#6E5446' }}>{Number(m.min_qty).toLocaleString()} {m.base_unit}</td>
                        {seeCosts && <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(m.avg_cost, lang)}</td>}
                        {seeCosts && <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(m.qty_on_hand * m.avg_cost, lang)}</td>}
                        <td className="py-2.5">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={statusStyle(st)}>{statusLabel(st)}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {tab === 'purchase' && (
        <section className="basha-card flex flex-col gap-3 max-w-2xl">
          <h2 className="m-0 font-brand font-bold text-xl">{t('inv_receive_purchase')}</h2>
          <div className="flex flex-wrap gap-3">
            <Field label={t('inv_supplier')}>
              <select className="basha-input" value={purchase.supplier_id} onChange={(e) => setPurchase({ ...purchase, supplier_id: e.target.value })}>
                <option value="">{t('common_none')}</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label={t('inv_invoice_no')}>
              <input className="basha-input" value={purchase.invoice_no} onChange={(e) => setPurchase({ ...purchase, invoice_no: e.target.value })} />
            </Field>
          </div>
          <h3 className="m-0 text-sm font-semibold" style={{ color: '#6E5446' }}>{t('inv_purchase_items')}</h3>
          {purchase.items.map((it, i) => (
            <div key={i} className="flex flex-wrap gap-2 items-end">
              <select
                className="basha-input"
                style={{ flex: '2 1 160px' }}
                value={it.material_id}
                onChange={(e) => setPurchase({ ...purchase, items: purchase.items.map((x, j) => (j === i ? { ...x, material_id: e.target.value } : x)) })}
              >
                <option value="">{t('rec_material')}</option>
                {materials.map((m) => <option key={m.id} value={m.id}>{name(m.name_en, m.name_ar)}</option>)}
              </select>
              <input
                className="basha-input"
                style={{ flex: '1 1 120px' }}
                type="number"
                placeholder={t('inv_qty_purchase_units')}
                value={it.qty}
                onChange={(e) => setPurchase({ ...purchase, items: purchase.items.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) })}
              />
              <input
                className="basha-input"
                style={{ flex: '1 1 120px' }}
                type="number"
                placeholder={t('inv_unit_cost')}
                value={it.unit_cost}
                onChange={(e) => setPurchase({ ...purchase, items: purchase.items.map((x, j) => (j === i ? { ...x, unit_cost: e.target.value } : x)) })}
              />
            </div>
          ))}
          <button className="basha-btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setPurchase({ ...purchase, items: [...purchase.items, { material_id: '', qty: '', unit_cost: '' }] })}>
            {t('inv_add_item')}
          </button>
          <div className="flex justify-between items-baseline pt-2" style={{ borderTop: '1px dashed #E6CFC0' }}>
            <span className="font-semibold">{t('common_total')}</span>
            <b style={{ fontSize: 22 }}>{formatShekel(purchaseTotal, lang)}</b>
          </div>
          <button className="basha-btn-primary" style={{ height: 52 }} disabled={busy} onClick={submitPurchase}>{t('common_save')}</button>
        </section>
      )}

      {tab === 'waste' && (
        <section className="basha-card flex flex-col gap-3 max-w-md">
          <h2 className="m-0 font-brand font-bold text-xl">{t('inv_record_waste')}</h2>
          <select className="basha-input" value={waste.material_id} onChange={(e) => setWaste({ ...waste, material_id: e.target.value })}>
            <option value="">{t('rec_material')}</option>
            {materials.map((m) => <option key={m.id} value={m.id}>{name(m.name_en, m.name_ar)}</option>)}
          </select>
          <input className="basha-input" type="number" placeholder={t('inv_waste_qty')} value={waste.qty} onChange={(e) => setWaste({ ...waste, qty: e.target.value })} />
          <textarea className="basha-input" style={{ height: 80 }} placeholder={t('inv_waste_reason')} value={waste.reason} onChange={(e) => setWaste({ ...waste, reason: e.target.value })} />
          <button className="basha-btn-primary" disabled={busy || !waste.material_id || !waste.qty || !waste.reason} onClick={submitWaste}>{t('common_save')}</button>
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

export default function InventoryPage() {
  return (
    <RequirePermission perms={['materials_manage']}>
      <InventoryContent />
    </RequirePermission>
  )
}
