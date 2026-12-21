import type { EmailDesign } from "../src/types/design";
import { addLanguage, setTranslation, textOnly, translatableFields } from '../src/api/translations';
/** The demo's German, Arabic and Hebrew versions, keyed by the English text (merge tags stay as written). */
export const VERSIONS: Record<string, { name: string; text: Record<string, string> }> = {
  de: {
    name: 'Deutsch',
    text: {
      'Your quote is ready': 'Ihr Angebot ist fertig',
      'Your quote for {{item.name}} is ready': 'Ihr Angebot für {{item.name}} ist fertig',
      'Your quote for {{item.name}}': 'Ihr Angebot für {{item.name}}',
      'Hi there, here is the quote for {{item.name}}. It was prepared by {{item.person}} and is valid until {{item.close_date}}.':
        '<p>Hallo, hier ist das Angebot für <strong>{{item.name}}</strong>. Erstellt von {{item.person}}, gültig bis {{item.close_date}}.</p>',
      'This offer has ended.': 'Dieses Angebot ist abgelaufen.',
      Stage: 'Phase',
      'Project window': 'Projektzeitraum',
      'Quote value': 'Angebotswert',
      Progress: 'Fortschritt',
      'Line items': 'Positionen',
      'Each item in detail': 'Jede Position im Detail',
      Quantity: 'Menge',
      'Unit price': 'Stückpreis',
      Due: 'Fällig',
      Status: 'Status',
      Total: 'Summe',
      'Your contacts': 'Ihre Ansprechpartner',
      'Review and sign': 'Prüfen und unterschreiben',
      'Nothing to show.': 'Nichts anzuzeigen.',
      'Item|Qty|Unit price|Total|Status': 'Position|Menge|Stückpreis|Summe|Status',
      Name: 'Name',
    },
  },
  ar: {
    name: 'العربية',
    text: {
      'Your quote is ready': 'عرض السعر جاهز',
      'Your quote for {{item.name}} is ready': 'عرض السعر لـ {{item.name}} جاهز',
      'Your quote for {{item.name}}': 'عرض السعر لـ {{item.name}}',
      'Hi there, here is the quote for {{item.name}}. It was prepared by {{item.person}} and is valid until {{item.close_date}}.':
        '<p>مرحبًا، هذا عرض السعر لـ <strong>{{item.name}}</strong>. أعدّه {{item.person}} وهو صالح حتى {{item.close_date}}.</p>',
      'This offer has ended.': 'انتهى هذا العرض.',
      Stage: 'المرحلة',
      'Project window': 'مدة المشروع',
      'Quote value': 'قيمة العرض',
      Progress: 'التقدم',
      'Line items': 'البنود',
      'Each item in detail': 'تفاصيل كل بند',
      Quantity: 'الكمية',
      'Unit price': 'سعر الوحدة',
      Due: 'الاستحقاق',
      Status: 'الحالة',
      Total: 'الإجمالي',
      'Your contacts': 'جهات الاتصال',
      'Review and sign': 'راجِع ووقّع',
      'Nothing to show.': 'لا يوجد ما يُعرض.',
      'Item|Qty|Unit price|Total|Status': 'البند|الكمية|سعر الوحدة|الإجمالي|الحالة',
      Name: 'الاسم',
    },
  },
  he: {
    name: 'עברית',
    text: {
      'Your quote is ready': 'הצעת המחיר שלכם מוכנה',
      'Your quote for {{item.name}} is ready': 'הצעת המחיר עבור {{item.name}} מוכנה',
      'Your quote for {{item.name}}': 'הצעת המחיר עבור {{item.name}}',
      'Hi there, here is the quote for {{item.name}}. It was prepared by {{item.person}} and is valid until {{item.close_date}}.':
        '<p>שלום, הנה הצעת המחיר עבור <strong>{{item.name}}</strong>. היא הוכנה על ידי {{item.person}} ותקפה עד {{item.close_date}}.</p>',
      'This offer has ended.': 'ההצעה הזו הסתיימה.',
      Stage: 'שלב',
      'Project window': 'תקופת הפרויקט',
      'Quote value': 'סכום ההצעה',
      Progress: 'התקדמות',
      'Line items': 'פריטים',
      'Each item in detail': 'כל פריט בפירוט',
      Quantity: 'כמות',
      'Unit price': 'מחיר ליחידה',
      Due: 'תאריך יעד',
      Status: 'סטטוס',
      Total: 'סה״כ',
      'Your contacts': 'אנשי הקשר שלכם',
      'Review and sign': 'לעיון ולחתימה',
      'Nothing to show.': 'אין מה להציג.',
      'Item|Qty|Unit price|Total|Status': 'פריט|כמות|מחיר ליחידה|סה״כ|סטטוס',
      Name: 'שם',
    },
  },
};
/** Adds the German, Arabic and Hebrew versions to the demo. */
export function withVersions(d: EmailDesign): EmailDesign {
  let out = d;
  for (const [code, v] of Object.entries(VERSIONS)) {
    if (out.translations?.[code]) continue;
    out = addLanguage(out, { language: code, name: v.name }).design;
    const content: Record<string, unknown> = {};
    for (const f of translatableFields(out)) {
      if (Array.isArray(f.value) && f.value.every((x) => typeof x === 'string')) {
        const t = v.text[(f.value as string[]).join('|')];
        if (t) content[f.key] = t.split('|');
        continue;
      }
      const text = typeof f.value === 'string' ? textOnly(f.value) : '';
      const t = v.text[text];
      if (!t) continue;
      content[f.key] = t.startsWith('<p>') || typeof f.value !== 'string' || !f.value.startsWith('<p>') ? t : `<p>${t}</p>`;
    }
    out = setTranslation(out, { language: code, content }).design;
  }
  return out;
}
