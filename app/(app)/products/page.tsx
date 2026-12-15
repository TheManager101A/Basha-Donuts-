'use client'
import { useEffect, useMemo, useState } from 'react'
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
type RecipeItem = { material_id: string; qty: number }
type Recipe = { id: string; name_en: string; name_ar: string; type: 'base' | 'topping' | 'drink'; yield_qty: number; recipe_items: RecipeItem[] }
type Material = { id: string; name_en: string; name_ar: string; avg_cost: number }

const SWATCHES = ['#5A3420', '#B9783F', '#8DB255', '#E8577A', '#D08A2E', '#7A4B2A', '#F3E3B3', '#EFE6D8', '#F26522', '#6B4FA0']

function ProductsContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [products, setProducts] = useState<Product[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' } | null>(null)

  const [catFilter, setCatFilter] = useState<'all' | Product['category']>('all')
  const [activeOnly, setActiveOnly] = useState(false)
  const [panel, setPanel] = useState<'product' | 'flavor' | null>(null)
  const closeAll = () => setPanel(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    const calls: Promise<any>[] = [api(db).products(), api(db).flavors(), api(db).recipes()]
    if (seeCosts) calls.push(api(db).rawMaterials())
    Promise.all(calls)
      .then(([p, f, r, m]) => {
        setProducts(p)
        setFlavors(f)
        setRecipes(r)
        if (m) setMaterials(m)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  const matById = useMemo(() => {
    const map: Record<string, Material> = {}
    materials.forEach((m) => (map[m.id] = m))
    return map
  }, [materials])
  const matByIdName = (id: string | null) => {
    if (!id) return t('common_none')
    const m = matById[id]
    return m ? name(m.name_en, m.name_ar) : '—'
  }
  const recipeCostPerPiece = (r?: Recipe | null) => {
    if (!r) return 0
    const cost = r.recipe_items.reduce((a, it) => a + it.qty * (matById[it.material_id]?.avg_cost ?? 0), 0)
    return r.yield_qty > 0 ? cost / r.yield_qty : 0
  }
  const toppingRecipes = recipes.filter((r) => r.type === 'topping')
  const baseRecipe = recipes.find((r) => r.type === 'base') ?? null
  const doughCostPerPiece = recipeCostPerPiece(baseRecipe)
  const singleDonutProduct = products.find((p) => p.uses_flavor_price) ?? null

  const categories: { key: 'all' | Product['category']; label: string }[] = [
    { key: 'all', label: t('inv_all') },
    { key: 'donuts', label: t('prod_cat_donuts') },
    { key: 'boxes', label: t('prod_cat_boxes') },
    { key: 'drinks', label: t('prod_cat_drinks') },
    { key: 'other', label: t('prod_cat_other') },
  ]
  const shownProducts = products.filter((p) => catFilter === 'all' || p.category === catFilter)
  const shownFlavors = flavors.filter((f) => !activeOnly || f.is_active)

  // ===== product editor =====
  const blankP = { id: '', name_en: '', name_ar: '', category: 'donuts' as Product['category'], price: '', stock_mode: 'to_stock' as Product['stock_mode'], pieces_per_unit: '1', uses_flavor_price: false, recipe_id: '', packaging_material_id: '', is_active: true }
  const [pForm, setPForm] = useState(blankP)
  const [pErr, setPErr] = useState('')

  const openEditP = (p: Product) => {
    setPForm({
      id: p.id, name_en: p.name_en, name_ar: p.name_ar, category: p.category, price: String(p.price / 100),
      stock_mode: p.stock_mode, pieces_per_unit: String(p.pieces_per_unit), uses_flavor_price: p.uses_flavor_price,
      recipe_id: p.recipe_id ?? '', packaging_material_id: p.packaging_material_id ?? '', is_active: p.is_active,
    })
    setPErr('')
    setPanel('product')
  }
  const openNewP = () => { setPForm(blankP); setPErr(''); setPanel('product') }

  const saveProduct = async () => {
    if (!db) return
    const price = Number(pForm.price)
    if (!(pForm.name_en || pForm.name_ar) || !(price >= 0)) {
      setPErr(t('prod_err_invalid'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const patch = {
        name_en: pForm.name_en || pForm.name_ar,
        name_ar: pForm.name_ar || pForm.name_en,
        category: pForm.category,
        price: toAgorot(price),
        stock_mode: pForm.stock_mode,
        pieces_per_unit: Number(pForm.pieces_per_unit) || 0,
        uses_flavor_price: pForm.uses_flavor_price,
        recipe_id: pForm.stock_mode === 'to_order' ? pForm.recipe_id || null : null,
        packaging_material_id: pForm.packaging_material_id || null,
        is_active: pForm.is_active,
      }
      if (pForm.id) await api(db).updateProduct(pForm.id, patch)
      else await api(db).addProduct(patch)
      setToast({ text: (pForm.id ? t('prod_toast_saved') : t('prod_toast_added')).replace('{n}', pForm.name_en || pForm.name_ar), tone: 'success' })
      closeAll()
      load()
    } catch (e: any) {
      setPErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  const toggleActiveP = async (p: Product) => {
    if (!db) return
    await api(db).updateProduct(p.id, { is_active: !p.is_active })
    setToast({ text: (p.is_active ? t('prod_toast_off') : t('prod_toast_on')).replace('{n}', name(p.name_en, p.name_ar)), tone: p.is_active ? 'info' : 'success' })
    load()
  }

  // ===== flavor editor =====
  const blankF = { id: '', name_en: '', name_ar: '', extra_price: '1', color: '#F26522', topping_recipe_id: '', is_active: true }
  const [fForm, setFForm] = useState(blankF)
  const [fErr, setFErr] = useState('')

  const openEditF = (f: Flavor) => {
    setFForm({ id: f.id, name_en: f.name_en, name_ar: f.name_ar, extra_price: String(f.extra_price / 100), color: f.color, topping_recipe_id: f.topping_recipe_id ?? '', is_active: f.is_active })
    setFErr('')
    setPanel('flavor')
  }
  const openNewF = () => { setFForm(blankF); setFErr(''); setPanel('flavor') }

  const saveFlavor = async () => {
    if (!db) return
    const extra = Number(fForm.extra_price)
    if (!(fForm.name_en || fForm.name_ar) || !(extra >= 0)) {
      setFErr(t('prod_err_invalid'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const patch = {
        name_en: fForm.name_en || fForm.name_ar,
        name_ar: fForm.name_ar || fForm.name_en,
        extra_price: toAgorot(extra),
        color: fForm.color,
        topping_recipe_id: fForm.topping_recipe_id || null,
        is_active: fForm.is_active,
      }
      if (fForm.id) await api(db).updateFlavor(fForm.id, patch)
      else await api(db).addFlavor(patch)
      setToast({ text: (fForm.id ? t('prod_toast_saved') : t('prod_toast_added')).replace('{n}', fForm.name_en || fForm.name_ar), tone: 'success' })
      closeAll()
      load()
    } catch (e: any) {
      setFErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  const toggleActiveF = async (f: Flavor) => {
    if (!db) return
    await api(db).updateFlavor(f.id, { is_active: !f.is_active })
    setToast({ text: (f.is_active ? t('prod_toast_off') : t('prod_toast_on')).replace('{n}', name(f.name_en, f.name_ar)), tone: f.is_active ? 'info' : 'success' })
    load()
  }

  const flavorPriceCost = (f: Pick<Flavor, 'extra_price' | 'topping_recipe_id'>) => {
    const price = (singleDonutProduct?.price ?? 0) + f.extra_price
    const topRecipe = f.topping_recipe_id ? recipes.find((r) => r.id === f.topping_recipe_id) : null
    const cost = toAgorot(doughCostPerPiece) + toAgorot(recipeCostPerPiece(topRecipe))
    return { price, cost }
  }
  // live preview while editing a flavor (uses form's current values)
  const fFormTopRecipe = fForm.topping_recipe_id ? recipes.find((r) => r.id === fForm.topping_recipe_id) : null
  const fPreviewExtra = toAgorot(Number(fForm.extra_price) || 0)
  const fPreviewPrice = (singleDonutProduct?.price ?? 0) + fPreviewExtra
  const fPreviewCost = toAgorot(doughCostPerPiece) + toAgorot(recipeCostPerPiece(fFormTopRecipe))
  const fPreviewMargin = fPreviewPrice > 0 ? ((fPreviewPrice - fPreviewCost) / fPreviewPrice) * 100 : 0

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('prod_subtitle')}</p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_products')}</h1>
        </div>
        <div className="flex gap-2.5 flex-wrap items-center">
          <button className="basha-btn-secondary" onClick={openNewF}>{t('prod_add_flavor')}</button>
          <button className="basha-btn-primary" onClick={openNewP}>{t('prod_add_product')}</button>
        </div>
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p role="status" className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm" style={toast.tone === 'success' ? { background: '#DFF3E6', color: '#1F5C36' } : { background: '#FDEFCF', color: '#7A4A00' }}>
          {toast.text}
        </p>
      )}

      {/* ===== products ===== */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="m-0 font-brand font-bold text-xl">{t('prod_products')}</h2>
          <div className="flex gap-2 flex-wrap">
            {categories.map((c) => (
              <button
                key={c.key}
                onClick={() => setCatFilter(c.key)}
                aria-pressed={catFilter === c.key}
                className="rounded-full font-bold text-sm border-0 cursor-pointer"
                style={{ height: 40, padding: '0 14px', background: catFilter === c.key ? '#2B1A12' : '#fff', color: catFilter === c.key ? '#fff' : '#2B1A12' }}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <section className="basha-card overflow-x-auto">
          {shownProducts.length === 0 ? <p className="text-[#6E5446] text-sm m-0">{t('prod_no_products')}</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 760 }}>
              <thead>
                <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                  <th className="pb-2 font-semibold">{t('prod_col_product')}</th>
                  <th className="pb-2 font-semibold">{t('prod_category')}</th>
                  <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('prod_col_price')}</th>
                  <th className="pb-2 font-semibold">{t('prod_stock_mode')}</th>
                  <th className="pb-2 font-semibold">{t('prod_col_packaging')}</th>
                  <th className="pb-2 font-semibold">{t('common_status')}</th>
                  <th className="pb-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {shownProducts.map((p) => (
                  <tr key={p.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <td className="py-2.5 font-semibold">{name(p.name_en, p.name_ar)}</td>
                    <td className="py-2.5">{t(('prod_cat_' + p.category) as any)}</td>
                    <td className="py-2.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>
                      {formatShekel(p.price, lang)}{p.uses_flavor_price ? t('prod_plus_flavor') : ''}
                    </td>
                    <td className="py-2.5">{t(p.stock_mode === 'to_stock' ? 'prod_to_stock' : 'prod_to_order')}</td>
                    <td className="py-2.5" style={{ color: '#6E5446' }}>{matByIdName(p.packaging_material_id)}</td>
                    <td className="py-2.5">
                      <button
                        onClick={() => toggleActiveP(p)}
                        aria-pressed={p.is_active}
                        className="px-3 py-1 rounded-full text-xs font-bold border-0 cursor-pointer"
                        style={{ background: p.is_active ? '#DFF3E6' : '#F1E2D6', color: p.is_active ? '#1F5C36' : '#4A362B' }}
                      >
                        {t(p.is_active ? 'common_active' : 'common_inactive')}
                      </button>
                    </td>
                    <td className="py-2.5"><button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => openEditP(p)}>{t('common_edit')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </section>

      {/* ===== flavors ===== */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="m-0 font-brand font-bold text-xl">{t('prod_flavors')}</h2>
          <div className="flex items-center gap-3 flex-wrap">
            {seeCosts && (
              singleDonutProduct ? (
                <span className="text-[13px]" style={{ color: '#6E5446' }}>
                  {t('prod_pricing_note').replace('{price}', formatShekel(singleDonutProduct.price, lang)).replace('{cost}', formatShekel(toAgorot(doughCostPerPiece), lang))}
                </span>
              ) : (
                <span className="text-[13px]" style={{ color: '#6E5446' }}>{t('prod_no_single_donut')}</span>
              )
            )}
            <button
              onClick={() => setActiveOnly((v) => !v)}
              aria-pressed={activeOnly}
              className="rounded-full font-semibold text-sm cursor-pointer"
              style={{ height: 40, padding: '0 14px', border: '1.5px solid #1F7A45', background: activeOnly ? '#DFF3E6' : '#fff', color: '#1F5C36' }}
            >
              {t('prod_active_only')}
            </button>
          </div>
        </div>
        {shownFlavors.length === 0 ? (
          <section className="basha-card"><p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('prod_no_flavors')}</p></section>
        ) : (
          <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
            {shownFlavors.map((f) => {
              const { price, cost } = flavorPriceCost(f)
              const margin = price > 0 ? ((price - cost) / price) * 100 : 0
              return (
                <div key={f.id} className="basha-card flex flex-col gap-2.5" style={{ padding: 16, opacity: f.is_active ? 1 : 0.55 }}>
                  <div className="flex items-center gap-3">
                    <svg width="48" height="48" viewBox="0 0 80 80" aria-hidden="true">
                      <circle cx="40" cy="40" r="36" fill="#E9B98A" />
                      <circle cx="40" cy="40" r="30" fill={f.color} />
                      <circle cx="40" cy="40" r="11" fill="#FFF8F2" />
                    </svg>
                    <div className="flex-1 min-w-0">
                      <p className="m-0 font-bold" style={{ fontSize: 16 }}>{name(f.name_en, f.name_ar)}</p>
                      <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>+{formatShekel(f.extra_price, lang)}</p>
                    </div>
                    <button
                      onClick={() => toggleActiveF(f)}
                      aria-pressed={f.is_active}
                      aria-label={t('prod_active_on_pos')}
                      className="rounded-full border-0 cursor-pointer flex-none"
                      style={{ width: 52, height: 30, background: f.is_active ? '#1F7A45' : '#BFB3AA', position: 'relative' }}
                    >
                      <span style={{ position: 'absolute', top: 4, insetInlineStart: f.is_active ? 26 : 4, width: 22, height: 22, borderRadius: 999, background: '#fff' }} />
                    </button>
                  </div>
                  {seeCosts && (
                    <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', fontVariantNumeric: 'tabular-nums' }}>
                      <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_price_label')}</p><p className="m-0 font-bold">{formatShekel(price, lang)}</p></div>
                      <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_cost_label')}</p><p className="m-0 font-bold">{formatShekel(cost, lang)}</p></div>
                      <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_margin_label')}</p><p className="m-0 font-bold" style={{ color: '#1F5C36' }}>{margin.toFixed(0)}%</p></div>
                    </div>
                  )}
                  <button className="basha-btn-secondary self-start" style={{ height: 36, padding: '0 12px' }} onClick={() => openEditF(f)}>{t('common_edit')}</button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* ===== product slide-over ===== */}
      {panel === 'product' && (
        <SlideOver title={pForm.id ? t('prod_edit_product') : t('prod_new_product')} onClose={closeAll}>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('common_name_en')}><input className="basha-input" value={pForm.name_en} onChange={(e) => setPForm({ ...pForm, name_en: e.target.value })} /></Field>
            <Field label={t('common_name_ar')}><input className="basha-input" dir="rtl" value={pForm.name_ar} onChange={(e) => setPForm({ ...pForm, name_ar: e.target.value })} /></Field>
          </div>
          <Field label={t('prod_category')}>
            <div className="flex gap-2 flex-wrap">
              {(['donuts', 'boxes', 'drinks', 'other'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setPForm({ ...pForm, category: c })}
                  aria-pressed={pForm.category === c}
                  className="rounded-full font-semibold text-sm cursor-pointer"
                  style={{ height: 40, padding: '0 14px', border: `2px solid ${pForm.category === c ? '#F26522' : '#F1E2D6'}`, background: pForm.category === c ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {t(('prod_cat_' + c) as any)}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('prod_price')}><input className="basha-input" inputMode="decimal" value={pForm.price} onChange={(e) => setPForm({ ...pForm, price: e.target.value })} /></Field>
            {pForm.stock_mode === 'to_stock' && (
              <Field label={t('prod_pieces_per_unit')}><input className="basha-input" inputMode="numeric" value={pForm.pieces_per_unit} onChange={(e) => setPForm({ ...pForm, pieces_per_unit: e.target.value })} /></Field>
            )}
          </div>
          <Field label={t('prod_stock_mode')}>
            <div className="flex gap-2 flex-wrap">
              {(['to_stock', 'to_order'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setPForm({ ...pForm, stock_mode: m })}
                  aria-pressed={pForm.stock_mode === m}
                  className="rounded-full font-semibold text-sm cursor-pointer"
                  style={{ height: 40, padding: '0 14px', border: `2px solid ${pForm.stock_mode === m ? '#F26522' : '#F1E2D6'}`, background: pForm.stock_mode === m ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {t(m === 'to_stock' ? 'prod_to_stock' : 'prod_to_order')}
                </button>
              ))}
            </div>
          </Field>
          {pForm.stock_mode === 'to_order' && (
            <Field label={t('prod_recipe')}>
              <select className="basha-input" value={pForm.recipe_id} onChange={(e) => setPForm({ ...pForm, recipe_id: e.target.value })}>
                <option value="">—</option>
                {recipes.map((r) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
              </select>
            </Field>
          )}
          <Field label={t('prod_packaging_material')}>
            <select className="basha-input" value={pForm.packaging_material_id} onChange={(e) => setPForm({ ...pForm, packaging_material_id: e.target.value })}>
              <option value="">{t('common_none')}</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{name(m.name_en, m.name_ar)}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={pForm.uses_flavor_price} onChange={(e) => setPForm({ ...pForm, uses_flavor_price: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('prod_uses_flavor_price')}
          </label>
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={pForm.is_active} onChange={(e) => setPForm({ ...pForm, is_active: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('prod_active_on_pos')}
          </label>
          {pErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{pErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveProduct}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={closeAll}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== flavor slide-over ===== */}
      {panel === 'flavor' && (
        <SlideOver title={fForm.id ? t('prod_edit_flavor') : t('prod_new_flavor')} onClose={closeAll}>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('common_name_en')}><input className="basha-input" value={fForm.name_en} onChange={(e) => setFForm({ ...fForm, name_en: e.target.value })} /></Field>
            <Field label={t('common_name_ar')}><input className="basha-input" dir="rtl" value={fForm.name_ar} onChange={(e) => setFForm({ ...fForm, name_ar: e.target.value })} /></Field>
          </div>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('prod_extra_price')}><input className="basha-input" inputMode="decimal" value={fForm.extra_price} onChange={(e) => setFForm({ ...fForm, extra_price: e.target.value })} /></Field>
            <Field label={t('prod_topping_recipe')}>
              <select className="basha-input" value={fForm.topping_recipe_id} onChange={(e) => setFForm({ ...fForm, topping_recipe_id: e.target.value })}>
                <option value="">{t('common_none')}</option>
                {toppingRecipes.map((r) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
              </select>
            </Field>
          </div>
          <Field label={t('prod_color')}>
            <div className="flex gap-2.5 flex-wrap">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  onClick={() => setFForm({ ...fForm, color: c })}
                  aria-label={c}
                  aria-pressed={fForm.color === c}
                  className="rounded-full cursor-pointer"
                  style={{ width: 40, height: 40, background: c, border: `3px solid ${fForm.color === c ? '#2B1A12' : 'transparent'}`, boxShadow: '0 0 0 2px #fff inset' }}
                />
              ))}
            </div>
          </Field>
          {seeCosts && (
            <div className="flex items-center gap-3.5 rounded-2xl p-3.5" style={{ background: '#FFF8F2' }}>
              <svg width="56" height="56" viewBox="0 0 80 80" aria-hidden="true">
                <circle cx="40" cy="40" r="36" fill="#E9B98A" />
                <circle cx="40" cy="40" r="30" fill={fForm.color} />
                <circle cx="40" cy="40" r="11" fill="#FFF8F2" />
              </svg>
              <div className="grid gap-2.5 flex-1" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', fontVariantNumeric: 'tabular-nums' }}>
                <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_price_label')}</p><b>{formatShekel(fPreviewPrice, lang)}</b></div>
                <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_cost_label')}</p><b>{formatShekel(fPreviewCost, lang)}</b></div>
                <div><p className="m-0 text-xs" style={{ color: '#6E5446' }}>{t('prod_margin_label')}</p><b style={{ color: '#1F5C36' }}>{fPreviewMargin.toFixed(0)}%</b></div>
              </div>
            </div>
          )}
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={fForm.is_active} onChange={(e) => setFForm({ ...fForm, is_active: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('prod_active_on_pos')}
          </label>
          {fErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{fErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveFlavor}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={closeAll}>{t('common_cancel')}</button>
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
        style={{ position: 'fixed', top: 0, bottom: 0, insetInlineEnd: 0, width: 'min(540px,100%)', background: '#fff', boxShadow: '0 0 40px rgba(43,26,18,.25)', padding: 28, zIndex: 31 }}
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

export default function ProductsPage() {
  return (
    <RequirePermission perms={['products_manage']}>
      <ProductsContent />
    </RequirePermission>
  )
}
