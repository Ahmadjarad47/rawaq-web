import { ALL_PERMS, AuditEntry, PermAction, PermKey, PermModule, Role, Session, User, permKey } from '../../domain/users/user';

const grant = (modules: PermModule[], actions: PermAction[]): PermKey[] => modules.flatMap((m) => actions.map((a) => permKey(m, a)));
const ALL_MODULES = [...new Set(ALL_PERMS.map((p) => p.split('.')[0] as PermModule))];
const NO_USERS = ALL_MODULES.filter((m) => m !== 'users');

export const seedRoles = (): Role[] => [
  { id: 'owner', name: 'مالك النظام', nameEn: 'Owner', description: 'صلاحيات كاملة على كل الوحدات وإدارة المستخدمين', color: '#1C1C1A', system: true, permissions: [...ALL_PERMS] },
  { id: 'manager', name: 'مدير', nameEn: 'Manager', description: 'إدارة العمليات اليومية واعتماد المستندات دون إدارة المستخدمين', color: '#3e7eb6',
    system: false, permissions: [...grant(NO_USERS, ['view', 'create', 'edit', 'delete', 'approve', 'export']), 'users.view'] },
  { id: 'sales', name: 'مبيعات', nameEn: 'Sales', description: 'عروض الأسعار والطلبات والعملاء والكتالوج', color: '#2f8a62',
    system: false, permissions: [...grant(['quotes', 'orders', 'customers', 'contacts'], ['view', 'create', 'edit', 'export']), ...grant(['dashboard', 'catalog', 'delivery'], ['view'])] },
  { id: 'factory', name: 'مصنع', nameEn: 'Factory', description: 'المخزون وقوائم المواد والإنتاج والجودة', color: '#d69a2d',
    system: false, permissions: [...grant(['stock', 'bom', 'production', 'quality', 'vouchers'], ['view', 'create', 'edit']), ...grant(['dashboard', 'orders', 'purchasing', 'delivery', 'catalog'], ['view']), 'quality.approve', 'stock.export'] },
  { id: 'accountant', name: 'محاسب', nameEn: 'Accountant', description: 'المحاسبة والسندات والمشتريات والتقارير المالية', color: '#7a5ea8',
    system: false, permissions: [...grant(['accounting', 'vouchers', 'purchasing'], ['view', 'create', 'edit', 'approve', 'export']), ...grant(['dashboard', 'orders', 'customers', 'quotes'], ['view']), 'orders.export', 'customers.export'] },
  { id: 'installer', name: 'فني تركيب', nameEn: 'Installer', description: 'جداول التسليم والتركيب وفحوصات الموقع', color: '#c8493d',
    system: false, permissions: [...grant(['delivery'], ['view', 'edit']), ...grant(['dashboard', 'orders', 'contacts'], ['view']), 'quality.view', 'quality.create'] },
  { id: 'viewer', name: 'مشاهد', nameEn: 'Viewer', description: 'اطلاع فقط على معظم الوحدات', color: '#7b7476', system: false, permissions: grant(NO_USERS.filter((m) => m !== 'accounting'), ['view']) },
];

const iso = (daysAgo: number, h = 9, m = 0): string => {
  const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d.toISOString();
};
const day = (daysAgo: number): string => iso(daysAgo).slice(0, 10);

