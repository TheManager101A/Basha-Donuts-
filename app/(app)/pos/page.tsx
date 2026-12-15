'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot, type PaymentMethod, type SaleItem } from '@/lib/api'

type Product = {
  product_id: string
  name_en: string
  name_ar: string
  category: string
  price: number
  stock_mode: 'to_stock' | 'to_order'
  pieces_per_unit: number
  uses_flavor_price: boolean
  sort_order: number
}
type Flavor = { flavor_id: string; name_en: string; name_ar: string; extra_price: number; color: string | null; available: number; sort_order: number }

type CartLine = {
  key: string
  name: string
  color: string | null
  qty: number
  unitPrice: number
  item: SaleItem
}

type Tile = {
  key: string
  name: string
  color: string
  price: number
  available: number | null // null = made to order (unlimited)
  disabled: boolean
  onClick: () => void
}

const BOX_COLORS = ['#F26522', '#C94A12', '#FFD31A', '#D08A2E', '#7A4B2A']
const DRINK_COLORS = ['#4A2C1D', '#C9A27E', '#6B3A22', '#8DB255', '#B9783F']

function Donut({ color }: { color: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="#E9B98A" />
      <circle cx="40" cy="40" r="30" fill={color} />
      <circle cx="40" cy="40" r="11" fill="#FFF8F2" />
    </svg>
  )
}

