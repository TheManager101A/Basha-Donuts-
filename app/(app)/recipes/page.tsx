'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type Recipe = { id: string; name_en: string; name_ar: string; type: 'base' | 'topping' | 'drink'; yield_qty: number; is_active: boolean; recipe_items: { id: string; material_id: string; qty: number }[] }
type Material = { id: string; name_en: string; name_ar: string; base_unit: string }
type Flavor = { id: string; name_en: string; name_ar: string; topping_recipe_id: string | null }

function RecipesContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const manage = can('recipes_manage')
  const record = can('production_record')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [batches, setBatches] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    const calls: Promise<any>[] = [api(db).recipes(), api(db).flavors(), api(db).productionBatches()]
    if (manage) calls.push(api(db).rawMaterials())
    Promise.all(calls)
      .then(([r, f, b, m]) => {
        setRecipes(r)
        setFlavors(f)
        setBatches(b)
        if (m) setMaterials(m)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  // recipe editor
  const [editing, setEditing] = useState<Recipe | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState({ name_en: '', name_ar: '', type: 'base' as Recipe['type'], yield_qty: '1' })
  const [items, setItems] = useState<{ material_id: string; qty: string }[]>([{ material_id: '', qty: '' }])

  const openEdit = (r: Recipe) => {
    setEditing(r)
    setShowNew(false)
    setForm({ name_en: r.name_en, name_ar: r.name_ar, type: r.type, yield_qty: String(r.yield_qty) })
    setItems(r.recipe_items.length ? r.recipe_items.map((i) => ({ material_id: i.material_id, qty: String(i.qty) })) : [{ material_id: '', qty: '' }])
  }
  const openNew = () => {
    setEditing(null)
    setShowNew(true)
    setForm({ name_en: '', name_ar: '', type: 'base', yield_qty: '1' })
    setItems([{ material_id: '', qty: '' }])
  }

  const saveRecipe = async () => {
    if (!db || !form.name_en || !form.name_ar) return
    setBusy(true)
    setError(null)
    try {
      let id = editing?.id
      if (editing) {
        await api(db).updateRecipe(editing.id, { name_en: form.name_en, name_ar: form.name_ar, type: form.type, yield_qty: Number(form.yield_qty) })
      } else {
        id = await api(db).addRecipe({ name_en: form.name_en, name_ar: form.name_ar, type: form.type, yield_qty: Number(form.yield_qty) })
      }
      const cleanItems = items.filter((i) => i.material_id && Number(i.qty) > 0).map((i) => ({ material_id: i.material_id, qty: Number(i.qty) }))
      if (id) await api(db).setRecipeItems(id, cleanItems)
      setEditing(null)
      setShowNew(false)
      setNotice(t('common_success'))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  // production form
  const baseRecipes = recipes.filter((r) => r.type === 'base' && r.is_active)
  const [prod, setProd] = useState({ recipe_id: '', flavor_id: '', batches: '1', actual_yield: '' })
  const [prodResult, setProdResult] = useState<Record<string, any> | null>(null)
  const submitProduction = async () => {
    if (!db || !prod.recipe_id || !prod.flavor_id || !prod.batches || !prod.actual_yield) return
    setBusy(true)
    setError(null)
    setProdResult(null)
    try {
      const r = await api(db).recordProduction(prod.recipe_id, prod.flavor_id, Number(prod.batches), Number(prod.actual_yield))
      setProdResult(r)
      setProd({ recipe_id: '', flavor_id: '', batches: '1', actual_yield: '' })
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
      <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_recipes')}</h1>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {notice && <p className="text-[#1F5C36] text-sm font-semibold">{notice}</p>}

      {record && (
        <section className="basha-card flex flex-col gap-3 max-w-xl">
          <h2 className="m-0 font-brand font-bold text-xl">{t('rec_production_title')}</h2>
          <div className="flex flex-wrap gap-3">
            <Field label={t('rec_choose_recipe')}>
              <select className="basha-input" value={prod.recipe_id} onChange={(e) => setProd({ ...prod, recipe_id: e.target.value })}>
                <option value="">—</option>
                {baseRecipes.map((r) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
              </select>
            </Field>
            <Field label={t('rec_choose_flavor')}>
              <select className="basha-input" value={prod.flavor_id} onChange={(e) => setProd({ ...prod, flavor_id: e.target.value })}>
                <option value="">—</option>
                {flavors.map((f) => <option key={f.id} value={f.id}>{name(f.name_en, f.name_ar)}</option>)}
              </select>
            </Field>
            <Field label={t('rec_batches')}>
              <input className="basha-input" type="number" min={0} value={prod.batches} onChange={(e) => setProd({ ...prod, batches: e.target.value })} />
            </Field>
            <Field label={t('rec_actual_yield')}>
              <input className="basha-input" type="number" min={0} value={prod.actual_yield} onChange={(e) => setProd({ ...prod, actual_yield: e.target.value })} />
            </Field>
          </div>
          <button className="basha-btn-primary" style={{ height: 52 }} disabled={busy} onClick={submitProduction}>{t('rec_record')}</button>
          {prodResult && (
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl" style={{ padding: 14, background: '#FFF8F2' }}>
                <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{t('rec_result_loss')}</p>
                <b style={{ fontSize: 20 }}>{prodResult.loss}</b>
              </div>
              {can('see_costs') && (
                <>
                  <div className="rounded-2xl" style={{ padding: 14, background: '#FFF8F2' }}>
                    <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{t('rec_result_cost')}</p>
                    <b style={{ fontSize: 20 }}>{formatShekel(prodResult.total_cost, lang)}</b>
                  </div>
                  <div className="rounded-2xl" style={{ padding: 14, background: '#FFF8F2' }}>
                    <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{t('rec_result_unit_cost')}</p>
                    <b style={{ fontSize: 20 }}>{formatShekel(prodResult.unit_cost, lang)}</b>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {batches.length > 0 && (
        <section className="basha-card overflow-x-auto">
          <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('rec_recent_batches')}</h2>
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('common_date')}</th>
                <th className="pb-2 font-semibold">{t('rec_choose_flavor')}</th>
                <th className="pb-2 font-semibold">{t('rec_batches')}</th>
                <th className="pb-2 font-semibold">{t('rec_actual_yield')}</th>
                {can('see_costs') && <th className="pb-2 font-semibold">{t('rec_result_unit_cost')}</th>}
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="py-2">{b.production_date}</td>
                  <td className="py-2 font-semibold">{b.flavors ? name(b.flavors.name_en, b.flavors.name_ar) : '—'}</td>
                  <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{b.batches}</td>
                  <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{b.actual_yield}</td>
                  {can('see_costs') && <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(b.unit_cost, lang)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {manage && (
        <>
          <div className="flex justify-between items-center">
            <h2 className="m-0 font-brand font-bold text-xl">{t('rec_recipes')}</h2>
            <button className="basha-btn-primary" onClick={openNew}>{t('rec_add_recipe')}</button>
          </div>

          {(showNew || editing) && (
            <section className="basha-card flex flex-col gap-3">
              <div className="flex flex-wrap gap-3">
                <Field label={t('common_name_en')}><input className="basha-input" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
                <Field label={t('common_name_ar')}><input className="basha-input" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
                <Field label={t('rec_type')}>
                  <select className="basha-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Recipe['type'] })}>
                    <option value="base">{t('rec_type_base')}</option>
                    <option value="topping">{t('rec_type_topping')}</option>
                    <option value="drink">{t('rec_type_drink')}</option>
                  </select>
                </Field>
                <Field label={t('rec_yield')}><input className="basha-input" type="number" value={form.yield_qty} onChange={(e) => setForm({ ...form, yield_qty: e.target.value })} /></Field>
              </div>
              <h3 className="m-0 text-sm font-semibold" style={{ color: '#6E5446' }}>{t('rec_ingredients')}</h3>
              {items.map((it, i) => (
                <div key={i} className="flex gap-2">
                  <select className="basha-input" style={{ flex: 2 }} value={it.material_id} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, material_id: e.target.value } : x)))}>
                    <option value="">{t('rec_material')}</option>
                    {materials.map((m) => <option key={m.id} value={m.id}>{name(m.name_en, m.name_ar)}</option>)}
                  </select>
                  <input className="basha-input" style={{ flex: 1 }} type="number" placeholder={t('rec_qty_per_batch')} value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
                </div>
              ))}
              <button className="basha-btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setItems([...items, { material_id: '', qty: '' }])}>{t('rec_add_ingredient')}</button>
              <div className="flex gap-2">
                <button className="basha-btn-primary" disabled={busy} onClick={saveRecipe}>{t('common_save')}</button>
                <button className="basha-btn-secondary" onClick={() => { setEditing(null); setShowNew(false) }}>{t('common_cancel')}</button>
              </div>
            </section>
          )}

          <section className="basha-card overflow-x-auto">
            {recipes.length === 0 ? (
              <p className="text-[#6E5446] text-sm">{t('rec_no_recipes')}</p>
            ) : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_name_en')}</th>
                    <th className="pb-2 font-semibold">{t('rec_type')}</th>
                    <th className="pb-2 font-semibold">{t('rec_yield')}</th>
                    <th className="pb-2 font-semibold">{t('rec_ingredients')}</th>
                    <th className="pb-2 font-semibold">{t('common_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {recipes.map((r) => (
                    <tr key={r.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5 font-semibold">{name(r.name_en, r.name_ar)}</td>
                      <td className="py-2.5">{t(r.type === 'base' ? 'rec_type_base' : r.type === 'topping' ? 'rec_type_topping' : 'rec_type_drink')}</td>
                      <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.yield_qty}</td>
                      <td className="py-2.5" style={{ color: '#6E5446' }}>{r.recipe_items.length}</td>
                      <td className="py-2.5"><button className="basha-btn-secondary" style={{ height: 36, padding: '0 14px' }} onClick={() => openEdit(r)}>{t('common_edit')}</button></td>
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

export default function RecipesPage() {
  return (
    <RequirePermission perms={['recipes_manage', 'production_record']}>
      <RecipesContent />
    </RequirePermission>
  )
}
