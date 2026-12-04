import { inject } from '@angular/core';
import { I18n, Messages } from '../../../core/i18n/i18n.service';

export const DOOR3D_MESSAGES: Messages = {
  ar: {
    'door3d.title': 'عرض الباب ثلاثي الأبعاد', 'door3d.btn': '3D', 'door3d.view': 'عرض الباب بالأبعاد الثلاثية', 'door3d.viewShort': 'عرض 3D',
    'door3d.previewInstall': 'معاينة التركيب', 'door3d.install': 'محاكاة التركيب', 'door3d.exitInstall': 'العودة للعرض الحر',
    'door3d.size': 'المقاس', 'door3d.thickness': 'السماكة', 'door3d.family': 'الطراز', 'door3d.material': 'الخامة', 'door3d.color': 'اللون',
    'door3d.colors': 'اختر اللون', 'door3d.specs': 'مواصفات الباب', 'door3d.cm': 'سم', 'door3d.close': 'إغلاق العرض',
    'door3d.itemOf': 'الباب: {name}', 'door3d.live': 'معاينة مباشرة', 'door3d.liveHint': 'تتحدث المعاينة تلقائياً مع تغيير الطراز والمقاس واللون. المقاسات المسموحة {minW}–{maxW} × {minH}–{maxH} سم.',
    'door3d.liveClamped': 'المعاينة تعرض أقرب مقاس مدعوم ثلاثي الأبعاد.', 'door3d.noColors': 'اختر لوناً واحداً على الأقل لعرض المعاينة.',
    'door3d.next.title': 'التسليم القادم بالأبعاد الثلاثية', 'door3d.next.sub': 'أقرب طلب نشط من حيث تاريخ التسليم', 'door3d.next.empty': 'لا توجد طلبات نشطة للعرض',
    'door3d.next.emptyText': 'عند وجود طلب نشط سيظهر بابه هنا بشكل ثلاثي الأبعاد مع محاكاة التركيب.', 'door3d.next.open': 'فتح الطلب',
    'door3d.next.customer': 'العميل', 'door3d.next.site': 'الموقع', 'door3d.next.due': 'التسليم', 'door3d.next.door': 'الباب', 'door3d.next.more': '+{n} أصناف أخرى في الطلب',
    'door3d.next.overdue': 'متأخر',
  },
  en: {
    'door3d.title': '3D door view', 'door3d.btn': '3D', 'door3d.view': 'View door in 3D', 'door3d.viewShort': 'View in 3D',
    'door3d.previewInstall': 'Preview installation', 'door3d.install': 'Installation simulation', 'door3d.exitInstall': 'Back to free view',
    'door3d.size': 'Size', 'door3d.thickness': 'Thickness', 'door3d.family': 'Style', 'door3d.material': 'Material', 'door3d.color': 'Colour',
    'door3d.colors': 'Pick a colour', 'door3d.specs': 'Door specifications', 'door3d.cm': 'cm', 'door3d.close': 'Close viewer',
    'door3d.itemOf': 'Door: {name}', 'door3d.live': 'Live preview', 'door3d.liveHint': 'The preview updates as you change style, size and colour. Supported sizes {minW}–{maxW} × {minH}–{maxH} cm.',
    'door3d.liveClamped': 'The preview shows the nearest size supported in 3D.', 'door3d.noColors': 'Select at least one colour to see the preview.',
    'door3d.next.title': 'Next delivery in 3D', 'door3d.next.sub': 'The active order with the nearest due date', 'door3d.next.empty': 'No active orders to show',
    'door3d.next.emptyText': 'When an active order exists its door appears here in 3D with the installation simulation.', 'door3d.next.open': 'Open order',
    'door3d.next.customer': 'Customer', 'door3d.next.site': 'Site', 'door3d.next.due': 'Due', 'door3d.next.door': 'Door', 'door3d.next.more': '+{n} more items in this order',
    'door3d.next.overdue': 'Overdue',
  },
};

/** call from a constructor (injection context) of any screen that shows 3D buttons before the modal exists */
export const registerDoor3dI18n = (): void => inject(I18n).add(DOOR3D_MESSAGES);