export const seedUsers = (): User[] => {
  const base = { failedLogins: 0, permissionOverrides: {}, mfaEnabled: false } as const;
  return [
    { ...base, id: 'u-owner', name: 'عبدالله المطيري', nameEn: 'Abdullah Al-Mutairi', email: 'owner@rawaq.example', phone: '+965 9900 1001', avatarColor: '#1C1C1A', roleId: 'owner', status: 'active', department: 'الإدارة', jobTitle: 'المدير العام', lastLoginAt: iso(0, 8, 15), createdAt: day(420), mfaEnabled: true },
    { ...base, id: 'u-fahad', name: 'فهد العجمي', nameEn: 'Fahad Al-Ajmi', email: 'fahad@rawaq.example', phone: '+965 9900 1002', avatarColor: '#3e7eb6', roleId: 'manager', status: 'active', department: 'الإدارة', jobTitle: 'مدير العمليات', lastLoginAt: iso(0, 7, 40), createdAt: day(380), mfaEnabled: true },
    { ...base, id: 'u-noura', name: 'نورة الرشيد', nameEn: 'Noura Al-Rasheed', email: 'noura@rawaq.example', phone: '+965 9900 1003', avatarColor: '#2f8a62', roleId: 'sales', status: 'active', department: 'المبيعات', jobTitle: 'مسؤولة مبيعات', lastLoginAt: iso(1, 16, 5), createdAt: day(300) },
    { ...base, id: 'u-yousef', name: 'يوسف الكندري', nameEn: 'Yousef Al-Kandari', email: 'yousef@rawaq.example', phone: '+965 9900 1004', avatarColor: '#2f8a62', roleId: 'sales', status: 'active', department: 'المبيعات', jobTitle: 'مندوب مبيعات', lastLoginAt: iso(2, 13, 20), createdAt: day(210), permissionOverrides: { 'orders.delete': true } },
    { ...base, id: 'u-mariam', name: 'مريم الصباح', nameEn: 'Mariam Al-Sabah', email: 'mariam@rawaq.example', phone: '+965 9900 1005', avatarColor: '#7a5ea8', roleId: 'accountant', status: 'active', department: 'المالية', jobTitle: 'محاسبة رئيسية', lastLoginAt: iso(0, 9, 2), createdAt: day(350), mfaEnabled: true },
    { ...base, id: 'u-khaled', name: 'خالد الهاجري', nameEn: 'Khaled Al-Hajri', email: 'khaled@rawaq.example', phone: '+965 9900 1006', avatarColor: '#d69a2d', roleId: 'factory', status: 'active', department: 'المصنع', jobTitle: 'مشرف الإنتاج', lastLoginAt: iso(1, 6, 50), createdAt: day(330) },
    { ...base, id: 'u-salem', name: 'سالم العنزي', nameEn: 'Salem Al-Enezi', email: 'salem@rawaq.example', phone: '+965 9900 1007', avatarColor: '#d69a2d', roleId: 'factory', status: 'active', department: 'المصنع', jobTitle: 'فني مخزون', lastLoginAt: iso(3, 7, 10), createdAt: day(250), permissionOverrides: { 'stock.delete': false } },
    { ...base, id: 'u-bader', name: 'بدر الشمري', nameEn: 'Bader Al-Shammari', email: 'bader@rawaq.example', phone: '+965 9900 1008', avatarColor: '#c8493d', roleId: 'installer', status: 'active', department: 'التركيب', jobTitle: 'فني تركيب أول', lastLoginAt: iso(1, 18, 30), createdAt: day(200) },
    { ...base, id: 'u-hamad', name: 'حمد الدوسري', nameEn: 'Hamad Al-Dosari', email: 'hamad@rawaq.example', phone: '+965 9900 1009', avatarColor: '#c8493d', roleId: 'installer', status: 'suspended', department: 'التركيب', jobTitle: 'فني تركيب', lastLoginAt: iso(40, 12, 0), createdAt: day(180), notes: 'إيقاف مؤقت بانتظار تجديد الإقامة' },
    { ...base, id: 'u-dana', name: 'دانة المزيني', nameEn: 'Dana Al-Muzaini', email: 'dana@rawaq.example', phone: '+965 9900 1010', avatarColor: '#7b7476', roleId: 'viewer', status: 'active', department: 'المشتريات', jobTitle: 'منسقة مشتريات', lastLoginAt: iso(5, 10, 45), createdAt: day(120) },
    { ...base, id: 'u-turki', name: 'تركي البلوشي', nameEn: 'Turki Al-Balushi', email: 'turki@rawaq.example', phone: '+965 9900 1011', avatarColor: '#3e7eb6', roleId: 'sales', status: 'locked', department: 'المبيعات', jobTitle: 'مندوب مبيعات', lastLoginAt: iso(9, 11, 0), createdAt: day(90), failedLogins: 5 },
    { ...base, id: 'u-lulwa', name: 'لؤلؤة الفضلي', nameEn: 'Lulwa Al-Fadhli', email: 'lulwa@rawaq.example', phone: '+965 9900 1012', avatarColor: '#7a5ea8', roleId: 'accountant', status: 'invited', department: 'المالية', jobTitle: 'محاسبة', createdAt: day(2), mustChangePassword: true },
  ];
};

