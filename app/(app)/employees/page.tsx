'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Profile = {
  id: string
  full_name: string
  phone: string | null
  role_id: string
  role_key: string
  role_en: string
  role_ar: string
  is_active: boolean
  hire_date: string | null
  language: string
  has_pin: boolean
}
type Role = { id: string; key: string; name_en: string; name_ar: string; permissions: string[]; discount_limit_pct: number; is_owner: boolean }
type Balance = { employee_id: string; balance: number; open_shift_id: string | null; open_since: string | null }
type CashTx = { id: string; type: string; amount: number; note: string | null; created_at: string }

const ALL_PERMS = [
  'dashboard',
  'reports_view',
  'see_costs',
  'materials_manage',
  'recipes_manage',
  'production_record',
  'products_manage',
  'pos_sell',
  'sale_void',
  'cash_all',
  'stocktake_count',
  'stocktake_approve',
  'expenses_manage',
  'employees_manage',
  'settings_manage',
] as const

function EmployeesContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const canCash = can('cash_all')

  const [profiles, setProfiles] = useState<Profile[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [balances, setBalances] = useState<Record<string, Balance>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; warn?: boolean } | null>(null)
  const [roleFilter, setRoleFilter] = useState<string>('all')

  const load = () => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).profiles(), api(db).roles(), api(db).employeeBalances()])
      .then(([p, r, b]) => {
        setProfiles(p)
        setRoles(r)
        const bm: Record<string, Balance> = {}
        b.forEach((x: Balance) => (bm[x.employee_id] = x))
        setBalances(bm)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [db])

  const assignableRoles = roles.filter((r) => !r.is_owner)
  const roleById = useMemo(() => {
    const m: Record<string, Role> = {}
    roles.forEach((r) => (m[r.id] = r))
    return m
  }, [roles])

  const filteredProfiles = profiles.filter((p) => roleFilter === 'all' || p.role_key === roleFilter)

  const statusOf = (p: Profile): 'active' | 'onshift' | 'inactive' => {
    if (!p.is_active) return 'inactive'
    if (balances[p.id]?.open_shift_id) return 'onshift'
    return 'active'
  }
  const statusStyle = (s: 'active' | 'onshift' | 'inactive') =>
    s === 'inactive' ? { background: '#F1E2D6', color: '#4A362B' } : { background: '#DFF3E6', color: '#1F5C36' }
  const statusLabel = (s: 'active' | 'onshift' | 'inactive') => t(s === 'onshift' ? 'emp_status_onshift' : s === 'inactive' ? 'emp_status_inactive' : 'emp_status_active')

  // ===== add/edit employee slide-over =====
  const [panel, setPanel] = useState<'form' | 'pin' | 'cash' | null>(null)
  const blankForm = {
    id: null as string | null,
    full_name: '',
    role_id: '',
    phone: '',
    hire_date: '',
    language: 'ar' as 'ar' | 'en',
    is_active: true,
    pin: '',
    email: '',
    password: '',
  }
  const [form, setForm] = useState(blankForm)
  const [formErr, setFormErr] = useState('')
  const editingRole = form.role_id ? roleById[form.role_id] : undefined
  const usesPin = editingRole ? editingRole.key !== 'manager' && !editingRole.is_owner : true

  const openAdd = () => {
    setForm({ ...blankForm, role_id: assignableRoles.find((r) => r.key === 'cashier')?.id ?? assignableRoles[0]?.id ?? '' })
    setFormErr('')
    setPanel('form')
  }
  const openEdit = (p: Profile) => {
    setForm({
      id: p.id,
      full_name: p.full_name,
      role_id: p.role_id,
      phone: p.phone ?? '',
      hire_date: p.hire_date ?? '',
      language: (p.language as 'ar' | 'en') ?? 'ar',
      is_active: p.is_active,
      pin: '',
      email: '',
      password: '',
    })
    setFormErr('')
    setPanel('form')
  }

  const saveForm = async () => {
    if (!db) return
    if (!form.full_name.trim()) {
      setFormErr(t('emp_err_name'))
      return
    }
    if (!form.role_id) {
      setFormErr(t('emp_err_role'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (form.id) {
        await api(db).updateEmployee(form.id, form.full_name.trim(), form.role_id, form.phone || null, form.is_active, form.language)
        setToast({ text: t('emp_toast_saved').replace('{n}', form.full_name.trim()) })
      } else {
        if (usesPin) {
          if (!/^[0-9]{4,6}$/.test(form.pin)) {
            setFormErr(t('emp_err_pin_format'))
            setBusy(false)
            return
          }
          if (['0000', '1111', '1234', '123456', '000000', '111111'].includes(form.pin)) {
            setFormErr(t('emp_err_pin_easy'))
            setBusy(false)
            return
          }
        } else {
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) {
            setFormErr(t('emp_err_email'))
            setBusy(false)
            return
          }
          if (form.password.length < 10) {
            setFormErr(t('emp_err_password'))
            setBusy(false)
            return
          }
        }
        await api(db).createEmployee({
          full_name: form.full_name.trim(),
          role_id: form.role_id,
          phone: form.phone || undefined,
          hire_date: form.hire_date || undefined,
          language: form.language,
          pin: usesPin ? form.pin : undefined,
          email: usesPin ? undefined : form.email,
          password: usesPin ? undefined : form.password,
        })
        setToast({ text: t('emp_toast_added').replace('{n}', form.full_name.trim()) })
      }
      setPanel(null)
      load()
    } catch (e: any) {
      setFormErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== pin slide-over =====
  const [pinTarget, setPinTarget] = useState<Profile | null>(null)
  const [newPin, setNewPin] = useState('')
  const [pinErr, setPinErr] = useState('')
  const openPin = (p: Profile) => {
    setPinTarget(p)
    setNewPin('')
    setPinErr('')
    setPanel('pin')
  }
  const savePin = async () => {
    if (!db || !pinTarget) return
    if (!/^[0-9]{4,6}$/.test(newPin)) {
      setPinErr(t('emp_err_pin_format'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(db).setEmployeePin(pinTarget.id, newPin)
      setPanel(null)
      setToast({ text: t('emp_toast_saved').replace('{n}', pinTarget.full_name) })
      load()
    } catch (e: any) {
      setPinErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== cash slide-over =====
  const [cashTarget, setCashTarget] = useState<Profile | null>(null)
  const [cashForm, setCashForm] = useState({ type: 'advance' as 'advance' | 'deduction' | 'adjustment', amount: '', note: '' })
  const [cashErr, setCashErr] = useState('')
  const [cashHistory, setCashHistory] = useState<CashTx[]>([])
  const openCash = (p: Profile) => {
    setCashTarget(p)
    setCashForm({ type: 'advance', amount: '', note: '' })
    setCashErr('')
    setPanel('cash')
    if (db) api(db).employeeCashHistory(p.id).then(setCashHistory).catch(() => setCashHistory([]))
  }
  const postCash = async () => {
    if (!db || !cashTarget) return
    const amt = Number(cashForm.amount)
    if (!(amt > 0)) {
      setCashErr(t('inv_err_invalid_qty'))
      return
    }
    if (!cashForm.note.trim()) {
      setCashErr(t('shift_note'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(db).postEmployeeCash(cashTarget.id, cashForm.type, toAgorot(amt), cashForm.note.trim())
      setPanel(null)
      load()
    } catch (e: any) {
      setCashErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ===== role permissions matrix =====
  const toggling = can('employees_manage')
  const togglePerm = async (role: Role, perm: string) => {
    if (!db || role.is_owner) return
    const has = role.permissions.includes(perm)
    const next = has ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm]
    setRoles((rs) => rs.map((r) => (r.id === role.id ? { ...r, permissions: next } : r)))
    try {
      await api(db).updateRolePermissions(role.id, next)
      setToast({ text: `${name(role.name_en, role.name_ar)}: ${t(`emp_perm_${perm}` as any)} ${has ? t('emp_perm_blocked') : t('emp_perm_allowed')}`, warn: has })
    } catch (e: any) {
      setError(e.message)
      load()
    }
  }

  // ===== discount limits =====
  const managerRole = roles.find((r) => r.key === 'manager')
  const cashierRole = roles.find((r) => r.key === 'cashier')
  const [limM, setLimM] = useState('')
  const [limC, setLimC] = useState('')
  useEffect(() => {
    if (managerRole) setLimM(String(managerRole.discount_limit_pct))
    if (cashierRole) setLimC(String(cashierRole.discount_limit_pct))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managerRole?.discount_limit_pct, cashierRole?.discount_limit_pct])
  const saveLimits = async () => {
    if (!db) return
    const a = parseFloat(limM)
    const b = parseFloat(limC)
    if (!(a >= 0 && a <= 100 && b >= 0 && b <= 100)) {
      setToast({ text: t('emp_limits_bad'), warn: true })
      return
    }
    setBusy(true)
    try {
      if (managerRole) await api(db).updateRoleDiscountLimit(managerRole.id, a)
      if (cashierRole) await api(db).updateRoleDiscountLimit(cashierRole.id, b)
      setToast({ text: t('emp_limits_saved') })
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>

  return (
    <div className="flex flex-col gap-5" style={{ position: 'relative' }}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('emp_kicker')}</p>
          <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('emp_title')}</h1>
        </div>
        <button className="basha-btn-primary" onClick={openAdd}>+ {t('emp_add_employee')}</button>
      </div>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && (
        <p role="status" className="m-0 rounded-2xl px-4 py-3 font-semibold text-sm" style={toast.warn ? { background: '#FDEFCF', color: '#7A4A00' } : { background: '#DFF3E6', color: '#1F5C36' }}>
          {toast.text}
        </p>
      )}

      {/* role filter pills */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setRoleFilter('all')}
          className="rounded-full font-bold text-sm border-0"
          style={{ height: 40, padding: '0 14px', cursor: 'pointer', background: roleFilter === 'all' ? '#2B1A12' : '#fff', color: roleFilter === 'all' ? '#fff' : '#2B1A12' }}
        >
          {t('emp_role_all')}
        </button>
        {roles.map((r) => (
          <button
            key={r.id}
            onClick={() => setRoleFilter(r.key)}
            className="rounded-full font-bold text-sm border-0"
            style={{ height: 40, padding: '0 14px', cursor: 'pointer', background: roleFilter === r.key ? '#2B1A12' : '#fff', color: roleFilter === r.key ? '#fff' : '#2B1A12' }}
          >
            {name(r.name_en, r.name_ar)}
          </button>
        ))}
      </div>

      {/* employee table */}
      <section className="basha-card overflow-x-auto">
        {filteredProfiles.length === 0 ? (
          <p className="text-[#6E5446] text-sm m-0">{t('emp_no_employees')}</p>
        ) : (
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 900 }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="pb-2 font-semibold">{t('emp_col_employee')}</th>
                <th className="pb-2 font-semibold">{t('emp_role')}</th>
                <th className="pb-2 font-semibold">{t('emp_col_login')}</th>
                <th className="pb-2 font-semibold">{t('emp_col_shift')}</th>
                <th className="pb-2 font-semibold" style={{ textAlign: 'end' }}>{t('emp_col_cash_account')}</th>
                <th className="pb-2 font-semibold">{t('common_status')}</th>
                <th className="pb-2 font-semibold" />
              </tr>
            </thead>
            <tbody>
              {filteredProfiles.map((p) => {
                const bal = balances[p.id]
                const s = statusOf(p)
                return (
                  <tr key={p.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                    <th scope="row" className="py-2.5 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{p.full_name}</th>
                    <td className="py-2.5">{name(p.role_en, p.role_ar)}</td>
                    <td className="py-2.5" style={{ color: '#6E5446' }}>{t(p.has_pin ? 'emp_login_pin' : 'emp_login_email')}</td>
                    <td className="py-2.5" style={{ color: '#6E5446' }}>{bal?.open_shift_id ? t('emp_shift_open_since').replace('{t}', bal.open_since ? new Date(bal.open_since).toLocaleTimeString(lang === 'ar' ? 'ar-PS' : 'en-IL', { hour: '2-digit', minute: '2-digit' }) : '') : '—'}</td>
                    <td className="py-2.5 font-semibold" style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums', color: bal && bal.balance < 0 ? '#7A4A00' : '#2B1A12' }}>
                      {bal ? formatShekel(bal.balance, lang) : formatShekel(0, lang)}
                    </td>
                    <td className="py-2.5">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={statusStyle(s)}>{statusLabel(s)}</span>
                    </td>
                    <td className="py-2.5 flex gap-2 flex-wrap">
                      {p.role_key !== 'owner' && (
                        <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => openEdit(p)}>{t('common_edit')}</button>
                      )}
                      <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => openPin(p)}>{t('emp_set_pin')}</button>
                      {canCash && (
                        <button className="basha-btn-secondary" style={{ height: 32, padding: '0 12px' }} onClick={() => openCash(p)}>{t('emp_cash_adjust')}</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* role permissions matrix */}
      <section className="flex flex-col gap-3">
        <div className="flex justify-between items-baseline flex-wrap gap-2">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 22 }}>{t('emp_perms_title')}</h2>
          <span className="text-sm" style={{ color: '#6E5446' }}>{t('emp_perms_hint')}</span>
        </div>
        <div className="basha-card overflow-x-auto" style={{ padding: 0 }}>
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 760 }}>
            <thead>
              <tr>
                <th className="py-3 px-3 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left', background: '#2B1A12', color: '#fff' }}>{t('common_status') === t('common_status') ? '' : ''}</th>
                {roles.map((r) => (
                  <th key={r.id} className="py-3 px-3 font-semibold text-center" style={{ background: '#2B1A12', color: '#fff' }}>
                    {name(r.name_en, r.name_ar)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ALL_PERMS.map((perm) => (
                <tr key={perm} style={{ borderTop: '1px solid #F4E8DE' }}>
                  <th scope="row" className="py-2.5 px-3 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{t(`emp_perm_${perm}` as any)}</th>
                  {roles.map((r) => {
                    const on = r.is_owner || r.permissions.includes(perm)
                    const locked = r.is_owner || !toggling
                    return (
                      <td key={r.id} className="py-2 px-3" style={{ textAlign: 'center' }}>
                        <button
                          onClick={() => togglePerm(r, perm)}
                          disabled={locked}
                          aria-pressed={on}
                          aria-label={`${name(r.name_en, r.name_ar)}: ${t(`emp_perm_${perm}` as any)}`}
                          className="rounded-xl border-0 font-bold"
                          style={{ width: 40, height: 40, cursor: locked ? 'default' : 'pointer', background: on ? '#DFF3E6' : '#F4E8DE', color: on ? '#1F5C36' : '#6E5446' }}
                        >
                          {on ? '✓' : '—'}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* discount limits */}
        <div className="basha-card flex flex-wrap gap-3 items-end">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 18, minWidth: 180 }}>{t('emp_discount_limits')}</h2>
          <Field label={t('emp_discount_manager')}>
            <input className="basha-input" style={{ width: 140 }} inputMode="numeric" value={limM} onChange={(e) => setLimM(e.target.value)} />
          </Field>
          <Field label={t('emp_discount_cashier')}>
            <input className="basha-input" style={{ width: 140 }} inputMode="numeric" value={limC} onChange={(e) => setLimC(e.target.value)} />
          </Field>
          <button className="basha-btn-secondary" disabled={busy} onClick={saveLimits}>{t('emp_save_limits')}</button>
        </div>
      </section>

      {/* ===== add/edit employee slide-over ===== */}
      {panel === 'form' && (
        <SlideOver title={form.id ? t('emp_edit_title') : t('emp_add_title')} onClose={() => setPanel(null)}>
          <Field label={t('emp_full_name')}>
            <input className="basha-input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </Field>
          <Field label={t('emp_role')}>
            <div className="flex flex-wrap gap-2">
              {assignableRoles.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setForm({ ...form, role_id: r.id })}
                  className="rounded-full font-semibold text-sm"
                  style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${form.role_id === r.id ? '#F26522' : '#F1E2D6'}`, background: form.role_id === r.id ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {name(r.name_en, r.name_ar)}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('common_phone')}>
            <input className="basha-input" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          {!form.id && (
            <Field label={t('emp_hire_date')}>
              <input className="basha-input" type="date" value={form.hire_date} onChange={(e) => setForm({ ...form, hire_date: e.target.value })} />
            </Field>
          )}
          {!form.id && usesPin && (
            <Field label={t('emp_pin')}>
              <input className="basha-input" dir="ltr" inputMode="numeric" autoComplete="off" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} />
            </Field>
          )}
          {!form.id && !usesPin && (
            <>
              <Field label={t('emp_email')}>
                <input className="basha-input" dir="ltr" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label={t('emp_password_hint')}>
                <input className="basha-input" dir="ltr" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </Field>
            </>
          )}
          {form.id && (
            <label className="flex items-center gap-2.5 text-[15px] font-semibold">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#C94A12' }} />
              {t('common_active')}
            </label>
          )}
          {formErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{formErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={saveForm}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setPanel(null)}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== pin slide-over ===== */}
      {panel === 'pin' && pinTarget && (
        <SlideOver title={`${t('emp_set_pin')} — ${pinTarget.full_name}`} onClose={() => setPanel(null)}>
          <Field label={t('emp_reset_pin_hint')}>
            <input className="basha-input" dir="ltr" inputMode="numeric" autoComplete="off" value={newPin} onChange={(e) => { setNewPin(e.target.value); setPinErr('') }} />
          </Field>
          {pinErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{pinErr}</p>}
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={savePin}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setPanel(null)}>{t('common_cancel')}</button>
          </div>
        </SlideOver>
      )}

      {/* ===== cash slide-over ===== */}
      {panel === 'cash' && cashTarget && (
        <SlideOver title={`${t('emp_cash_adjust')} — ${cashTarget.full_name}`} onClose={() => setPanel(null)}>
          <Field label={t('emp_cash_adjust')}>
            <div className="flex flex-wrap gap-2">
              {(['advance', 'deduction', 'adjustment'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setCashForm({ ...cashForm, type: k })}
                  className="rounded-full font-semibold text-sm"
                  style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${cashForm.type === k ? '#F26522' : '#F1E2D6'}`, background: cashForm.type === k ? '#FFE8DC' : '#fff', color: '#2B1A12' }}
                >
                  {t(k === 'advance' ? 'emp_advance' : k === 'deduction' ? 'emp_deduction' : 'emp_adjustment')}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('exp_amount')}>
            <input className="basha-input" inputMode="decimal" value={cashForm.amount} onChange={(e) => { setCashForm({ ...cashForm, amount: e.target.value }); setCashErr('') }} />
          </Field>
          <Field label={t('shift_note')}>
            <input className="basha-input" value={cashForm.note} onChange={(e) => { setCashForm({ ...cashForm, note: e.target.value }); setCashErr('') }} />
          </Field>
          {cashErr && <p role="alert" className="m-0 font-semibold" style={{ color: '#8E1F1F' }}>{cashErr}</p>}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold" style={{ color: '#6E5446' }}>{t('emp_cash_history')}</span>
            {cashHistory.length === 0 ? (
              <p className="m-0 text-sm" style={{ color: '#6E5446' }}>{t('emp_cash_none')}</p>
            ) : (
              cashHistory.map((h) => (
                <div key={h.id} className="flex justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm" style={{ background: '#FFF8F2' }}>
                  <span>{new Date(h.created_at).toLocaleDateString(lang === 'ar' ? 'ar-PS' : 'en-IL')} · {h.type}{h.note ? ` · ${h.note}` : ''}</span>
                  <b style={{ color: h.amount >= 0 ? '#1F5C36' : '#8E1F1F', fontVariantNumeric: 'tabular-nums' }}>{h.amount >= 0 ? '+' : ''}{formatShekel(h.amount, lang)}</b>
                </div>
              ))
            )}
          </div>
          <div className="flex gap-2.5" style={{ marginTop: 'auto' }}>
            <button className="basha-btn-primary flex-1" disabled={busy} onClick={postCash}>{t('common_save')}</button>
            <button className="basha-btn-secondary" onClick={() => setPanel(null)}>{t('common_cancel')}</button>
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
        style={{ position: 'fixed', top: 0, bottom: 0, insetInlineEnd: 0, width: 'min(520px,100%)', background: '#fff', boxShadow: '0 0 40px rgba(43,26,18,.25)', padding: 28, zIndex: 31 }}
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

export default function EmployeesPage() {
  return (
    <RequirePermission perms={['employees_manage']}>
      <EmployeesContent />
    </RequirePermission>
  )
}
