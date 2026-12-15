// REALM Lab — إعدادات عامة (الإصدار 1.1: الأدوات والقياس)
export const VERSION = '1.2.0';
export const MP = {
  base: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14',
  model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
};
export const RES_OK = ['1280x720', '960x540', '640x480', '480x360', '320x240'];
export const LADDER = ['1280x720', '960x540', '640x480', '480x360'];   // سلّم خفض الدقة التلقائي (قبل رفع stride)
export const DEFAULTS = { res: '640x480', facing: 'user', stride: 1, delegate: 'GPU', minConf: 0.4, mirror: true, video: true, skeleton: true, safe: true, auto: true, gfx: 'auto' };
export const PRESETS = { high: { res: '960x540', stride: 1 }, mid: { res: '640x480', stride: 1 }, low: { res: '480x360', stride: 2 } };
// الحركة بوحدة "عرض الكف في الثانية" (مستقلة عن بعد اليد). الأزمنة بالثواني.
export const MOTION = { staticMax: 1.0, fastMin: 4.0, window: 1.0, speedWin: 0.15, peakWin: 0.25, lostMs: 600, ghostMs: 350 };
// اختبار المقارنة: كل مرحلة = [الدقة, stride]
export const BENCH = { trials: [['640x480', 1], ['640x480', 2], ['960x540', 1], ['960x540', 2], ['480x360', 1]], settle: 1500, measure: 8000 };
export const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
