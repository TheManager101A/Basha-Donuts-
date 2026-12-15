'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Expense = {
  id: string; category_id: string; amount: number; expense_date: string; paid_from: string
  employee_id: string | null; description: string | null; recurring: boolean
  expense_categories: { name_en: string; name_ar: string } | null
}
type Category = { id: string; name_en: string; name_ar: string }

function monthStr(d = new Date()) {
  return d.toISOString().slice(0, 7)
}

function ExpensesContent() {
  const { db } = useAuth()
  const { t, lang } = useLang()
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [expenses, setExpenses] = useState<Expense[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [employees, setEmployees] = useState<{ id: string; full_name: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; warn?: boolean } | null>(null)
  const [catFilter, setCatFilter] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [editDesc, setEditDesc] = useState('')
  const [editRec, setEditRec] = useState(false)

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).expenses(), api(db).expenseCategories(), api(db).profiles()])
      .then(([e, c, p]) => {
        setExpenses(e)
        setCategories(c)
        setEmployees(p)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  const blank = { category_id: '', amount: '', paid_from: 'owner_cash' as 'owner_cash' | 'bank_transfer' | 'card' | 'employee_cash', employee_id: '', description: '', date: new Date().toISOString().slice(0, 10), recurring: false }
  const [form, setForm] = useState(blank)
  const [formErr, setFormErr] = useState('')

  useEffect(() => {
    if (!form.category_id && categories.length > 0) setForm((f) => ({ ...f, category_id: categories[0].id }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories])

  const submit = async () => {
    if (!db) return
    const a = Number(form.amount)
    if (!(a > 0)) {
      setFormErr(t('exp_err_invalid_amount'))
      return
    }
    if (!form.category_id) return
    setBusy(true)
    setFormErr('')
    setError(null)
    try {
      await api(db).recordExpense(
        form.category_id,
        toAgorot(a),
        form.paid_from,
        form.date,
        form.description || undefined,
        form.recurring,
        form.paid_from === 'employee_cash' ? form.employee_id || undefined : undefined
      )
      const catName = categories.find((c) => c.id === form.category_id)
      setForm({ ...blank, category_id: form.category_id, paid_from: form.paid_from, date: form.date })
      setToast({ text: `${t('exp_toast_saved')} · ${formatShekel(toAgorot(a), lang)} ${catName ? name(catName.name_en, catName.name_ar) : ''}` })
      load()
    } catch (e: any) {
      setFormErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const openEdit = (e: Expense) => {
    setEditId(e.id)
    setEditDesc(e.description ?? '')
    setEditRec(e.recurring)
  }
  const saveEdit = async () => {
    if (!db || !editId) return
    setBusy(true)
    setError(null)
    try {
      await api(db).updateExpense(editId, { description: editDesc || null, recurring: editRec })
      setToast({ text: t('exp_toast_updated') })
      setEditId(null)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const thisMonth = monthStr()
  const monthRows = useMemo(() => expenses.filter((e) => e.expense_date.slice(0, 7) === thisMonth), [expenses, thisMonth])

  const byCat = useMemo(() => {
    const sums: Record<string, number> = {}
    monthRows.forEach((e) => {
      sums[e.category_id] = (sums[e.category_id] || 0) + e.amount
    })
    return sums
  }, [monthRows])
  const maxCat = Math.max(1, ...categories.map((c) => byCat[c.id] || 0))

  const total = monthRows.reduce((s, e) => s + e.amount, 0)
  const recurringTotal = monthRows.filter((e) => e.recurring).reduce((s, e) => s + e.amount, 0)

  const shown = catFilter ? monthRows.filter((e) => e.category_id === catFilter) : monthRows

  const exportCsv = () => {
    const header = [t('common_date'), t('exp_category'), t('exp_description'), t('exp_paid_from'), t('exp_amount')]
    const lines = [header, ...shown.map((e) => [
      e.expense_date,
      e.expense_categories ? name(e.expense_categories.name_en, e.expense_categories.name_ar) : '',
      (e.description ?? '').replace(/"/g, '""'),
      paidFromLabel(e.paid_from),
      (e.amount / 100).toFixed(2),
    ])]
    const csv = '﻿' + lines.map((r) => r.map((c) => `"${c}"`).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `basha-expenses-${thisMonth}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  function paidFromLabel(v: string) {
    return t(v === 'owner_cash' ? 'exp_owner_cash' : v === 'bank_transfer' ? 'exp_bank_transfer' : v === 'card' ? 'exp_card' : 'exp_employee_cash')
  }

  const monthLabel = new Date().toLocaleDateString(lang === 'ar' ? 'ar-PS' : 'en-IL', { month: 'long', year: 'numeric' })

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{monthLabel}</p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_expenses')}</h1>
        </div>
        <button className="basha-btn-secondary" onClick={exportCsv}>{t('rep_export')}</button>
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p role="status" className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm" style={toast.warn ? { background: '#FDEFCF', color: '#7A4A00' } : { background: '#DFF3E6', color: '#1F5C36' }}>
          {toast.text}
        </p>
      )}

      <div className="flex flex-wrap gap-4 items-start">
        {/* left column */}
        <section className="flex flex-col gap-4" style={{ flex: '2 1 520px', minWidth: 0 }}>
          <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('exp_spent_this_month')}</p>
              <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28, fontVariantNumeric: 'tabular-nums' }}>{formatShekel(total, lang)}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('exp_recurring_card')}</p>
              <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28, fontVariantNumeric: 'tabular-nums' }}>{formatShekel(recurringTotal, lang)}</p>
            </div>
            <div className="basha-card">
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('exp_entries')}</p>
              <p className="font-extrabold" style={{ margin: '4px 0 0', fontSize: 28 }}>{monthRows.length}</p>
            </div>
          </div>

          <div className="basha-card flex flex-col gap-2">
            <div className="flex justify-between items-center">
              <h2 className="m-0 font-brand font-bold text-xl">{t('exp_by_category')}</h2>
              <button
                onClick={() => setCatFilter(null)}
                className="rounded-full font-semibold text-sm"
                style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: '1.5px solid #E6CFC0', background: catFilter ? '#fff' : '#2B1A12', color: catFilter ? '#2B1A12' : '#fff' }}
              >
                {t('exp_all')}
              </button>
            </div>
            {categories.map((c) => {
              const amt = byCat[c.id] || 0
              const on = catFilter === c.id
              return (
                <button
                  key={c.id}
                  onClick={() => setCatFilter(on ? null : c.id)}
                  className="flex items-center gap-3 text-sm border-0 cursor-pointer text-start"
                  style={{ background: on ? '#FFE8DC' : 'transparent', borderRadius: 10, padding: '6px 8px', color: '#2B1A12' }}
                >
                  <span style={{ width: 110, fontWeight: 600 }}>{name(c.name_en, c.name_ar)}</span>
                  <span style={{ flex: 1, height: 12, borderRadius: 999, background: '#FFE8DC' }}>
                    <span style={{ display: 'block', height: 12, borderRadius: 999, background: '#F26522', width: `${Math.round((amt / maxCat) * 100)}%` }} />
                  </span>
                  <span style={{ width: 90, textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(amt, lang)}</span>
                </button>
              )
            })}
          </div>

          <section className="basha-card overflow-x-auto">
            {shown.length === 0 ? <p className="text-[#6E5446] text-sm m-0">{t('exp_no_expenses')}</p> : (
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                    <th className="pb-2 font-semibold">{t('common_date')}</th>
                    <th className="pb-2 font-semibold">{t('exp_category')}</th>
                    <th className="pb-2 font-semibold">{t('exp_description')}</th>
                    <th className="pb-2 font-semibold">{t('exp_paid_from')}</th>
                    <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('exp_amount')}</th>
                    <th className="pb-2 font-semibold" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                      <td className="py-2.5">{e.expense_date}</td>
                      <th scope="row" className="py-2.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{e.expense_categories ? name(e.expense_categories.name_en, e.expense_categories.name_ar) : '—'}</th>
                      <td className="py-2.5" style={{ color: '#6E5446' }}>
                        {e.description ?? '—'}{e.recurring && <span className="text-xs font-semibold" style={{ color: '#7A4A00', marginInlineStart: 6 }}>· {t('exp_recurring')}</span>}
                      </td>
                      <td className="py-2.5">{paidFromLabel(e.paid_from)}</td>
                      <td className="py-2.5 font-semibold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{formatShekel(e.amount, lang)}</td>
                      <td className="py-2.5">
                        <button onClick={() => openEdit(e)} className="rounded-lg border-0 font-bold text-xs cursor-pointer" style={{ height: 32, padding: '0 10px', background: '#FFF8F2', color: '#2B1A12' }}>
                          {t('exp_edit')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </section>

        {/* right column: add expense */}
        <section className="basha-card flex flex-col gap-3.5" style={{ flex: '1 1 300px' }}>
          <h2 className="m-0 font-brand font-bold text-xl">{t('exp_add_expense')}</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const on = form.category_id === c.id
              return (
                <button
                  key={c.id}
                  onClick={() => setForm({ ...form, category_id: c.id })}
                  className="rounded-full font-semibold text-sm"
                  style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${on ? '#F26522' : '#F1E2D6'}`, background: on ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {name(c.name_en, c.name_ar)}
                </button>
              )
            })}
          </div>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('exp_amount')}><input className="basha-input" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label={t('common_date')}><input className="basha-input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          </div>
          <Field label={t('exp_description')}><input className="basha-input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label={t('exp_paid_from')}>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
              {(['owner_cash', 'bank_transfer', 'card', 'employee_cash'] as const).map((k) => {
                const on = form.paid_from === k
                return (
                  <button
                    key={k}
                    onClick={() => setForm({ ...form, paid_from: k })}
                    className="rounded-xl font-semibold text-sm"
                    style={{ height: 44, padding: '0 10px', cursor: 'pointer', border: `2px solid ${on ? '#F26522' : '#F1E2D6'}`, background: on ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                  >
                    {paidFromLabel(k)}
                  </button>
                )
              })}
            </div>
          </Field>
          {form.paid_from === 'employee_cash' && (
            <Field label={t('exp_employee')}>
              <select className="basha-input" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                <option value="">—</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              </select>
            </Field>
          )}
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('exp_recurring')}
          </label>
          {formErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{formErr}</p>}
          <button className="basha-btn-primary" disabled={busy} onClick={submit}>{t('exp_add_expense')}</button>
        </section>
      </div>

      {editId && (
        <SlideOver title={t('exp_edit_expense')} onClose={() => setEditId(null)}>
          <Field label={t('exp_description')}><input className="basha-input" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} /></Field>
          <label className="flex items-center gap-2.5 text-[15px] font-semibold">
            <input type="checkbox" checked={editRec} onChange={(e) => setEditRec(e.target.checked)} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
            {t('exp_recurring')}
          </label>
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveEdit}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setEditId(null)}>{t('common_cancel')}</button>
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
        style={{ position: 'fixed', top: 0, bottom: 0, insetInlineEnd: 0, width: 'min(420px,100%)', background: '#fff', boxShadow: '0 0 40px rgba(43,26,18,.25)', padding: 28, zIndex: 31 }}
      >
        <div className="flex justify-between items-center gap-3">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 22 }}>{title}</h2>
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

export default function ExpensesPage() {
  return (
    <RequirePermission perms={['expenses_manage']}>
      <ExpensesContent />
    </RequirePermission>
  )
}
