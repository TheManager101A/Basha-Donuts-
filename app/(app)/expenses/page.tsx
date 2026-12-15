'use client'
import { useEffect, useState } from 'react'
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
  const [showNew, setShowNew] = useState(false)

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

  const submit = async () => {
    if (!db || !form.category_id || !form.amount) return
    setBusy(true)
    setError(null)
    try {
      await api(db).recordExpense(
        form.category_id,
        toAgorot(Number(form.amount)),
        form.paid_from,
        form.date,
        form.description || undefined,
        form.recurring,
        form.paid_from === 'employee_cash' ? form.employee_id || undefined : undefined
      )
      setForm(blank)
      setShowNew(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const thisMonthTotal = expenses
    .filter((e) => e.expense_date.slice(0, 7) === new Date().toISOString().slice(0, 7))
    .reduce((s, e) => s + e.amount, 0)

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  const paidFromLabel = (v: string) => t(v === 'owner_cash' ? 'exp_owner_cash' : v === 'bank_transfer' ? 'exp_bank_transfer' : v === 'card' ? 'exp_card' : 'exp_employee_cash')

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_expenses')}</h1>
        <button className="basha-btn-primary" onClick={() => setShowNew((v) => !v)}>{t('exp_add_expense')}</button>
      </div>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}

      <div className="basha-card" style={{ maxWidth: 260 }}>
        <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('exp_this_month')}</p>
        <p className="text-3xl font-extrabold mt-1.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(thisMonthTotal, lang)}</p>
      </div>

      {showNew && (
        <section className="basha-card flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <Field label={t('exp_category')}>
              <select className="basha-input" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                <option value="">—</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{name(c.name_en, c.name_ar)}</option>)}
              </select>
            </Field>
            <Field label={t('exp_amount')}><input className="basha-input" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label={t('common_date')}><input className="basha-input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label={t('exp_paid_from')}>
              <select className="basha-input" value={form.paid_from} onChange={(e) => setForm({ ...form, paid_from: e.target.value as any })}>
                <option value="owner_cash">{t('exp_owner_cash')}</option>
                <option value="bank_transfer">{t('exp_bank_transfer')}</option>
                <option value="card">{t('exp_card')}</option>
                <option value="employee_cash">{t('exp_employee_cash')}</option>
              </select>
            </Field>
            {form.paid_from === 'employee_cash' && (
              <Field label={t('exp_employee')}>
                <select className="basha-input" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                  <option value="">—</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                </select>
              </Field>
            )}
            <Field label={t('exp_description')}><input className="basha-input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm" style={{ flex: '1 1 160px' }}>
              <input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} />
              {t('exp_recurring')}
            </label>
          </div>
          <div className="flex gap-2">
            <button className="basha-btn-primary" disabled={busy} onClick={submit}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setShowNew(false)}>{t('common_cancel')}</button>
          </div>
        </section>
      )}

      <section className="basha-card overflow-x-auto">
        {expenses.length === 0 ? <p className="text-[#6E5446] text-sm">{t('exp_no_expenses')}</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('common_date')}</th>
                <th className="pb-2 font-semibold">{t('exp_category')}</th>
                <th className="pb-2 font-semibold">{t('exp_description')}</th>
                <th className="pb-2 font-semibold">{t('exp_paid_from')}</th>
                <th className="pb-2 font-semibold">{t('exp_amount')}</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="py-2.5">{e.expense_date}</td>
                  <td className="py-2.5 font-semibold">{e.expense_categories ? name(e.expense_categories.name_en, e.expense_categories.name_ar) : '—'}</td>
                  <td className="py-2.5" style={{ color: '#6E5446' }}>{e.description ?? '—'}</td>
                  <td className="py-2.5">{paidFromLabel(e.paid_from)}</td>
                  <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatShekel(e.amount, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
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

export default function ExpensesPage() {
  return (
    <RequirePermission perms={['expenses_manage']}>
      <ExpensesContent />
    </RequirePermission>
  )
}
