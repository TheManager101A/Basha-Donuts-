'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Product = {
  id: string
  name_en: string
  name_ar: string
  category: 'donuts' | 'boxes' | 'drinks' | 'other'
  price: number
  stock_mode: 'to_stock' | 'to_order'
  pieces_per_unit: number
  uses_flavor_price: boolean
  recipe_id: string | null
  packaging_material_id: string | null
  is_active: boolean
}
type Flavor = { id: string; name_en: string; name_ar: string; extra_price: number; color: string; topping_recipe_id: string | null; is_active: boolean; sort_order: number }

function ProductsContent() {
  const { db } = useAuth()
  const { t, lang } = useLang()
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [tab, setTab] = useState<'products' | 'flavors'>('products')
  const [products, setProducts] = useState<Product[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [recipes, setRecipes] = useState<any[]>([])
  const [materials, setMaterials] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).products(), api(db).flavors(), api(db).recipes(), api(db).rawMaterials()])
      .then(([p, f, r, m]) => {
        setProducts(p)
        setFlavors(f)
        setRecipes(r)
        setMaterials(m)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  // product editor
  const [editingP, setEditingP] = useState<Product | null>(null)
  const [showNewP, setShowNewP] = useState(false)
  const blankP = { name_en: '', name_ar: '', category: 'donuts' as Product['category'], price: '', stock_mode: 'to_stock' as Product['stock_mode'], pieces_per_unit: '1', uses_flavor_price: false, recipe_id: '', packaging_material_id: '' }
  const [pForm, setPForm] = useState(blankP)

  const openEditP = (p: Product) => {
    setEditingP(p)
    setShowNewP(false)
    setPForm({
      name_en: p.name_en, name_ar: p.name_ar, category: p.category, price: String(p.price / 100),
      stock_mode: p.stock_mode, pieces_per_unit: String(p.pieces_per_unit), uses_flavor_price: p.uses_flavor_price,
      recipe_id: p.recipe_id ?? '', packaging_material_id: p.packaging_material_id ?? '',
    })
  }
  const openNewP = () => { setEditingP(null); setShowNewP(true); setPForm(blankP) }

  const saveProduct = async () => {
    if (!db || !pForm.name_en || !pForm.name_ar) return
    setBusy(true)
    setError(null)
    try {
      const patch = {
        name_en: pForm.name_en,
        name_ar: pForm.name_ar,
        category: pForm.category,
        price: toAgorot(Number(pForm.price) || 0),
        stock_mode: pForm.stock_mode,
        pieces_per_unit: Number(pForm.pieces_per_unit) || 0,
        uses_flavor_price: pForm.uses_flavor_price,
        recipe_id: pForm.stock_mode === 'to_order' ? pForm.recipe_id || null : null,
        packaging_material_id: pForm.packaging_material_id || null,
      }
      if (editingP) await api(db).updateProduct(editingP.id, patch)
      else await api(db).addProduct(patch)
      setEditingP(null)
      setShowNewP(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const toggleActiveP = async (p: Product) => {
    if (!db) return
    await api(db).updateProduct(p.id, { is_active: !p.is_active })
    load()
  }

  // flavor editor
  const [editingF, setEditingF] = useState<Flavor | null>(null)
  const [showNewF, setShowNewF] = useState(false)
  const blankF = { name_en: '', name_ar: '', extra_price: '0', color: '#F26522', topping_recipe_id: '' }
  const [fForm, setFForm] = useState(blankF)
  const toppingRecipes = recipes.filter((r: any) => r.type === 'topping')

  const openEditF = (f: Flavor) => {
    setEditingF(f)
    setShowNewF(false)
    setFForm({ name_en: f.name_en, name_ar: f.name_ar, extra_price: String(f.extra_price / 100), color: f.color, topping_recipe_id: f.topping_recipe_id ?? '' })
  }
  const openNewF = () => { setEditingF(null); setShowNewF(true); setFForm(blankF) }

  const saveFlavor = async () => {
    if (!db || !fForm.name_en || !fForm.name_ar) return
    setBusy(true)
    setError(null)
    try {
      const patch = {
        name_en: fForm.name_en,
        name_ar: fForm.name_ar,
        extra_price: toAgorot(Number(fForm.extra_price) || 0),
        color: fForm.color,
        topping_recipe_id: fForm.topping_recipe_id || null,
      }
      if (editingF) await api(db).updateFlavor(editingF.id, patch)
      else await api(db).addFlavor(patch)
      setEditingF(null)
      setShowNewF(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const toggleActiveF = async (f: Flavor) => {
    if (!db) return
    await api(db).updateFlavor(f.id, { is_active: !f.is_active })
    load()
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_products')}</h1>
        <div className="flex gap-1 p-1 rounded-xl" style={{ background: '#FFE8DC' }}>
          {(['products', 'flavors'] as const).map((tb) => (
            <button key={tb} onClick={() => setTab(tb)} className="h-9 px-4 rounded-lg text-sm font-bold" style={{ background: tab === tb ? '#F26522' : 'transparent', color: tab === tb ? '#fff' : '#6E5446' }}>
              {tb === 'products' ? t('prod_products') : t('prod_flavors')}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}

      {tab === 'products' && (
        <>
          <div className="flex justify-end"><button className="basha-btn-primary" onClick={openNewP}>{t('prod_add_product')}</button></div>
          {(showNewP || editingP) && (
            <section className="basha-card flex flex-col gap-3">
              <div className="flex flex-wrap gap-3">
                <Field label={t('common_name_en')}><input className="basha-input" value={pForm.name_en} onChange={(e) => setPForm({ ...pForm, name_en: e.target.value })} /></Field>
                <Field label={t('common_name_ar')}><input className="basha-input" value={pForm.name_ar} onChange={(e) => setPForm({ ...pForm, name_ar: e.target.value })} /></Field>
                <Field label={t('prod_category')}>
                  <select className="basha-input" value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value as Product['category'] })}>
                    <option value="donuts">{t('prod_cat_donuts')}</option>
                    <option value="boxes">{t('prod_cat_boxes')}</option>
                    <option value="drinks">{t('prod_cat_drinks')}</option>
                    <option value="other">{t('prod_cat_other')}</option>
                  </select>
                </Field>
                <Field label={t('prod_price')}><input className="basha-input" type="number" value={pForm.price} onChange={(e) => setPForm({ ...pForm, price: e.target.value })} /></Field>
                <Field label={t('prod_stock_mode')}>
                  <select className="basha-input" value={pForm.stock_mode} onChange={(e) => setPForm({ ...pForm, stock_mode: e.target.value as Product['stock_mode'] })}>
                    <option value="to_stock">{t('prod_to_stock')}</option>
                    <option value="to_order">{t('prod_to_order')}</option>
                  </select>
                </Field>
                {pForm.stock_mode === 'to_stock' && (
                  <Field label={t('prod_pieces_per_unit')}><input className="basha-input" type="number" value={pForm.pieces_per_unit} onChange={(e) => setPForm({ ...pForm, pieces_per_unit: e.target.value })} /></Field>
                )}
                {pForm.stock_mode === 'to_order' && (
                  <Field label={t('prod_recipe')}>
                    <select className="basha-input" value={pForm.recipe_id} onChange={(e) => setPForm({ ...pForm, recipe_id: e.target.value })}>
                      <option value="">—</option>
                      {recipes.map((r: any) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
                    </select>
                  </Field>
                )}
                <Field label={t('prod_packaging_material')}>
                  <select className="basha-input" value={pForm.packaging_material_id} onChange={(e) => setPForm({ ...pForm, packaging_material_id: e.target.value })}>
                    <option value="">{t('common_none')}</option>
                    {materials.map((m: any) => <option key={m.id} value={m.id}>{name(m.name_en, m.name_ar)}</option>)}
                  </select>
                </Field>
                <label className="flex items-center gap-2 text-sm" style={{ flex: '1 1 160px' }}>
                  <input type="checkbox" checked={pForm.uses_flavor_price} onChange={(e) => setPForm({ ...pForm, uses_flavor_price: e.target.checked })} />
                  {t('prod_uses_flavor_price')}
                </label>
              </div>
              <div className="flex gap-2">
                <button className="basha-btn-primary" disabled={busy} onClick={saveProduct}>{t('common_save')}</button>
                <button className="basha-btn-secondary" onClick={() => { setEditingP(null); setShowNewP(false) }}>{t('common_cancel')}</button>
              </div>
            </section>
          )}
          <section className="basha-card overflow-x-auto">
            {products.length === 0 ? <p className="text-[#6E5446] text-sm">{t('prod_no_products')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    <th className="pb-2 font-semibold">{t('prod_category')}</th>
                    <th className="pb-2 font-semibold">{t('prod_price')}</th>
                    <th className="pb-2 font-semibold">{t('prod_stock_mode')}</th>
                    <th className="pb-2 font-semibold">{t('common_status')}</th>
                    <th className="pb-2 font-semibold">{t('common_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(p.name_en, p.name_ar)}</td>
                      <td className="py-2.5">{t(('prod_cat_' + p.category) as any)}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(p.price, lang)}</td>
                      <td className="py-2.5">{t(p.stock_mode === 'to_stock' ? 'prod_to_stock' : 'prod_to_order')}</td>
                      <td className="py-2.5">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ background: p.is_active ? '#DFF3E6' : '#F1E2D6', color: p.is_active ? '#1F5C36' : '#6E5446' }}>
                          {t(p.is_active ? 'common_active' : 'common_inactive')}
                        </span>
                      </td>
                      <td className="py-2.5 flex gap-2">
                        <button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => openEditP(p)}>{t('common_edit')}</button>
                        <button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => toggleActiveP(p)}>{t(p.is_active ? 'common_inactive' : 'common_active')}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {tab === 'flavors' && (
        <>
          <div className="flex justify-end"><button className="basha-btn-primary" onClick={openNewF}>{t('prod_add_flavor')}</button></div>
          {(showNewF || editingF) && (
            <section className="basha-card flex flex-col gap-3">
              <div className="flex flex-wrap gap-3">
                <Field label={t('common_name_en')}><input className="basha-input" value={fForm.name_en} onChange={(e) => setFForm({ ...fForm, name_en: e.target.value })} /></Field>
                <Field label={t('common_name_ar')}><input className="basha-input" value={fForm.name_ar} onChange={(e) => setFForm({ ...fForm, name_ar: e.target.value })} /></Field>
                <Field label={t('prod_extra_price')}><input className="basha-input" type="number" value={fForm.extra_price} onChange={(e) => setFForm({ ...fForm, extra_price: e.target.value })} /></Field>
                <Field label={t('prod_color')}><input className="basha-input" type="color" value={fForm.color} onChange={(e) => setFForm({ ...fForm, color: e.target.value })} /></Field>
                <Field label={t('prod_topping_recipe')}>
                  <select className="basha-input" value={fForm.topping_recipe_id} onChange={(e) => setFForm({ ...fForm, topping_recipe_id: e.target.value })}>
                    <option value="">{t('common_none')}</option>
                    {toppingRecipes.map((r: any) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
                  </select>
                </Field>
              </div>
              <div className="flex gap-2">
                <button className="basha-btn-primary" disabled={busy} onClick={saveFlavor}>{t('common_save')}</button>
                <button className="basha-btn-secondary" onClick={() => { setEditingF(null); setShowNewF(false) }}>{t('common_cancel')}</button>
              </div>
            </section>
          )}
          <section className="basha-card overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                  <th className="pb-2 font-semibold">{t('prod_extra_price')}</th>
                  <th className="pb-2 font-semibold">{t('prod_color')}</th>
                  <th className="pb-2 font-semibold">{t('common_status')}</th>
                  <th className="pb-2 font-semibold">{t('common_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {flavors.map((f) => (
                  <tr key={f.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <td className="py-2.5 font-semibold flex items-center gap-2">
                      <span style={{ width: 14, height: 14, borderRadius: 999, background: f.color, display: 'inline-block' }} />
                      {name(f.name_en, f.name_ar)}
                    </td>
                    <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(f.extra_price, lang)}</td>
                    <td className="py-2.5" style={{ color: '#6E5446' }}>{f.color}</td>
                    <td className="py-2.5">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ background: f.is_active ? '#DFF3E6' : '#F1E2D6', color: f.is_active ? '#1F5C36' : '#6E5446' }}>
                        {t(f.is_active ? 'common_active' : 'common_inactive')}
                      </span>
                    </td>
                    <td className="py-2.5 flex gap-2">
                      <button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => openEditF(f)}>{t('common_edit')}</button>
                      <button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => toggleActiveF(f)}>{t(f.is_active ? 'common_inactive' : 'common_active')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

export default function ProductsPage() {
  return (
    <RequirePermission perms={['products_manage']}>
      <ProductsContent />
    </RequirePermission>
  )
}