function PosContent() {
  const { db, whoami, refreshWhoami } = useAuth()
  const { t, lang } = useLang()
  const [products, setProducts] = useState<Product[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const [flavorPicker, setFlavorPicker] = useState<Product | null>(null)
  const [openingFloat, setOpeningFloat] = useState('0')
  const [busy, setBusy] = useState(false)
  const [discountPct, setDiscountPct] = useState('0')
  const [payment, setPayment] = useState<PaymentMethod>('cash')
  const [cashAmount, setCashAmount] = useState('')
  const [lastSale, setLastSale] = useState<{ sale_id: string; receipt_no: number; total: number } | null>(null)
  const [receipt, setReceipt] = useState<Record<string, any> | null>(null)
  const [shiftCash, setShiftCash] = useState<{ cash_sales: number; cash_sales_count: number; opened_at: string } | null>(null)

  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const loadCatalog = () => {
    if (!db) return Promise.resolve()
    return api(db)
      .catalog()
      .then(({ products, flavors }) => {
        setProducts(products as Product[])
        setFlavors(flavors as Flavor[])
      })
  }

  const loadShiftSummary = () => {
    if (!db || !whoami?.open_shift_id) return
    api(db)
      .shiftSummary(whoami.open_shift_id)
      .then((s: any) => setShiftCash({ cash_sales: Number(s.cash_sales) || 0, cash_sales_count: Number(s.cash_sales_count) || 0, opened_at: s.opened_at }))
      .catch(() => {})
  }

  useEffect(() => {
    if (!db) return
    let cancelled = false
    loadCatalog()
      .catch((e: any) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db])

  useEffect(() => {
    loadShiftSummary()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, whoami?.open_shift_id])

  // ---- build category tiles straight from the real catalog (no demo data) ----
  const categories = useMemo(() => {
    const order: string[] = []
    for (const p of products) if (!order.includes(p.category)) order.push(p.category)
    const totalFlavorStock = flavors.reduce((s, f) => s + (f.available || 0), 0)
    const byCat: Record<string, Tile[]> = {}
    let colorI = 0

    for (const p of products) {
      byCat[p.category] = byCat[p.category] || []
      if (p.stock_mode === 'to_order' || p.pieces_per_unit === 0) {
        // made-to-order items (drinks): no flavor, unlimited availability
        byCat[p.category].push({
          key: p.product_id,
          name: name(p.name_en, p.name_ar),
          color: DRINK_COLORS[colorI++ % DRINK_COLORS.length],
          price: p.price,
          available: null,
          disabled: false,
          onClick: () => addToCart(p),
        })
      } else if (p.uses_flavor_price) {
        // flavor-priced single pieces: one tile per flavor, exactly like the approved design
        for (const f of [...flavors].sort((a, b) => a.sort_order - b.sort_order)) {
          byCat[p.category].push({
            key: p.product_id + '::' + f.flavor_id,
            name: name(f.name_en, f.name_ar),
            color: f.color || '#F26522',
            price: p.price + f.extra_price,
            available: f.available,
            disabled: f.available <= 0,
            onClick: () => addToCart(p, f),
          })
        }
      } else {
        // boxes: fixed price, needs one flavor chosen for the whole box (the DB also supports a
        // per-piece "components" mix for a true mixed box, but the approved mockup does not show
        // that picker, so we keep the single-flavor flow here — see handoff notes)
        const estAvailable = p.pieces_per_unit > 0 ? Math.floor(totalFlavorStock / p.pieces_per_unit) : null
        byCat[p.category].push({
          key: p.product_id,
          name: name(p.name_en, p.name_ar),
          color: BOX_COLORS[colorI++ % BOX_COLORS.length],
          price: p.price,
          available: estAvailable,
          disabled: estAvailable !== null && estAvailable <= 0,
          onClick: () => setFlavorPicker(p),
        })
      }
    }
    return { order, byCat }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, flavors, lang])

  useEffect(() => {
    if (!activeCat && categories.order.length > 0) setActiveCat(categories.order[0])
    if (activeCat && !categories.order.includes(activeCat) && categories.order.length > 0) setActiveCat(categories.order[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories.order])

  const catLabel = (cat: string) => {
    const key = cat === 'donuts' ? 'pos_cat_donuts' : cat === 'boxes' ? 'pos_cat_boxes' : cat === 'drinks' ? 'pos_cat_drinks' : null
    return key ? t(key as any) : cat.charAt(0).toUpperCase() + cat.slice(1)
  }

  const addToCart = (p: Product, flavor?: Flavor) => {
    const unitPrice = p.price + (flavor ? flavor.extra_price : 0)
    const key = p.product_id + '::' + (flavor?.flavor_id ?? 'none')
    const lineName = flavor
      ? p.uses_flavor_price
        ? name(flavor.name_en, flavor.name_ar)
        : `${name(p.name_en, p.name_ar)} · ${name(flavor.name_en, flavor.name_ar)}`
      : name(p.name_en, p.name_ar)
    const color = flavor?.color || '#F26522'
    const item: SaleItem = flavor ? { product_id: p.product_id, qty: 1, flavor_id: flavor.flavor_id } : { product_id: p.product_id, qty: 1 }
    setCart((c) => {
      const existing = c.find((l) => l.key === key)
      if (existing) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1, item: { ...l.item, qty: l.qty + 1 } } : l))
      return [...c, { key, name: lineName, color, qty: 1, unitPrice, item }]
    })
  }

  const changeQty = (key: string, delta: number) => {
    setCart((c) =>
      c
        .map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + delta), item: { ...l.item, qty: Math.max(0, l.qty + delta) } } : l))
        .filter((l) => l.qty > 0)
    )
  }

  const itemCount = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart])
  const subtotal = useMemo(() => cart.reduce((sum, l) => sum + l.unitPrice * l.qty, 0), [cart])
  const discountLimit = whoami?.discount_limit_pct ?? 0
  const discountPctNum = Math.min(Math.max(Number(discountPct) || 0, 0), discountLimit)
  const discountAmt = Math.floor((subtotal * discountPctNum) / 100)
  const total = Math.max(0, subtotal - discountAmt)
  const cashAmountAgorot = toAgorot(Number(cashAmount) || 0)

  const mixedValid = payment !== 'mixed' || (cashAmountAgorot >= 0 && cashAmountAgorot <= total)

  const resetSaleForm = () => {
    setCart([])
    setDiscountPct('0')
    setPayment('cash')
    setCashAmount('')
  }

  const charge = async () => {
    if (!db || cart.length === 0 || busy) return
    if (!mixedValid) {
      setError(t('pos_mixed_invalid'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const items: SaleItem[] = cart.map((l) => l.item)
      const clientId = crypto.randomUUID()
      const result = await api(db).createSale(clientId, items, payment, discountAmt, payment === 'mixed' ? cashAmountAgorot : undefined)
      setLastSale({ sale_id: result.sale_id, receipt_no: result.receipt_no, total: result.total })
      resetSaleForm()
      loadCatalog().catch(() => {})
      loadShiftSummary()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const openShift = async () => {
    if (!db) return
    setBusy(true)
    setError(null)
    try {
      await api(db).openShift(toAgorot(Number(openingFloat) || 0))
      await refreshWhoami()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const viewReceipt = async (saleId: string) => {
    if (!db) return
    setError(null)
    try {
      const r = await api(db).getReceipt(saleId)
      setReceipt(r)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const printReceipt = () => {
    if (!receipt) return
    const win = window.open('', '_blank', 'width=380,height=640')
    if (!win) return
    const rows = (receipt.items as any[])
      .map((it) => {
        const pname = name(it.product_en, it.product_ar)
        const fname = it.flavor_en ? ' · ' + name(it.flavor_en, it.flavor_ar) : ''
        return `<tr><td>${pname}${fname} ×${it.qty}</td><td style="text-align:${lang === 'ar' ? 'left' : 'right'}">${formatShekel(it.line_total, lang)}</td></tr>`
      })
      .join('')
    win.document.write(`<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
      <title>#${receipt.receipt_no}</title>
      <style>body{font-family:sans-serif;padding:16px;color:#2B1A12}table{width:100%;border-collapse:collapse;font-size:14px}
      td{padding:4px 0}.tot{font-weight:800;font-size:18px;border-top:1px dashed #ccc;padding-top:8px}</style></head>
      <body><h2>${t('pos_receipt_title')} #${receipt.receipt_no}</h2>
      <table>${rows}</table>
      <table><tr class="tot"><td>${t('pos_subtotal')}</td><td style="text-align:${lang === 'ar' ? 'left' : 'right'}">${formatShekel(receipt.subtotal, lang)}</td></tr>
      <tr><td>${t('pos_discount')}</td><td style="text-align:${lang === 'ar' ? 'left' : 'right'}">${formatShekel(receipt.discount, lang)}</td></tr>
      <tr class="tot"><td>${t('pos_total')}</td><td style="text-align:${lang === 'ar' ? 'left' : 'right'}">${formatShekel(receipt.total, lang)}</td></tr></table>
      ${receipt.footer ? `<p style="margin-top:16px;color:#6E5446;font-size:12px">${receipt.footer}</p>` : ''}
      <script>window.print()</script></body></html>`)
    win.document.close()
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  if (!whoami?.open_shift_id) {
    return (
      <div className="basha-card max-w-sm mx-auto flex flex-col gap-3 items-center text-center">
        <h1 className="font-brand text-2xl font-bold">{t('pos_title')}</h1>
        <p className="text-[#6E5446]">{t('pos_need_shift')}</p>
        {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
        <input className="basha-input" type="number" min={0} value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} placeholder={t('pos_opening_float')} />
        <button className="basha-btn-primary w-full" disabled={busy} onClick={openShift}>
          {t('pos_open_shift')}
        </button>
      </div>
    )
  }

  const tiles = activeCat ? categories.byCat[activeCat] || [] : []

  return (
    <div className="flex flex-wrap gap-5 items-start">
      <div className="flex-1 flex flex-col gap-5" style={{ flexBasis: 480 }}>
        <div>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 36 }}>{t('pos_title')}</h1>
          {whoami && (
            <p className="m-0 text-sm" style={{ color: '#6E5446' }}>
              {whoami.full_name}
              {shiftCash?.opened_at ? ` · ${t('pos_shift_open_since')} ${new Date(shiftCash.opened_at).toLocaleTimeString(lang === 'ar' ? 'ar-PS' : 'en-IL', { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          )}
          {shiftCash && (
            <p className="mt-0.5 text-[13px]" style={{ color: '#6E5446' }}>
              {t('pos_rung_up')}: {formatShekel(shiftCash.cash_sales, lang)} ({shiftCash.cash_sales_count})
            </p>
          )}
        </div>
        {error && <p className="text-[#8E1F1F] text-sm font-semibold basha-card">{error}</p>}

        <div role="tablist" className="flex gap-2.5 flex-wrap">
          {categories.order.map((cat) => (
            <button
              key={cat}
              role="tab"
              aria-selected={activeCat === cat}
              onClick={() => setActiveCat(cat)}
              className="rounded-full border-0 font-semibold text-[15px]"
              style={{ height: 48, padding: '0 22px', cursor: 'pointer', background: activeCat === cat ? '#2B1A12' : '#fff', color: activeCat === cat ? '#fff' : '#2B1A12' }}
            >
              {catLabel(cat)}
            </button>
          ))}
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))' }}>
          {tiles.map((tile) => {
            const out = tile.available !== null && tile.available <= 0
            const low = tile.available !== null && tile.available > 0 && tile.available <= 5
            const stockLabel = out ? t('pos_stock_out') : tile.available === null ? t('pos_stock_made_to_order') : `${tile.available} ${t('pos_stock_left')}`
            const chipStyle = out ? { background: '#F9DADA', color: '#8E1F1F' } : low ? { background: '#FDEFCF', color: '#7A4A00' } : { background: '#DFF3E6', color: '#1F5C36' }
            return (
              <button key={tile.key} onClick={tile.onClick} disabled={tile.disabled} className="basha-tile">
                <Donut color={tile.color} />
                <span className="font-bold text-[15px]">{tile.name}</span>
                <span className="text-sm font-semibold" style={{ color: '#C94A12' }}>{formatShekel(tile.price, lang)}</span>
                <span className="text-xs font-semibold rounded-full" style={{ padding: '3px 10px', ...chipStyle }}>{stockLabel}</span>
              </button>
            )
          })}
        </div>
      </div>

      <aside
        aria-label={t('pos_cart')}
        className="flex-1 flex flex-col gap-3.5 box-border p-6"
        style={{ flexBasis: 340, maxWidth: 420, background: '#fff', borderInlineStart: '1px solid #F1E2D6' }}
      >
        <div className="flex justify-between items-center">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 24 }}>{t('pos_cart')}</h2>
          {cart.length > 0 && (
            <button className="border-0 bg-transparent font-semibold text-sm" style={{ color: '#C94A12', cursor: 'pointer' }} onClick={() => setCart([])}>
              {t('pos_clear')}
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col gap-2.5 overflow-auto" style={{ minHeight: 0 }}>
          {cart.length === 0 ? (
            <p className="my-6 text-center text-[15px]" style={{ color: '#6E5446' }}>{t('pos_tap_to_add')}</p>
          ) : (
            cart.map((l) => (
              <div key={l.key} className="flex items-center gap-2.5 rounded-2xl" style={{ padding: '10px 12px', background: '#FFF8F2' }}>
                <span className="rounded-full flex-none" style={{ width: 14, height: 14, background: l.color || '#F26522' }} />
                <div className="flex-1 min-w-0">
                  <p className="m-0 font-semibold text-[15px] truncate">{l.name}</p>
                  <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{formatShekel(l.unitPrice, lang)}</p>
                </div>
                <button className="basha-qb" aria-label="-" onClick={() => changeQty(l.key, -1)}>−</button>
                <span className="w-6 text-center font-bold" style={{ fontVariantNumeric: 'tabular-nums' }}>{l.qty}</span>
                <button className="basha-qb" aria-label="+" onClick={() => changeQty(l.key, 1)}>+</button>
                <span className="text-sm font-bold text-end" style={{ width: 60, fontVariantNumeric: 'tabular-nums' }}>{formatShekel(l.unitPrice * l.qty, lang)}</span>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-col gap-1.5 pt-3" style={{ borderTop: '1px dashed #E6CFC0', fontVariantNumeric: 'tabular-nums' }}>
          <div className="flex justify-between text-[15px]" style={{ color: '#6E5446' }}>
            <span>{t('pos_items')}</span>
            <span>{itemCount}</span>
          </div>
          <div className="flex justify-between items-center text-[15px]" style={{ color: '#6E5446' }}>
            <span>
              {t('pos_discount')} {discountLimit > 0 && <span className="text-xs">({t('pos_discount_limit_note').replace('{pct}', String(discountLimit))})</span>}
            </span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={discountLimit}
                step={1}
                value={discountPct}
                disabled={discountLimit <= 0}
                onChange={(e) => setDiscountPct(e.target.value)}
                className="text-end"
                style={{ width: 48, height: 28, borderRadius: 8, border: '1.5px solid #E6CFC0', fontSize: 13 }}
              />
              <span>%</span>
              <span className="font-semibold">{formatShekel(discountAmt, lang)}</span>
            </span>
          </div>
          <div className="flex justify-between font-extrabold" style={{ fontSize: 26 }}>
            <span>{t('pos_total')}</span>
            <span>{formatShekel(total, lang)}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['cash', 'card', 'mixed'] as PaymentMethod[]).map((p) => (
            <button
              key={p}
              onClick={() => setPayment(p)}
              className="rounded-2xl font-semibold text-[15px]"
              style={{ height: 48, cursor: 'pointer', border: `2px solid ${payment === p ? '#F26522' : '#F1E2D6'}`, background: payment === p ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
            >
              {t(p === 'cash' ? 'pos_pay_cash' : p === 'card' ? 'pos_pay_card' : 'pos_pay_mixed')}
            </button>
          ))}
        </div>

        {payment === 'mixed' && (
          <div className="flex items-center gap-2.5">
            <label className="text-sm flex-1" style={{ color: '#6E5446' }}>
              {t('pos_cash_amount')}
              <input
                type="number"
                min={0}
                step={0.5}
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                className="basha-input mt-1"
                style={{ height: 40 }}
              />
            </label>
            <div className="text-sm" style={{ color: '#6E5446' }}>
              {t('pos_card_amount')}
              <p className="m-0 font-bold text-[#2B1A12]">{formatShekel(Math.max(0, total - cashAmountAgorot), lang)}</p>
            </div>
          </div>
        )}

        <button
          className="rounded-2xl border-0 font-bold text-white"
          style={{ height: 60, background: '#C94A12', fontSize: 18, cursor: busy || cart.length === 0 ? 'not-allowed' : 'pointer' }}
          disabled={busy || cart.length === 0 || !mixedValid}
          onClick={charge}
        >
          {t('pos_charge')} · {formatShekel(total, lang)}
        </button>

        {lastSale && (
          <div className="flex flex-col gap-1.5 rounded-xl px-3 py-2" style={{ background: '#DFF3E6', color: '#1F5C36' }}>
            <p role="status" className="m-0 text-sm font-semibold">
              {t('pos_sale_success')} · #{lastSale.receipt_no} · {formatShekel(lastSale.total, lang)}
            </p>
            <button className="self-start border-0 bg-transparent text-sm font-semibold underline" style={{ color: '#1F5C36', cursor: 'pointer' }} onClick={() => viewReceipt(lastSale.sale_id)}>
              {t('pos_view_receipt')}
            </button>
          </div>
        )}
      </aside>

      {flavorPicker && (
        <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(43,26,18,.4)', zIndex: 20 }} onClick={() => setFlavorPicker(null)}>
          <div className="basha-card w-full max-w-sm flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-brand text-xl font-bold m-0">{t('pos_choose_flavor')}</h2>
            <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('pos_choose_flavor_box')}</p>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
              {flavors
                .filter((f) => f.available > 0)
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((f) => (
                  <button
                    key={f.flavor_id}
                    className="basha-btn-secondary flex items-center gap-2 justify-center"
                    onClick={() => {
                      addToCart(flavorPicker, f)
                      setFlavorPicker(null)
                    }}
                  >
                    <span className="rounded-full flex-none" style={{ width: 10, height: 10, background: f.color || '#F26522' }} />
                    {name(f.name_en, f.name_ar)}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {receipt && (
        <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(43,26,18,.4)', zIndex: 30 }} onClick={() => setReceipt(null)}>
          <div className="basha-card w-full max-w-sm flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-brand text-xl font-bold m-0">{t('pos_receipt_title')} #{receipt.receipt_no}</h2>
            <div className="flex flex-col gap-1.5" style={{ maxHeight: 280, overflow: 'auto' }}>
              {(receipt.items as any[]).map((it, i) => (
                <div key={i} className="flex justify-between text-sm">
                  <span>
                    {name(it.product_en, it.product_ar)}
                    {it.flavor_en ? ` · ${name(it.flavor_en, it.flavor_ar)}` : ''} ×{it.qty}
                  </span>
                  <span className="font-semibold">{formatShekel(it.line_total, lang)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1 pt-2" style={{ borderTop: '1px dashed #E6CFC0' }}>
              <div className="flex justify-between text-sm" style={{ color: '#6E5446' }}>
                <span>{t('pos_subtotal')}</span>
                <span>{formatShekel(receipt.subtotal, lang)}</span>
              </div>
              <div className="flex justify-between text-sm" style={{ color: '#6E5446' }}>
                <span>{t('pos_discount')}</span>
                <span>{formatShekel(receipt.discount, lang)}</span>
              </div>
              <div className="flex justify-between font-extrabold text-lg">
                <span>{t('pos_total')}</span>
                <span>{formatShekel(receipt.total, lang)}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button className="basha-btn-secondary" onClick={() => setReceipt(null)}>{t('pos_close')}</button>
              <button className="basha-btn-primary" onClick={printReceipt}>{t('pos_print_receipt')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function PosPage() {
  return (
    <RequirePermission perms={['pos_sell']}>
      <PosContent />
    </RequirePermission>
  )
}