export const seedSessions = (): Session[] => [
  { id: 's1', userId: 'u-owner', device: 'Windows 11', browser: 'Chrome 138', ip: '86.96.12.40', location: 'الكويت', startedAt: iso(0, 8, 15), lastSeenAt: iso(0, 10, 2) },
  { id: 's2', userId: 'u-owner', device: 'iPhone 16', browser: 'Safari 19', ip: '86.96.14.7', location: 'حولي', startedAt: iso(1, 21, 0), lastSeenAt: iso(1, 22, 10) },
  { id: 's3', userId: 'u-fahad', device: 'macOS 15', browser: 'Chrome 138', ip: '212.72.4.19', location: 'الكويت', startedAt: iso(0, 7, 40), lastSeenAt: iso(0, 9, 55) },
  { id: 's4', userId: 'u-noura', device: 'Windows 11', browser: 'Edge 138', ip: '86.96.30.2', location: 'السالمية', startedAt: iso(1, 16, 5), lastSeenAt: iso(1, 17, 40) },
  { id: 's5', userId: 'u-mariam', device: 'Windows 10', browser: 'Chrome 137', ip: '86.96.12.88', location: 'الكويت', startedAt: iso(0, 9, 2), lastSeenAt: iso(0, 9, 58) },
  { id: 's6', userId: 'u-khaled', device: 'Android 15', browser: 'Chrome 138', ip: '37.34.201.5', location: 'الشويخ', startedAt: iso(1, 6, 50), lastSeenAt: iso(1, 14, 15) },
  { id: 's7', userId: 'u-bader', device: 'Android 14', browser: 'Chrome 138', ip: '37.34.150.61', location: 'الجهراء', startedAt: iso(1, 18, 30), lastSeenAt: iso(1, 19, 20) },
];

