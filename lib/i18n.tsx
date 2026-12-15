'use client'
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'

export type Lang = 'ar' | 'en'

const dict = {
  en: {
    appName: 'Basha Manager',
    appTagline: 'Management system',
    signOut: 'Sign out',
    loading: 'Loading…',
    comingSoon: 'Coming soon',
    comingSoonBody: 'This screen will be built in the next phase.',
    notAuthorized: 'You are not authorized to view this page.',
    nav_dashboard: 'Dashboard',
    nav_pos: 'Point of sale',
    nav_inventory: 'Raw materials',
    nav_recipes: 'Recipes & production',
    nav_products: 'Products & flavors',
    nav_stocktake: 'Stocktake',
    nav_shift: 'Shift & cash',
    nav_employees: 'Employees',
    nav_expenses: 'Expenses',
    nav_reports: 'Reports',
    nav_settings: 'Settings',
    login_title: 'Sign in',
    login_pin_tab: 'PIN (tablet)',
    login_email_tab: 'Email & password',
    login_email: 'Email',
    login_password: 'Password',
    login_signin: 'Sign in',
    login_pin_prompt: 'Enter your PIN',
    login_pin_sub: 'Start your shift on this device.',
    login_email_title: 'Admin sign-in',
    login_email_sub: 'For the owner and managers.',
    login_wrong_pin: 'Wrong PIN. Try again.',
    login_device_locked: 'Too many attempts. This device is locked for a few minutes.',
    login_failed: 'Sign-in failed. Check your details and try again.',
    login_clear: 'Clear',
    login_backspace: 'Delete',
    dashboard_sales: 'Sales',
    dashboard_orders: 'Orders',
    dashboard_avg_ticket: 'Avg. ticket',
    dashboard_gross_profit: 'Gross profit',
    dashboard_cogs: 'COGS',
    dashboard_donuts_sold: 'Donuts sold',
    dashboard_by_hour: 'Sales by hour',
    dashboard_top_flavors: 'Top flavors',
    dashboard_low_stock: 'Low stock',
    dashboard_open_shifts: 'Open shifts',
    dashboard_no_data: 'No data yet',
    dashboard_since: 'since',
    dashboard_good_morning: 'Good morning',
    dashboard_good_evening: 'Good evening',
    pos_title: 'Point of sale',
    pos_cart: 'Order',
    pos_clear: 'Clear',
    pos_empty_cart: 'Cart is empty',
    pos_total: 'Total',
    pos_pay_cash: 'Cash',
    pos_pay_card: 'Card',
    pos_charge: 'Charge',
    pos_need_shift: 'You need an open shift to sell.',
    pos_open_shift: 'Open shift',
    pos_opening_float: 'Opening float (₪)',
    pos_sale_success: 'Sale recorded',
    pos_choose_flavor: 'Choose flavor',
    pos_add: 'Add',
    shift_title: 'Shift & cash',
    shift_open_since: 'Open since',
    shift_expected_cash: 'Expected cash',
    shift_cash_sales: 'Cash sales',
    shift_opening_float: 'Opening float',
    shift_payouts: 'Payouts',
    shift_count_title: 'Count the drawer',
    shift_counted_cash: 'Counted cash (₪)',
    shift_note: 'Note (required if there is a difference)',
    shift_difference: 'Difference',
    shift_close: 'Close shift',
    shift_closed_ok: 'Shift closed and balanced',
    shift_closed_pending: 'Shift closed — waiting for manager approval',
    shift_no_open: 'No open shift',
    shift_step_review: 'Review',
    shift_step_count: 'Count & note',
    shift_step_confirm: 'Confirm',
    shift_step_done: 'Done',
    shift_confirm_title: 'Close your shift?',
    shift_closed_title: 'Shift closed',
    common_error: 'Something went wrong',
    common_retry: 'Retry',
    common_cancel: 'Cancel',
    common_confirm: 'Confirm',
    common_back: 'Back',
    common_continue: 'Continue',
  },
  ar: {
    appName: 'باشا مانجر',
    appTagline: 'نظام الإدارة',
    signOut: 'تسجيل الخروج',
    loading: 'جارٍ التحميل…',
    comingSoon: 'قريباً',
    comingSoonBody: 'سيتم بناء هذه الشاشة في المرحلة القادمة.',
    notAuthorized: 'غير مصرح لك بعرض هذه الصفحة.',
    nav_dashboard: 'لوحة التحكم',
    nav_pos: 'نقطة البيع',
    nav_inventory: 'المواد الخام',
    nav_recipes: 'الوصفات والإنتاج',
    nav_products: 'المنتجات والنكهات',
    nav_stocktake: 'الجرد',
    nav_shift: 'الوردية والنقدية',
    nav_employees: 'الموظفون',
    nav_expenses: 'المصاريف',
    nav_reports: 'التقارير',
    nav_settings: 'الإعدادات',
    login_title: 'تسجيل الدخول',
    login_pin_tab: 'رمز الدخول (جهاز لوحي)',
    login_email_tab: 'البريد الإلكتروني وكلمة المرور',
    login_email: 'البريد الإلكتروني',
    login_password: 'كلمة المرور',
    login_signin: 'دخول',
    login_pin_prompt: 'أدخل رمزك السري',
    login_pin_sub: 'ابدأ ورديتك على هذا الجهاز.',
    login_email_title: 'دخول الإدارة',
    login_email_sub: 'للمالك والمدراء.',
    login_wrong_pin: 'رمز خاطئ. حاول مرة أخرى.',
    login_device_locked: 'محاولات كثيرة جداً. هذا الجهاز مقفل لعدة دقائق.',
    login_failed: 'فشل تسجيل الدخول. تحقق من البيانات وحاول مرة أخرى.',
    login_clear: 'مسح',
    login_backspace: 'حذف',
    dashboard_sales: 'المبيعات',
    dashboard_orders: 'الطلبات',
    dashboard_avg_ticket: 'متوسط الفاتورة',
    dashboard_gross_profit: 'الربح الإجمالي',
    dashboard_cogs: 'تكلفة البضاعة',
    dashboard_donuts_sold: 'الدوناتس المباعة',
    dashboard_by_hour: 'المبيعات حسب الساعة',
    dashboard_top_flavors: 'أفضل النكهات',
    dashboard_low_stock: 'مخزون منخفض',
    dashboard_open_shifts: 'ورديات مفتوحة',
    dashboard_no_data: 'لا توجد بيانات بعد',
    dashboard_since: 'منذ',
    dashboard_good_morning: 'صباح الخير',
    dashboard_good_evening: 'مساء الخير',
    pos_title: 'نقطة البيع',
    pos_cart: 'الطلب',
    pos_clear: 'مسح',
    pos_empty_cart: 'السلة فارغة',
    pos_total: 'الإجمالي',
    pos_pay_cash: 'نقداً',
    pos_pay_card: 'بطاقة',
    pos_charge: 'إتمام البيع',
    pos_need_shift: 'تحتاج إلى فتح وردية حتى تتمكن من البيع.',
    pos_open_shift: 'فتح وردية',
    pos_opening_float: 'رصيد الافتتاح (₪)',
    pos_sale_success: 'تم تسجيل البيع',
    pos_choose_flavor: 'اختر النكهة',
    pos_add: 'إضافة',
    shift_title: 'الوردية والنقدية',
    shift_open_since: 'مفتوحة منذ',
    shift_expected_cash: 'النقدية المتوقعة',
    shift_cash_sales: 'مبيعات نقدية',
    shift_opening_float: 'رصيد الافتتاح',
    shift_payouts: 'مدفوعات',
    shift_count_title: 'عد الدرج',
    shift_counted_cash: 'النقدية المعدودة (₪)',
    shift_note: 'ملاحظة (مطلوبة في حال وجود فرق)',
    shift_difference: 'الفرق',
    shift_close: 'إغلاق الوردية',
    shift_closed_ok: 'تم إغلاق الوردية وهي متوازنة',
    shift_closed_pending: 'تم إغلاق الوردية — بانتظار موافقة المدير',
    shift_no_open: 'لا توجد وردية مفتوحة',
    shift_step_review: 'المراجعة',
    shift_step_count: 'العدّ والملاحظة',
    shift_step_confirm: 'التأكيد',
    shift_step_done: 'تم',
    shift_confirm_title: 'إغلاق ورديتك؟',
    shift_closed_title: 'انقفلت الوردية',
    common_error: 'حدث خطأ ما',
    common_retry: 'إعادة المحاولة',
    common_cancel: 'إلغاء',
    common_confirm: 'تأكيد',
    common_back: 'رجوع',
    common_continue: 'متابعة',
  },
} as const

export type DictKey = keyof typeof dict.en

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: DictKey) => string; dir: 'rtl' | 'ltr' }
const LangContext = createContext<Ctx | null>(null)

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('ar')

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? (localStorage.getItem('basha_lang') as Lang | null) : null
    if (stored === 'ar' || stored === 'en') setLangState(stored)
  }, [])

  const setLang = (l: Lang) => {
    setLangState(l)
    if (typeof window !== 'undefined') localStorage.setItem('basha_lang', l)
  }

  const dir = lang === 'ar' ? 'rtl' : 'ltr'

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  }, [lang, dir])

  const t = useMemo(() => (k: DictKey) => dict[lang][k] ?? dict.en[k] ?? String(k), [lang])

  return <LangContext.Provider value={{ lang, setLang, t, dir }}>{children}</LangContext.Provider>
}

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used within LanguageProvider')
  return ctx
}
