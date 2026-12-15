'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel } from '@/lib/api'

type RecipeItem = { id: string; material_id: string; qty: number; raw_materials: { name_en: string; name_ar: string; base_unit: string } | null }
type Recipe = { id: string; name_en: string; name_ar: string; type: 'base' | 'topping' | 'drink'; yield_qty: number; is_active: boolean; recipe_items: RecipeItem[] }
type Material = { id: string; name_en: string; name_ar: string; base_unit: string; avg_cost: number }
type Flavor = { id: string; name_en: string; name_ar: string; topping_recipe_id: string | null; is_active: boolean }
type Batch = { id: string; batches: number; actual_yield: number; expected_yield: number; unit_cost: number; total_cost: number; production_date: string; flavors: { name_en: string; name_ar: string } | null; recipes: { name_en: string; name_ar: string } | null }

function RecipesContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const manage = can('recipes_manage')
  const record = can('production_record')
  const seeCosts = can('see_costs')
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' } | null>(null)

  const [selId, setSelId] = useState<string | null>(null)
  const [panel, setPanel] = useState<'edit' | null>(null)
  const closeAll = () => setPanel(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    const calls: Promise<any>[] = [api(db).recipes(), api(db).flavors(), api(db).productionBatches()]
    if (seeCosts) calls.push(api(db).rawMaterials())
    Promise.all(calls)
      .then(([r, f, b, m]) => {
        setRecipes(r)
        setFlavors(f)
        setBatches(b)
        if (m) setMaterials(m)
        setSelId((cur) => (cur && r.some((x: Recipe) => x.id === cur) ? cur : r[0]?.id ?? null))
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

  const costOf = (items: RecipeItem[]) => items.reduce((a, it) => a + it.qty * (byId[it.material_id]?.avg_cost ?? 0), 0)

  const sel = recipes.find((r) => r.id === selId) ?? null
  const activeFlavors = flavors.filter((f) => f.is_active)

  const subOf = (r: Recipe) =>
    `${t(r.type === 'base' ? 'rec_type_base' : r.type === 'topping' ? 'rec_type_topping' : 'rec_type_drink')} · ` +
    (r.type === 'base' ? t('rec_yields_sub').replace('{n}', String(r.yield_qty)) : r.type === 'drink' ? t('rec_to_order_sub') : t('rec_per_piece_sub'))

  // ===== production panel state =====
  const baseRecipes = recipes.filter((r) => r.type === 'base' && r.is_active)
  const [flavorId, setFlavorId] = useState<string | null>(null)
  const [n, setN] = useState(1)
  const [actual, setActual] = useState('')
  const [pErr, setPErr] = useState('')
  const [log, setLog] = useState<{ text: string; qty: string }[]>([])

  useEffect(() => {
    if (!flavorId && activeFlavors.length > 0) setFlavorId(activeFlavors[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFlavors.length])

  useEffect(() => {
    if (sel && sel.type === 'base') setActual(String(sel.yield_qty * n))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId])

  const expected = sel ? sel.yield_qty * n : 0
  const actualNum = parseInt(actual, 10) || 0
  const loss = expected - actualNum
  const selectedFlavor = flavors.find((f) => f.id === flavorId) ?? null
  const toppingRecipe = selectedFlavor?.topping_recipe_id ? recipes.find((r) => r.id === selectedFlavor.topping_recipe_id) : null
  const pDough = sel ? costOf(sel.recipe_items) * n : 0
  const pTop = toppingRecipe ? costOf(toppingRecipe.recipe_items) * actualNum : 0
  const pUnit = actualNum > 0 ? (pDough + pTop) / actualNum : 0

  const inc = () => {
    setN((v) => v + 1)
    if (sel) setActual(String(sel.yield_qty * (n + 1)))
  }
  const dec = () => {
    if (n <= 1) return
    setN((v) => v - 1)
    if (sel) setActual(String(sel.yield_qty * (n - 1)))
  }

  const submitProduction = async () => {
    if (!db || !sel || !flavorId) return
    if (actualNum <= 0) {
      setPErr(t('rec_err_yield_bad'))
      return
    }
    setBusy(true)
    setError(null)
    setPErr('')
    try {
      const r = await api(db).recordProduction(sel.id, flavorId, n, actualNum)
      setLog((lg) => [{ text: `${selectedFlavor ? name(selectedFlavor.name_en, selectedFlavor.name_ar) : ''} · ${n} × ${name(sel.name_en, sel.name_ar)}`, qty: `+${actualNum}` }, ...lg].slice(0, 4))
      setToast({ text: t('rec_toast_recorded'), tone: 'success' })
      setN(1)
      setActual(String(sel.yield_qty))
      load()
    } catch (e: any) {
      setPErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== recipe editor (slide-over) =====
  const [form, setForm] = useState({ id: '', name_en: '', name_ar: '', type: 'base' as Recipe['type'], yield_qty: '1', is_active: true })
  const [items, setItems] = useState<{ material_id: string; qty: string }[]>([{ material_id: '', qty: '' }])
  const [fErr, setFErr] = useState('')

  const openEdit = () => {
    if (!sel) return
    setForm({ id: sel.id, name_en: sel.name_en, name_ar: sel.name_ar, type: sel.type, yield_qty: String(sel.yield_qty), is_active: sel.is_active })
    setItems(sel.recipe_items.length ? sel.recipe_items.map((i) => ({ material_id: i.material_id, qty: String(i.qty) })) : [{ material_id: '', qty: '' }])
    setFErr('')
    setPanel('edit')
  }
  const openNew = () => {
    setForm({ id: '', name_en: '', name_ar: '', type: 'topping', yield_qty: '1', is_active: true })
    setItems([{ material_id: materials[0]?.id ?? '', qty: '' }])
    setFErr('')
    setPanel('edit')
  }

  const formCost = items.reduce((a, it) => a + (Number(it.qty) || 0) * (byId[it.material_id]?.avg_cost ?? 0), 0)

  const saveRecipe = async () => {
    if (!db) return
    const y = Number(form.yield_qty)
    const valid = (form.name_en || form.name_ar) && y > 0 && items.every((it) => it.material_id && Number(it.qty) > 0)
    if (!valid) {
      setFErr(t('rec_err_invalid'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      let id = form.id || undefined
      if (form.id) {
        await api(db).updateRecipe(form.id, { name_en: form.name_en || form.name_ar, name_ar: form.name_ar || form.name_en, type: form.type, yield_qty: y, is_active: form.is_active })
      } else {
        id = await api(db).addRecipe({ name_en: form.name_en || form.name_ar, name_ar: form.name_ar || form.name_en, type: form.type, yield_qty: y })
      }
      const cleanItems = items.filter((i) => i.material_id && Number(i.qty) > 0).map((i) => ({ material_id: i.material_id, qty: Number(i.qty) }))
      if (id) await api(db).setRecipeItems(id, cleanItems)
      setToast({ text: form.id ? t('rec_toast_saved') : t('rec_toast_created'), tone: 'success' })
      closeAll()
      if (id) setSelId(id)
      load()
    } catch (e: any) {
      setFErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rec_subtitle')}</p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{sel ? name(sel.name_en, sel.name_ar) : t('nav_recipes')}</h1>
        </div>
        {manage && (
          <div className="flex gap-2.5 flex-wrap items-center">
            <button className="basha-btn-secondary" disabled={!sel} onClick={openEdit}>{t('rec_edit_recipe_btn')}</button>
            <button className="basha-btn-primary" onClick={openNew}>{t('rec_new_recipe_btn')}</button>
          </div>
        )}
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p role="status" className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm" style={toast.tone === 'success' ? { background: '#DFF3E6', color: '#1F5C36' } : { background: '#FDEFCF', color: '#7A4A00' }}>
          {toast.text}
        </p>
      )}

      {recipes.length === 0 ? (
        <section className="basha-card"><p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rec_no_recipes')}</p></section>
      ) : (
        <div className="flex flex-wrap gap-4 items-start">
          {/* recipe picker */}
          <section className="basha-card flex flex-col gap-2" style={{ flex: '1 1 220px', maxWidth: 280 }}>
            <h2 className="m-0 font-brand font-bold text-xl">{t('rec_recipes')}</h2>
            {recipes.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelId(r.id)}
                aria-pressed={r.id === selId}
                className="text-start rounded-2xl cursor-pointer"
                style={{ padding: '12px 14px', border: `2px solid ${r.id === selId ? '#F26522' : 'transparent'}`, background: r.id === selId ? '#FFE8DC' : '#FFF8F2', color: '#2B1A12', opacity: r.is_active ? 1 : 0.6 }}
              >
                <b style={{ fontSize: 15 }}>{name(r.name_en, r.name_ar)}</b>
                <br />
                <span style={{ fontSize: 13, color: '#6E5446' }}>{subOf(r)}</span>
              </button>
            ))}
          </section>

          {/* ingredients + cards */}
          {sel && (
            <section className="flex flex-col gap-3.5" style={{ flex: '2 1 420px', minWidth: 0 }}>
              <div className="basha-card overflow-x-auto" style={{ padding: 0 }}>
                <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 420 }}>
                  <thead>
                    <tr style={{ background: '#2B1A12', color: '#fff', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                      <th className="py-2.5 px-3.5 font-semibold" style={{ fontSize: 13 }}>{t('rec_col_ingredient')}</th>
                      <th className="py-2.5 px-3.5 font-semibold" style={{ fontSize: 13, textAlign: 'end' }}>{t('rec_col_qty')}</th>
                      {seeCosts && <th className="py-2.5 px-3.5 font-semibold" style={{ fontSize: 13, textAlign: 'end' }}>{t('rec_col_avg_cost')}</th>}
                      {seeCosts && <th className="py-2.5 px-3.5 font-semibold" style={{ fontSize: 13, textAlign: 'end' }}>{t('rec_col_cost')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {sel.recipe_items.map((it) => {
                      const mat = byId[it.material_id]
                      const matName = it.raw_materials ? name(it.raw_materials.name_en, it.raw_materials.name_ar) : mat ? name(mat.name_en, mat.name_ar) : '—'
                      const unit = it.raw_materials?.base_unit ?? mat?.base_unit ?? ''
                      return (
                        <tr key={it.id} style={{ borderBottom: '1px solid #F4E8DE' }}>
                          <th scope="row" className="py-2.5 px-3.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{matName}</th>
                          <td className="py-2.5 px-3.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{it.qty} {unit}</td>
                          {seeCosts && <td className="py-2.5 px-3.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{mat ? formatShekel(mat.avg_cost, lang) + '/' + unit : '—'}</td>}
                          {seeCosts && <td className="py-2.5 px-3.5" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{mat ? formatShekel(it.qty * mat.avg_cost, lang) : '—'}</td>}
                        </tr>
                      )
                    })}
                    {sel.recipe_items.length === 0 && (
                      <tr><td colSpan={seeCosts ? 4 : 2} className="py-3 px-3.5 text-sm" style={{ color: '#6E5446' }}>{t('rec_no_recipes')}</td></tr>
                    )}
                  </tbody>
                  {seeCosts && (
                    <tfoot>
                      <tr style={{ background: '#FFE8DC' }}>
                        <th scope="row" className="py-2.5 px-3.5 font-bold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{t('rec_batch_cost_row')}</th>
                        <td /><td />
                        <td className="py-2.5 px-3.5 font-bold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(costOf(sel.recipe_items), lang)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {seeCosts && (
                <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
                  <div className="basha-card">
                    <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rec_cost_per_piece')}</p>
                    <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 22 }}>{formatShekel(costOf(sel.recipe_items) / sel.yield_qty, lang)}</p>
                  </div>
                  {sel.type === 'base' ? (
                    <div className="basha-card" style={{ background: '#2B1A12', color: '#fff' }}>
                      <p className="m-0 text-sm" style={{ color: '#E6CFC0' }}>{t('rec_batch_cost')}</p>
                      <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 22, color: '#FFD31A' }}>{formatShekel(costOf(sel.recipe_items), lang)}</p>
                    </div>
                  ) : (
                    <div className="basha-card">
                      <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('rec_yield_card')}</p>
                      <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 22 }}>{sel.yield_qty}</p>
                    </div>
                  )}
                </div>
              )}
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{seeCosts ? t('rec_costs_note') : t('rec_view_only_note')}</p>
            </section>
          )}

          {/* production panel */}
          {record && sel && (
            <section className="basha-card flex flex-col gap-3.5" style={{ flex: '1 1 300px' }}>
              <h2 className="m-0 font-brand font-bold text-xl">{t('rec_production_title')}</h2>
              {sel.type !== 'base' ? (
                <p className="m-0 text-sm rounded-2xl p-3" style={{ background: '#FFF8F2', color: '#6E5446' }}>{t('rec_not_base_note')}</p>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-semibold" style={{ color: '#6E5446' }}>{t('rec_choose_flavor')}</span>
                    <div className="flex flex-wrap gap-2">
                      {activeFlavors.map((f) => (
                        <button
                          key={f.id}
                          onClick={() => { setFlavorId(f.id); setPErr('') }}
                          aria-pressed={flavorId === f.id}
                          className="rounded-full font-semibold text-sm cursor-pointer"
                          style={{ height: 40, padding: '0 14px', border: `2px solid ${flavorId === f.id ? '#F26522' : '#F1E2D6'}`, background: flavorId === f.id ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                        >
                          {name(f.name_en, f.name_ar)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{t('rec_batches')}</span>
                    <div className="flex items-center gap-2.5">
                      <button aria-label="-" onClick={dec} className="rounded-xl border-0 font-bold cursor-pointer" style={{ width: 44, height: 44, background: '#FFE8DC', fontSize: 20 }}>−</button>
                      <span style={{ width: 28, textAlign: 'center', fontSize: 20, fontWeight: 800 }}>{n}</span>
                      <button aria-label="+" onClick={inc} className="rounded-xl border-0 font-bold cursor-pointer" style={{ width: 44, height: 44, background: '#FFE8DC', fontSize: 20 }}>+</button>
                    </div>
                  </div>
                  <label className="flex flex-col gap-1.5 text-sm">
                    <span style={{ color: '#6E5446', fontWeight: 600 }}>{t('rec_actual_yield')} · {t('rec_expected_label').replace('{n}', String(expected))}</span>
                    <input className="basha-input" inputMode="numeric" value={actual} onChange={(e) => { setActual(e.target.value); setPErr('') }} style={{ fontWeight: 600 }} />
                  </label>
                  {seeCosts && (
                    <div className="flex flex-col text-sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      <div className="flex justify-between py-1.5" style={{ borderBottom: '1px solid #F4E8DE' }}><span>{t('rec_dough_cost')}</span><span>{formatShekel(pDough, lang)}</span></div>
                      <div className="flex justify-between py-1.5" style={{ borderBottom: '1px solid #F4E8DE' }}><span>{t('rec_topping_cost')}</span><span>{formatShekel(pTop, lang)}</span></div>
                      <div className="flex justify-between py-1.5" style={{ borderBottom: '1px solid #F4E8DE' }}>
                        <span>{t('rec_result_loss')}</span>
                        <span style={{ color: loss > 0 ? '#8E1F1F' : '#1F5C36', fontWeight: 600 }}>{loss}</span>
                      </div>
                      <div className="flex justify-between py-2 font-extrabold" style={{ fontSize: 17 }}><span>{t('rec_unit_cost')}</span><span>{formatShekel(pUnit, lang)}</span></div>
                    </div>
                  )}
                  {!seeCosts && (
                    <div className="flex justify-between py-1.5 text-sm" style={{ borderBottom: '1px solid #F4E8DE' }}>
                      <span>{t('rec_result_loss')}</span>
                      <span style={{ color: loss > 0 ? '#8E1F1F' : '#1F5C36', fontWeight: 600 }}>{loss}</span>
                    </div>
                  )}
                  {pErr && <p role="alert" className="m-0 font-semibold text-sm" style={{ color: '#8E1F1F' }}>{pErr}</p>}
                  <button className="basha-btn-primary" style={{ height: 52 }} disabled={busy || !flavorId} onClick={submitProduction}>{t('rec_record')}</button>
                </>
              )}
              {log.length > 0 && (
                <div className="flex flex-col gap-2 pt-3" style={{ borderTop: '1px solid #F1E2D6' }}>
                  <span className="text-sm font-semibold" style={{ color: '#6E5446' }}>{t('rec_recent_batches')}</span>
                  {log.map((lg, i) => (
                    <div key={i} className="flex justify-between gap-2 rounded-xl px-3 py-2.5 text-sm" style={{ background: '#FFF8F2' }}>
                      <span>{lg.text}</span>
                      <b style={{ fontVariantNumeric: 'tabular-nums' }}>{lg.qty}</b>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {batches.length > 0 && (
        <section className="basha-card overflow-x-auto">
          <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('rec_recent_batches')}</h2>
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('common_date')}</th>
                <th className="pb-2 font-semibold">{t('rec_choose_recipe')}</th>
                <th className="pb-2 font-semibold">{t('rec_choose_flavor')}</th>
                <th className="pb-2 font-semibold">{t('rec_batches')}</th>
                <th className="pb-2 font-semibold">{t('rec_actual_yield')}</th>
                {seeCosts && <th className="pb-2 font-semibold">{t('rec_result_unit_cost')}</th>}
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="py-2">{b.production_date}</td>
                  <td className="py-2">{b.recipes ? name(b.recipes.name_en, b.recipes.name_ar) : '—'}</td>
                  <td className="py-2 font-semibold">{b.flavors ? name(b.flavors.name_en, b.flavors.name_ar) : '—'}</td>
                  <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{b.batches}</td>
                  <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{b.actual_yield}</td>
                  {seeCosts && <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(b.unit_cost, lang)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ===== recipe editor slide-over ===== */}
      {panel === 'edit' && manage && (
        <SlideOver title={form.id ? t('rec_edit_recipe_btn') : t('rec_new_recipe_btn')} onClose={closeAll}>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('common_name_en')}><input className="basha-input" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
            <Field label={t('common_name_ar')}><input className="basha-input" dir="rtl" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
          </div>
          <Field label={t('rec_type')}>
            <div className="flex gap-2 flex-wrap">
              {(['base', 'topping', 'drink'] as const).map((tp) => (
                <button
                  key={tp}
                  onClick={() => setForm({ ...form, type: tp })}
                  aria-pressed={form.type === tp}
                  className="rounded-full font-semibold text-sm cursor-pointer"
                  style={{ height: 40, padding: '0 14px', border: `2px solid ${form.type === tp ? '#F26522' : '#F1E2D6'}`, background: form.type === tp ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {t(tp === 'base' ? 'rec_type_base' : tp === 'topping' ? 'rec_type_topping' : 'rec_type_drink')}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('rec_yield')}><input className="basha-input" inputMode="decimal" value={form.yield_qty} onChange={(e) => setForm({ ...form, yield_qty: e.target.value })} /></Field>

          {items.map((it, i) => {
            const m = byId[it.material_id]
            return (
              <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: '2fr 1fr auto' }}>
                <Field label={t('rec_material')}>
                  <select className="basha-input" value={it.material_id} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, material_id: e.target.value } : x)))}>
                    <option value="">—</option>
                    {materials.map((mm) => <option key={mm.id} value={mm.id}>{name(mm.name_en, mm.name_ar)}</option>)}
                  </select>
                </Field>
                <Field label={`${t('rec_qty_per_batch')}${m ? ` (${m.base_unit})` : ''}`}>
                  <input className="basha-input" inputMode="decimal" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
                </Field>
                <button
                  onClick={() => items.length > 1 && setItems(items.filter((_, j) => j !== i))}
                  aria-label={t('rec_delete_ingredient')}
                  className="rounded-xl border-0 font-bold text-lg cursor-pointer"
                  style={{ width: 44, height: 46, background: '#F9DADA', color: '#8E1F1F' }}
                >
                  −
                </button>
              </div>
            )
          })}
          <button className="basha-btn-secondary self-start" style={{ alignSelf: 'flex-start' }} onClick={() => setItems([...items, { material_id: materials[0]?.id ?? '', qty: '' }])}>{t('rec_add_ingredient')}</button>

          <div className="flex justify-between items-center pt-3" style={{ borderTop: '1px dashed #E6CFC0' }}>
            <span className="font-semibold">{t('rec_batch_cost_row')}</span>
            <b style={{ fontSize: 20 }}>{formatShekel(formCost, lang)}</b>
          </div>
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('rec_active_toggle')}
          </label>
          {fErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{fErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveRecipe}>{t('common_save')}</button>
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

export default function RecipesPage() {
  return (
    <RequirePermission perms={['recipes_manage', 'production_record']}>
      <RecipesContent />
    </RequirePermission>
  )
}