export const seedAudit = (): AuditEntry[] => {
  const e: [number, number, string, string, string, string][] = [
    [0, 8, 'u-owner', 'login', 'عبدالله المطيري', 'تسجيل دخول ناجح'],
    [0, 7, 'u-fahad', 'login', 'فهد العجمي', 'تسجيل دخول ناجح'],
    [0, 9, 'u-mariam', 'login', 'مريم الصباح', 'تسجيل دخول ناجح'],
    [1, 22, 'u-owner', 'role.update', 'مدير', 'تحديث صلاحيات الدور: إضافة approve لوحدة المشتريات'],
    [1, 16, 'u-noura', 'login', 'نورة الرشيد', 'تسجيل دخول ناجح'],
    [1, 18, 'u-bader', 'login', 'بدر الشمري', 'تسجيل دخول ناجح'],
    [1, 6, 'u-khaled', 'login', 'خالد الهاجري', 'تسجيل دخول ناجح'],
    [2, 13, 'u-yousef', 'login', 'يوسف الكندري', 'تسجيل دخول ناجح'],
    [2, 11, 'u-owner', 'user.create', 'لؤلؤة الفضلي', 'دعوة مستخدم جديد بدور محاسب'],
    [2, 11, 'u-owner', 'user.invite', 'lulwa@rawaq.example', 'إرسال رابط الدعوة'],
    [3, 10, 'u-fahad', 'user.update', 'سالم العنزي', 'تعديل صلاحية فردية: stock.delete = منع'],
    [3, 7, 'u-salem', 'login', 'سالم العنزي', 'تسجيل دخول ناجح'],
    [5, 10, 'u-dana', 'login', 'دانة المزيني', 'تسجيل دخول ناجح'],
    [6, 15, 'u-owner', 'mfa.enable', 'فهد العجمي', 'تفعيل التحقق بخطوتين'],
    [7, 9, 'u-owner', 'user.update', 'يوسف الكندري', 'تعديل صلاحية فردية: orders.delete = سماح'],
    [8, 12, 'u-turki', 'login.failed', 'تركي البلوشي', 'محاولة دخول فاشلة (4/5)'],
    [8, 12, 'u-turki', 'login.failed', 'تركي البلوشي', 'محاولة دخول فاشلة (5/5) - تم قفل الحساب'],
    [9, 11, 'u-turki', 'login', 'تركي البلوشي', 'تسجيل دخول ناجح'],
    [10, 14, 'u-owner', 'role.create', 'مشاهد', 'إنشاء دور جديد'],
    [12, 9, 'u-fahad', 'password.reset', 'دانة المزيني', 'إعادة تعيين كلمة المرور'],
    [14, 13, 'u-owner', 'user.suspend', 'حمد الدوسري', 'إيقاف المستخدم مؤقتًا'],
    [15, 10, 'u-mariam', 'login', 'مريم الصباح', 'تسجيل دخول ناجح'],
    [16, 8, 'u-owner', 'login', 'عبدالله المطيري', 'تسجيل دخول ناجح'],
    [18, 9, 'u-owner', 'mfa.enable', 'مريم الصباح', 'تفعيل التحقق بخطوتين'],
    [20, 17, 'u-fahad', 'login.failed', 'فهد العجمي', 'محاولة دخول فاشلة (1/5)'],
    [20, 17, 'u-fahad', 'login', 'فهد العجمي', 'تسجيل دخول ناجح'],
    [22, 12, 'u-owner', 'role.update', 'مبيعات', 'تحديث صلاحيات الدور'],
    [25, 9, 'u-owner', 'user.create', 'دانة المزيني', 'إنشاء مستخدم'],
    [28, 10, 'u-khaled', 'login', 'خالد الهاجري', 'تسجيل دخول ناجح'],
    [30, 11, 'u-noura', 'login', 'نورة الرشيد', 'تسجيل دخول ناجح'],
    [33, 8, 'u-owner', 'session.revoke', 'يوسف الكندري', 'إنهاء جلسة نشطة'],
    [35, 15, 'u-fahad', 'user.update', 'بدر الشمري', 'تعديل بيانات الملف الشخصي'],
    [38, 9, 'u-mariam', 'login', 'مريم الصباح', 'تسجيل دخول ناجح'],
    [40, 12, 'u-hamad', 'login', 'حمد الدوسري', 'تسجيل دخول ناجح'],
    [44, 10, 'u-owner', 'user.unlock', 'نورة الرشيد', 'فك قفل الحساب'],
    [50, 9, 'u-owner', 'role.create', 'فني تركيب', 'إنشاء دور جديد'],
    [55, 14, 'u-owner', 'user.create', 'بدر الشمري', 'إنشاء مستخدم'],
    [60, 9, 'u-owner', 'user.create', 'خالد الهاجري', 'إنشاء مستخدم'],
    [75, 9, 'u-owner', 'user.create', 'مريم الصباح', 'إنشاء مستخدم'],
    [90, 9, 'u-owner', 'user.create', 'نورة الرشيد', 'إنشاء مستخدم'],
  ];
  return e.map(([d, h, actorId, action, target, details], i) => ({ id: 'a' + (i + 1), at: iso(d, h, (i * 7) % 60), actorId, action, target, details }));
};
