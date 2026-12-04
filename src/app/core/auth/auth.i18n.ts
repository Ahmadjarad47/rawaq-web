import { Messages } from '../i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'auth.title': 'تسجيل الدخول', 'auth.sub': 'ادخل إلى لوحة إدارة رواق',
    'auth.email': 'البريد الإلكتروني', 'auth.password': 'كلمة المرور', 'auth.submit': 'دخول', 'auth.showPwd': 'إظهار كلمة المرور', 'auth.hidePwd': 'إخفاء كلمة المرور',
    'auth.demoTitle': 'حسابات تجريبية', 'auth.demoHint': 'كلمة المرور لكل الحسابات التجريبية: {pwd}',
    'auth.err.invalid': 'البريد أو كلمة المرور غير صحيحة', 'auth.err.locked': 'الحساب مقفل بعد محاولات فاشلة. تواصل مع مدير النظام لفك القفل.',
    'auth.err.suspended': 'هذا الحساب موقوف. تواصل مع مدير النظام.', 'auth.err.required': 'أدخل البريد وكلمة المرور',
    'auth.welcome': 'مرحبًا {name}', 'auth.mustChange': 'يجب تغيير كلمة المرور في أقرب وقت', 'auth.noAccess': 'ليست لديك صلاحية لفتح هذه الصفحة',
    'auth.backSite': 'العودة للموقع العام',
    'auth.d.unknown': 'حساب غير موجود', 'auth.d.suspended': 'محاولة دخول إلى حساب موقوف', 'auth.d.locked': 'محاولة دخول إلى حساب مقفل',
    'auth.d.failed': 'محاولة دخول فاشلة ({n}/{max})', 'auth.d.lockedNow': 'محاولة دخول فاشلة ({n}/{max}) - تم قفل الحساب', 'auth.d.ok': 'تسجيل دخول ناجح',
    'auth.d.logout': 'تسجيل خروج', 'auth.d.switch': 'تبديل المستخدم (تجريبي) من {from}',
    'nav.users': 'إدارة المستخدمين', 'nav.group.admin': 'الإدارة', 'menu.account': 'حساب المستخدم', 'menu.profile': 'الملف الشخصي', 'menu.switch': 'تبديل المستخدم (تجريبي)', 'menu.logout': 'تسجيل الخروج',
  },
  en: {
    'auth.title': 'Sign in', 'auth.sub': 'Access the Rawaq admin dashboard',
    'auth.email': 'Email', 'auth.password': 'Password', 'auth.submit': 'Sign in', 'auth.showPwd': 'Show password', 'auth.hidePwd': 'Hide password',
    'auth.demoTitle': 'Demo accounts', 'auth.demoHint': 'Password for every demo account: {pwd}',
    'auth.err.invalid': 'Incorrect email or password', 'auth.err.locked': 'The account is locked after failed attempts. Ask an administrator to unlock it.',
    'auth.err.suspended': 'This account is suspended. Contact an administrator.', 'auth.err.required': 'Enter your email and password',
    'auth.welcome': 'Welcome {name}', 'auth.mustChange': 'You must change your password soon', 'auth.noAccess': 'You do not have permission to open this page',
    'auth.backSite': 'Back to the public site',
    'auth.d.unknown': 'unknown account', 'auth.d.suspended': 'sign-in attempt on a suspended account', 'auth.d.locked': 'sign-in attempt on a locked account',
    'auth.d.failed': 'failed sign-in attempt ({n}/{max})', 'auth.d.lockedNow': 'failed sign-in attempt ({n}/{max}) - account locked', 'auth.d.ok': 'successful sign-in',
    'auth.d.logout': 'signed out', 'auth.d.switch': 'switched user (demo) from {from}',
    'nav.users': 'User management', 'nav.group.admin': 'Administration', 'menu.account': 'User account', 'menu.profile': 'My profile', 'menu.switch': 'Switch user (demo)', 'menu.logout': 'Sign out',
  },
};
