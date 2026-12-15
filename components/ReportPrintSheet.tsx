// Off-screen printable layout used only for PDF export (see lib/pdfExport.ts).
// Kept deliberately simple (plain hex colors, no Tailwind utility classes
// that rely on oklch()/color-mix(), no CSS grid) so html2canvas-pro renders
// it reliably and identically to how the browser already shows it on screen.
import { formatShekel } from '@/lib/api'

type Group = 'day' | 'product' | 'flavor' | 'employee' | 'payment'
type Row = { key: string; label_en: string; label_ar: string; qty: number | null; orders: number; revenue: number | null }
type Tab = 'sales' | 'profit' | 'inventory' | 'production' | 'cash'

const S = {
  page: { background: '#fff', color: '#2B1A12', padding: 24, width: 780, fontFamily: "'Cairo','Baloo Bhaijaan 2',sans-serif" } as React.CSSProperties,
  h1: { margin: 0, fontSize: 24, fontWeight: 800 } as React.CSSProperties,
  sub: { margin: '4px 0 18px', fontSize: 13, color: '#6E5446' } as React.CSSProperties,
  h2: { margin: '18px 0 8px', fontSize: 16, fontWeight: 700 } as React.CSSProperties,
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 12 },
  th: { border: '1px solid #E6CFC0', background: '#FFE8DC', padding: '6px 8px', fontWeight: 700 } as React.CSSProperties,
  td: { border: '1px solid #E6CFC0', padding: '6px 8px' } as React.CSSProperties,
  statGrid: { display: 'flex', flexWrap: 'wrap' as const, gap: 10, marginBottom: 6 },
  stat: { border: '1px solid #E6CFC0', borderRadius: 8, padding: '8px 12px', minWidth: 140 } as React.CSSProperties,
  statLabel: { margin: 0, fontSize: 11, color: '#6E5446' } as React.CSSProperties,
  statValue: { margin: '2px 0 0', fontSize: 16, fontWeight: 800 } as React.CSSProperties,
}

