'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Profile = { id: string; full_name: string; phone: string | null; role_id: string; role_key: string; role_en: string; role_ar: string; is_active: boolean; hire_date: string | null; language: string; has_pin: boolean }
type Role = { id: string; key: string; name_en: string; name_ar: string; is_owner: boolean }
type Balance = { employee_id: string; balance: number; open_shift_id: string | null; open_since: string | null }

function EmployeesContent() {
  const { db } = useAuth()
  const { t, lang } = useLang()
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [profiles, setProfiles] = useState<Profile[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [balances, setBalances] = useState<Record<string, Balance>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).profiles(), api(db).roles(), api(db).employeeBalances()])
      .then(([p, r, b]) => {
        setProfiles(p)
        setRoles(r.filter((x: Role) => !x.is_owner))
        const bm: Record<string, Balance> = {}
        b.forEach((x: Balance) => (bm[x.employee_id] = x))
        setBalances(bm)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  const [showNew, setShowNew] = useState(false)
  const blank = { full_name: '', role_id: '', phone: '', hire_date: '', language: 'ar' as 'ar' | 'en', loginMethod: 'pin' as 'pin' | 'email', pin: '', email: '', password: '' }
  const [form, setForm] = useState(blank)

  const createEmployee = async () => {
    if (!db || !form.full_name || !form.role_id) return
    setBusy(true)
    setError(null)
    try {
      await api(db).createEmployee({
        full_name: form.full_name,
        role_id: form.role_id,
        phone: form.phone || undefined,
        hire_date: form.hire_date || undefined,
        language: form.language,
        pin: form.loginMethod === 'pin' ? form.pin : undefined,
        email: form.loginMethod === 'email' ? form.email : undefined,
        password: form.loginMethod === 'email' ? form.password : undefined,
      })
      setForm(blank)
      setShowNew(false)
      setNotice(t('common_success'))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const [editing, setEditing] = useState<Profile | null>(null)
  const [eForm, setEForm] = useState({ full_name: '', role_id: '', phone: '', is_active: true })
  const openEdit = (p: Profile) => {
    setEditing(p)
    setEForm({ full_name: p.full_name, role_id: p.role_id, phone: p.phone ?? '', is_active: p.is_active })
  }
  const saveEdit = async () => {
    if (!db || !editing) return
    setBusy(true)
    setError(null)
    try {
      await api(db).updateEmployee(editing.id, eForm.full_name, eForm.role_id, eForm.phone || null, eForm.is_active)
      setEditing(null)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const [pinTarget, setPinTarget] = useState<Profile | null>(null)
  const [newPin, setNewPin] = useState('')
  const savePin = async () => {
    if (!db || !pinTarget || !newPin) return
    setBusy(true)
    setError(null)
    try {
      await api(db).setEmployeePin(pinTarget.id, newPin)
      setPinTarget(null)
      setNewPin('')
      setNotice(t('common_success'))
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const [cashTarget, setCashTarget] = useState<Profile | null>(null)
  const [cashForm, setCashForm] = useState({ type: 'advance' as 'advance' | 'deduction' | 'adjustment', amount: '', note: '' })
  const postCash = async () => {
    if (!db || !cashTarget || !cashForm.amount || !cashForm.note) return
    setBusy(true)
    setError(null)
    try {
      await api(db).postEmployeeCash(cashTarget.id, cashForm.type, toAgorot(Number(cashForm.amount)), cashForm.note)
      setCashTarget(null)
      setCashForm({ type: 'advance', amount: '', note: '' })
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_employees')}</h1>
        <button className="basha-btn-primary" onClick={() => setShowNew((v) => !v)}>{t('emp_add_employee')}</button>
      </div>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {notice && <p className="text-[#1F5C36] text-sm font-semibold">{notice}</p>}

      {showNew && (
        <section className="basha-card flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <Field label={t('emp_full_name')}><input className="basha-input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label={t('emp_role')}>
              <select className="basha-input" value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })}>
                <option value="">—</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
              </select>
            </Field>
            <Field label={t('common_phone')}><input className="basha-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label={t('emp_hire_date')}><input className="basha-input" type="date" value={form.hire_date} onChange={(e) => setForm({ ...form, hire_date: e.target.value })} /></Field>
            <Field label={t('emp_login_method')}>
              <select className="basha-input" value={form.loginMethod} onChange={(e) => setForm({ ...form, loginMethod: e.target.value as any })}>
                <option value="pin">{t('emp_pin')}</option>
                <option value="email">{t('emp_email')}</option>
              </select>
            </Field>
            {form.loginMethod === 'pin' ? (
              <Field label={t('emp_pin')}><input className="basha-input" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} /></Field>
            ) : (
              <>
                <Field label={t('emp_email')}><input className="basha-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
                <Field label={t('emp_password')}><input className="basha-input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button className="basha-btn-primary" disabled={busy} onClick={createEmployee}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setShowNew(false)}>{t('common_cancel')}</button>
          </div>
        </section>
      )}

      {editing && (
        <section className="basha-card flex flex-col gap-3">
          <h2 className="m-0 font-brand font-bold text-xl">{editing.full_name}</h2>
          <div className="flex flex-wrap gap-3">
            <Field label={t('emp_full_name')}><input className="basha-input" value={eForm.full_name} onChange={(e) => setEForm({ ...eForm, full_name: e.target.value })} /></Field>
            <Field label={t('emp_role')}>
              <select className="basha-input" value={eForm.role_id} onChange={(e) => setEForm({ ...eForm, role_id: e.target.value })}>
                {roles.map((r) => <option key={r.id} value={r.id}>{name(r.name_en, r.name_ar)}</option>)}
              </select>
            </Field>
            <Field label={t('common_phone')}><input className="basha-input" value={eForm.phone} onChange={(e) => setEForm({ ...eForm, phone: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm" style={{ flex: '1 1 160px' }}>
              <input type="checkbox" checked={eForm.is_active} onChange={(e) => setEForm({ ...eForm, is_active: e.target.checked })} />
              {t('common_active')}
            </label>
          </div>
          <div className="flex gap-2">
            <button className="basha-btn-primary" disabled={busy} onClick={saveEdit}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setEditing(null)}>{t('common_cancel')}</button>
          </div>
        </section>
      )}

      {pinTarget && (
        <section className="basha-card flex flex-col gap-3 max-w-sm">
          <h2 className="m-0 font-brand font-bold text-xl">{t('emp_set_pin')} — {pinTarget.full_name}</h2>
          <input className="basha-input" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder={t('emp_new_pin')} />
          <div className="flex gap-2">
            <button className="basha-btn-primary" disabled={busy} onClick={savePin}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setPinTarget(null)}>{t('common_cancel')}</button>
          </div>
        </section>
      )}

      {cashTarget && (
        <section className="basha-card flex flex-col gap-3 max-w-sm">
          <h2 className="m-0 font-brand font-bold text-xl">{t('emp_cash_adjust')} — {cashTarget.full_name}</h2>
          <select className="basha-input" value={cashForm.type} onChange={(e) => setCashForm({ ...cashForm, type: e.target.value as any })}>
            <option value="advance">{t('emp_advance')}</option>
            <option value="deduction">{t('emp_deduction')}</option>
            <option value="adjustment">{t('emp_adjustment')}</option>
          </select>
          <input className="basha-input" type="number" placeholder={t('exp_amount')} value={cashForm.amount} onChange={(e) => setCashForm({ ...cashForm, amount: e.target.value })} />
          <input className="basha-input" placeholder={t('shift_note')} value={cashForm.note} onChange={(e) => setCashForm({ ...cashForm, note: e.target.value })} />
          <div className="flex gap-2">
            <button className="basha-btn-primary" disabled={busy} onClick={postCash}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setCashTarget(null)}>{t('common_cancel')}</button>
          </div>
        </section>
      )}

      <section className="basha-card overflow-x-auto">
        {profiles.length === 0 ? <p className="text-[#6E5446] text-sm">{t('emp_no_employees')}</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('emp_full_name')}</th>
                <th className="pb-2 font-semibold">{t('emp_role')}</th>
                <th className="pb-2 font-semibold">{t('common_phone')}</th>
                <th className="pb-2 font-semibold">{t('emp_balance')}</th>
                <th className="pb-2 font-semibold">{t('common_status')}</th>
                <th className="pb-2 font-semibold">{t('common_actions')}</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="py-2.5 font-semibold">{p.full_name}{balances[p.id]?.open_shift_id && (
                    <span className="ms-2 px-2 py-0.5 rounded-full text-xs font-semibold" style={{ background: '#DFF3E6', color: '#1F5C36' }}>{t('emp_open_shift')}</span>
                  )}</td>
                  <td className="py-2.5">{name(p.role_en, p.role_ar)}</td>
                  <td className="py-2.5" style={{ color: '#6E5446' }}>{p.phone ?? '—'}</td>
                  <td className="py-2.5" style={{ fontVariantNumeric: 'tabular-nums' }}>{balances[p.id] ? formatShekel(balances[p.id].balance, lang) : '—'}</td>
                  <td className="py-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ background: p.is_active ? '#DFF3E6' : '#F1E2D6', color: p.is_active ? '#1F5C36' : '#6E5446' }}>
                      {t(p.is_active ? 'common_active' : 'common_inactive')}
                    </span>
                  </td>
                  <td className="py-2.5 flex gap-2 flex-wrap">
                    {p.role_key !== 'owner' && <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => openEdit(p)}>{t('common_edit')}</button>}
                    <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => setPinTarget(p)}>{t('emp_set_pin')}</button>
                    <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => setCashTarget(p)}>{t('emp_cash_adjust')}</button>
                  </td>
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

export default function EmployeesPage() {
  return (
    <RequirePermission perms={['employees_manage']}>
      <EmployeesContent />
    </RequirePermission>
  )
}
