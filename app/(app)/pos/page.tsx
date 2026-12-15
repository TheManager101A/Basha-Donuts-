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
        <h1 className="font-brand text-3xl font-extrabold">{t('pos_title')}</h1>
        {error && <p className="text-[#8E1F1F] text-sm font-semibold basha-card">{error}</p>}
        {lastReceipt && (
          <p className="text-sm font-semibold rounded-xl px-3 py-2" style={{ background: '#DFF3E6', color: '#1F5C36' }}>
            {t('pos_sale_success')} · {lastReceipt}
          </p>
        )}
        {Object.entries(grouped).map(([cat, items]) => (
          <div key={cat} className="flex flex-col gap-2">
            <h2 className="font-brand text-lg font-bold capitalize">{cat}</h2>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))' }}>
              {items.map((p) => (
                <button key={p.product_id} onClick={() => handleProductClick(p)} className="basha-card text-left flex flex-col gap-1 cursor-pointer">
                  <span className="font-semibold text-sm">{name(p.name_en, p.name_ar)}</span>
                  <span className="text-[#C94A12] font-bold">{formatShekel(p.price, lang)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="basha-card flex flex-col gap-3" style={{ flex: '1 1 300px', maxWidth: 360 }}>
        <h2 className="font-brand text-xl font-bold m-0">{t('pos_cart')}</h2>
        {cart.length === 0 ? (
          <p className="text-[#6E5446] text-sm">{t('pos_empty_cart')}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {cart.map((l) => (
              <div key={l.key} className="flex justify-between items-center text-sm border-b border-[#F1E2D6] pb-2">
                <div>
                  <div className="font-semibold">{name(l.product.name_en, l.product.name_ar)}{l.flavor ? ` · ${name(l.flavor.name_en, l.flavor.name_ar)}` : ''}</div>
                  <div className="text-[#6E5446]">{formatShekel(l.unitPrice, lang)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button className="w-7 h-7 rounded-full bg-[#FFE8DC] font-bold" onClick={() => changeQty(l.key, -1)}>
                    −
                  </button>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{l.qty}</span>
                  <button className="w-7 h-7 rounded-full bg-[#FFE8DC] font-bold" onClick={() => changeQty(l.key, 1)}>
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex justify-between font-bold text-lg pt-2 border-t border-[#F1E2D6]">
          <span>{t('pos_total')}</span>
          <span>{formatShekel(total, lang)}</span>
        </div>
        <div className="flex gap-2">
          <button className="basha-btn-secondary flex-1" disabled={busy || cart.length === 0} onClick={() => charge('card')}>
            {t('pos_pay_card')}
          </button>
          <button className="basha-btn-primary flex-1" disabled={busy || cart.length === 0} onClick={() => charge('cash')}>
            {t('pos_pay_cash')}
          </button>
        </div>
      </div>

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