export function ReportPrintSheet(props: {
  tab: Tab
  lang: 'ar' | 'en'
  t: (k: any) => string
  branchName: string
  from: string
  to: string
  rangeLabel: string
  group?: Group
  dayRows?: Row[]
  cashierRows?: Row[]
  rows?: Row[]
  profit?: Record<string, any> | null
  paymentRows?: Row[]
  stockByCategory?: { name_en: string; name_ar: string; items: number; value: number }[]
  seeCosts?: boolean
  production?: { batches: number; produced: number; loss: number; lossPct: number; wasteValue: number; flavorList: { name_en: string; name_ar: string; qty: number }[] }
  balances?: any[]
}) {
  const { tab, lang, t, branchName, from, to, rangeLabel } = props
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const align = lang === 'ar' ? 'right' : 'left'
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const tabTitle = tab === 'sales' ? t('rep_sales') : tab === 'profit' ? t('rep_profit') : tab === 'inventory' ? t('rep_tab_inventory') : tab === 'production' ? t('rep_tab_production') : t('rep_tab_cash')

  return (
    <div dir={dir} style={{ ...S.page, textAlign: align as any }}>
      <h1 style={S.h1}>{branchName}</h1>
      <p style={S.sub}>{tabTitle} — {rangeLabel} ({from} → {to})</p>

      {tab === 'sales' && (
        <>
          <div style={S.statGrid}>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_revenue')}</p><p style={S.statValue}>{formatShekel((props.dayRows ?? []).reduce((s, r) => s + (r.revenue ?? 0), 0), lang)}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_orders')}</p><p style={S.statValue}>{(props.dayRows ?? []).reduce((s, r) => s + r.orders, 0)}</p></div>
          </div>

          <h2 style={S.h2}>{t('rep_sales_by_day')}</h2>
          <table style={S.table}>
            <thead><tr><th style={S.th}>{t('common_date')}</th><th style={S.th}>{t('rep_orders')}</th><th style={S.th}>{t('rep_revenue')}</th></tr></thead>
            <tbody>
              {(props.dayRows ?? []).map((r) => (
                <tr key={r.key}><td style={S.td}>{name(r.label_en, r.label_ar)}</td><td style={S.td}>{r.orders}</td><td style={S.td}>{formatShekel(r.revenue ?? 0, lang)}</td></tr>
              ))}
            </tbody>
          </table>

          <h2 style={S.h2}>{t('rep_by_cashier')}</h2>
          <table style={S.table}>
            <thead><tr><th style={S.th}>{t('rep_col_employee')}</th><th style={S.th}>{t('rep_orders')}</th><th style={S.th}>{t('rep_revenue')}</th></tr></thead>
            <tbody>
              {(props.cashierRows ?? []).map((r) => (
                <tr key={r.key}><td style={S.td}>{name(r.label_en, r.label_ar)}</td><td style={S.td}>{r.orders}</td><td style={S.td}>{formatShekel(r.revenue ?? 0, lang)}</td></tr>
              ))}
            </tbody>
          </table>

          <h2 style={S.h2}>{t('rep_group')}</h2>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>{t('common_name_en')}</th>
                {props.group !== 'payment' && <th style={S.th}>{t('rep_qty')}</th>}
                <th style={S.th}>{t('rep_orders')}</th>
                <th style={S.th}>{t('rep_revenue')}</th>
              </tr>
            </thead>
            <tbody>
              {(props.rows ?? []).map((r) => (
                <tr key={r.key}>
                  <td style={S.td}>{name(r.label_en, r.label_ar)}</td>
                  {props.group !== 'payment' && <td style={S.td}>{r.qty ?? '—'}</td>}
                  <td style={S.td}>{r.orders}</td>
                  <td style={S.td}>{r.revenue != null ? formatShekel(r.revenue, lang) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'profit' && props.profit && (
        <>
          <div style={S.statGrid}>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_revenue')}</p><p style={S.statValue}>{formatShekel(props.profit.revenue, lang)}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_cogs')}</p><p style={S.statValue}>{formatShekel(props.profit.cogs, lang)}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_gross_profit')}</p><p style={S.statValue}>{formatShekel(props.profit.gross_profit, lang)}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_expenses')}</p><p style={S.statValue}>{formatShekel(props.profit.expenses, lang)}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_net_profit')}</p><p style={S.statValue}>{formatShekel(props.profit.net_profit, lang)}</p></div>
          </div>

          <h2 style={S.h2}>{t('rep_profit_by_product')}</h2>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>{t('common_name_en')}</th>
                <th style={S.th}>{t('rep_qty')}</th>
                <th style={S.th}>{t('rep_revenue')}</th>
                <th style={S.th}>{t('rep_cogs')}</th>
                <th style={S.th}>{t('rep_gross_profit')}</th>
              </tr>
            </thead>
            <tbody>
              {(props.profit.by_product ?? []).map((p: any) => (
                <tr key={p.product_id}>
                  <td style={S.td}>{name(p.name_en, p.name_ar)}</td>
                  <td style={S.td}>{p.sold}</td>
                  <td style={S.td}>{formatShekel(p.revenue, lang)}</td>
                  <td style={S.td}>{formatShekel(p.cost, lang)}</td>
                  <td style={S.td}>{formatShekel(p.profit, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 style={S.h2}>{t('rep_expenses_in_period')}</h2>
          <table style={S.table}>
            <thead><tr><th style={S.th}>{t('common_name_en')}</th><th style={S.th}>{t('rep_revenue')}</th></tr></thead>
            <tbody>
              {(props.profit.expenses_by_category ?? []).map((c: any, i: number) => (
                <tr key={i}><td style={S.td}>{name(c.name_en, c.name_ar)}</td><td style={S.td}>{formatShekel(c.amount, lang)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'inventory' && (
        <>
          <h2 style={S.h2}>{t('rep_stock_value_by_category')}</h2>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>{t('rep_col_category')}</th>
                <th style={S.th}>{t('rep_col_items')}</th>
                {props.seeCosts && <th style={S.th}>{t('rep_col_value')}</th>}
              </tr>
            </thead>
            <tbody>
              {(props.stockByCategory ?? []).map((c, i) => (
                <tr key={i}>
                  <td style={S.td}>{name(c.name_en, c.name_ar)}</td>
                  <td style={S.td}>{c.items}</td>
                  {props.seeCosts && <td style={S.td}>{formatShekel(c.value, lang)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'production' && props.production && (
        <>
          <div style={S.statGrid}>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_batches')}</p><p style={S.statValue}>{props.production.batches}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_donuts_produced')}</p><p style={S.statValue}>{Math.round(props.production.produced).toLocaleString()}</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_production_loss')}</p><p style={S.statValue}>{Math.round(props.production.loss)} · {props.production.lossPct.toFixed(1)}%</p></div>
            <div style={S.stat}><p style={S.statLabel}>{t('rep_waste_value')}</p><p style={S.statValue}>{formatShekel(props.production.wasteValue, lang)}</p></div>
          </div>
          <h2 style={S.h2}>{t('rep_produced_by_flavor')}</h2>
          <table style={S.table}>
            <thead><tr><th style={S.th}>{t('common_name_en')}</th><th style={S.th}>{t('rep_qty')}</th></tr></thead>
            <tbody>
              {props.production.flavorList.map((f, i) => (
                <tr key={i}><td style={S.td}>{name(f.name_en, f.name_ar)}</td><td style={S.td}>{Math.round(f.qty).toLocaleString()}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'cash' && (
        <table style={S.table}>
          <thead>
            <tr>
              <th style={S.th}>{t('rep_col_employee')}</th>
              <th style={S.th}>{t('rep_col_role')}</th>
              <th style={S.th}>{t('rep_col_open_shift')}</th>
              <th style={S.th}>{t('rep_col_balance')}</th>
            </tr>
          </thead>
          <tbody>
            {(props.balances ?? []).map((b: any) => (
              <tr key={b.employee_id}>
                <td style={S.td}>{b.full_name}</td>
                <td style={S.td}>{name(b.role_en, b.role_ar)}</td>
                <td style={S.td}>{b.open_shift_id ? t('common_yes') : t('common_no')}</td>
                <td style={S.td}>{formatShekel(b.balance, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
