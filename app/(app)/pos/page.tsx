'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot, type SaleItem } from '@/lib/api'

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
type Flavor = { flavor_id: string; name_en: string; name_ar: string; extra_price: number; color: string | null; available: number }

type CartLine = {
  key: string
  product: Product
  flavor?: Flavor
  qty: number
  unitPrice: number
}

function PosContent() {
  const { db, whoami, refreshWhoami } = useAuth()
  const { t, lang } = useLang()
  const [products, setProducts] = useState<Product[]>([])
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [flavorPicker, setFlavorPicker] = useState<Product | null>(null)
  const [openingFloat, setOpeningFloat] = useState('0')
  const [busy, setBusy] = useState(false)
  const [lastReceipt, setLastReceipt] = useState<string | null>(null)

  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  useEffect(() => {
    if (!db) return
    let cancelled = false
    api(db)
      .catalog()
      .then(({ products, flavors }) => {
        if (cancelled) return
        setProducts(products as Product[])
        setFlavors(flavors as Flavor[])
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [db])

  const addToCart = (p: Product, flavor?: Flavor) => {
    const unitPrice = p.price + (flavor ? flavor.extra_price : 0)
    const key = p.product_id + '::' + (flavor?.flavor_id ?? 'none')
    setCart((c) => {
      const existing = c.find((l) => l.key === key)
      if (existing) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
      return [...c, { key, product: p, flavor, qty: 1, unitPrice }]
    })
  }

  const handleProductClick = (p: Product) => {
    if (p.uses_flavor_price || (p.stock_mode === 'to_stock' && p.pieces_per_unit > 0)) {
      setFlavorPicker(p)
    } else {
      addToCart(p)
    }
  }

  const changeQty = (key: string, delta: number) => {
    setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + delta) } : l)).filter((l) => l.qty > 0))
  }

  const total = useMemo(() => cart.reduce((sum, l) => sum + l.unitPrice * l.qty, 0), [cart])

  const charge = async (payment: 'cash' | 'card') => {
    if (!db || cart.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const items: SaleItem[] = cart.map((l) =>
        l.flavor ? { product_id: l.product.product_id, qty: l.qty, flavor_id: l.flavor.flavor_id } : { product_id: l.product.product_id, qty: l.qty }
      )
      const clientId = crypto.randomUUID()
      const result = await api(db).createSale(clientId, items, payment)
      setCart([])
      setLastReceipt(`#${result.receipt_no} · ${formatShekel(result.total, lang)}`)
      // refresh flavor stock counts
      api(db)
        .catalog()
        .then(({ products, flavors }) => {
          setProducts(products as Product[])
          setFlavors(flavors as Flavor[])
        })
        .catch(() => {})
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

  const grouped: Record<string, Product[]> = {}
  for (const p of products) {
    grouped[p.category] = grouped[p.category] || []
    grouped[p.category].push(p)
  }

  return (
    <div className="flex flex-wrap gap-5 items-start">
      <div className="flex-1 flex flex-col gap-5" style={{ flexBasis: 480 }}>
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 36 }}>{t('pos_title')}</h1>
        {error && <p className="text-[#8E1F1F] text-sm font-semibold basha-card">{error}</p>}
        {lastReceipt && (
          <p className="text-sm font-semibold rounded-xl px-3 py-2 m-0" style={{ background: '#DFF3E6', color: '#1F5C36' }}>
            {t('pos_sale_success')} · {lastReceipt}
          </p>
        )}
        {Object.entries(grouped).map(([cat, items]) => (
          <div key={cat} className="flex flex-col gap-3">
            <h2 className="font-brand text-lg font-bold capitalize m-0">{cat}</h2>
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))' }}>
              {items.map((p) => {
                return (
                  <button key={p.product_id} onClick={() => handleProductClick(p)} className="basha-tile">
                    <svg width="64" height="64" viewBox="0 0 80 80" aria-hidden="true">
                      <circle cx="40" cy="40" r="36" fill="#E9B98A" />
                      <circle cx="40" cy="40" r="30" fill="#F26522" />
                      <circle cx="40" cy="40" r="11" fill="#FFF8F2" />
                    </svg>
                    <span className="font-bold text-[15px]">{name(p.name_en, p.name_ar)}</span>
                    <span className="text-sm font-semibold" style={{ color: '#C94A12' }}>{formatShekel(p.price, lang)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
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
            <p className="my-6 text-center text-[15px]" style={{ color: '#6E5446' }}>{t('pos_empty_cart')}</p>
          ) : (
            cart.map((l) => (
              <div key={l.key} className="flex items-center gap-2.5 rounded-2xl" style={{ padding: '10px 12px', background: '#FFF8F2' }}>
                <span className="rounded-full flex-none" style={{ width: 14, height: 14, background: '#F26522' }} />
                <div className="flex-1 min-w-0">
                  <p className="m-0 font-semibold text-[15px] truncate">
                    {name(l.product.name_en, l.product.name_ar)}
                    {l.flavor ? ` · ${name(l.flavor.name_en, l.flavor.name_ar)}` : ''}
                  </p>
                  <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{formatShekel(l.unitPrice, lang)}</p>
                </div>
                <button className="basha-qb" aria-label="-" onClick={() => changeQty(l.key, -1)}>−</button>
                <span className="w-6 text-center font-bold" style={{ fontVariantNumeric: 'tabular-nums' }}>{l.qty}</span>
                <button className="basha-qb" aria-label="+" onClick={() => changeQty(l.key, 1)}>+</button>
              </div>
            ))
          )}
        </div>
        <div className="flex flex-col gap-1.5 pt-3" style={{ borderTop: '1px dashed #E6CFC0', fontVariantNumeric: 'tabular-nums' }}>
          <div className="flex justify-between font-extrabold" style={{ fontSize: 26 }}>
            <span>{t('pos_total')}</span>
            <span>{formatShekel(total, lang)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="basha-btn-secondary" disabled={busy || cart.length === 0} onClick={() => charge('card')}>
            {t('pos_pay_card')}
          </button>
          <button
            className="rounded-2xl border-0 font-bold"
            style={{ height: 48, background: '#FFE8DC', color: '#2B1A12' }}
            disabled={busy || cart.length === 0}
          >
            {t('pos_pay_cash')}
          </button>
        </div>
        <button
          className="rounded-2xl border-0 font-bold text-white"
          style={{ height: 60, background: '#C94A12', fontSize: 18, cursor: 'pointer' }}
          disabled={busy || cart.length === 0}
          onClick={() => charge('cash')}
        >
          {t('pos_charge')} · {formatShekel(total, lang)}
        </button>
      </aside>

      {flavorPicker && (
        <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(43,26,18,.4)', zIndex: 20 }} onClick={() => setFlavorPicker(null)}>
          <div className="basha-card w-full max-w-sm flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-brand text-xl font-bold m-0">{t('pos_choose_flavor')}</h2>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
              {flavors
                .filter((f) => f.available > 0 || flavorPicker.stock_mode === 'to_order')
                .map((f) => (
                  <button
                    key={f.flavor_id}
                    className="basha-btn-secondary"
                    onClick={() => {
                      addToCart(flavorPicker, f)
                      setFlavorPicker(null)
                    }}
                  >
                    {name(f.name_en, f.name_ar)}
                  </button>
                ))}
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
