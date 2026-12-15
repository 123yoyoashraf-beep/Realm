// تعريفات إيماءات REALM (بيانات فقط). المحرك لا يتغير عند إضافة إيماءة.
// مثال قادم (المسدس): { name:'gun', kind:'seq', hold:{cond:s=>s.raw==='gun', minMs:250, ...}, then:{cond:ارتداد سريع, windowMs:300} }
// الأزمنة بالميلي ثانية. mo.peak = ذروة السرعة خلال آخر 250ms بوحدة "عرض الكف في الثانية".
export const GESTURES = [
  // تجميع الطاقة: قبضتان معاً (ثنائية اليد، تتقدم على إيماءات اليد الواحدة)
  { name: 'gather', scope: 'both', kind: 'hold', priority: 10, enterMs: 500, exitMs: 250, cond: (a, b) => a.raw === 'fist' && b.raw === 'fist' },
  // كرة النار: قبضة (شحن) ثم فتح اليد بحركة سريعة (رمي). فتح اليد ببطء = إلغاء (سبب: throw-too-slow)
  { name: 'fireball', scope: 'hand', kind: 'seq', priority: 5, cooldownMs: 350,
    hold: { cond: s => s.raw === 'fist', enterMs: 90, minMs: 320, exitMs: 110, fullMs: 1100 },
    then: { cond: s => s.raw !== 'fist' && s.mo.peak >= 2.2, windowMs: 450 } },
  // الدرع: كف مفتوحة ثابتة (ليست حركة سريعة)
  { name: 'shield', scope: 'hand', kind: 'hold', priority: 1, enterMs: 260, exitMs: 160, cond: s => s.raw === 'open' && s.mo.cls !== 'fast' }
];
