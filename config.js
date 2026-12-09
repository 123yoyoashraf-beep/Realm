// REALM Lab — إعدادات عامة (المرحلة 1)
export const VERSION = '1.0.0';
export const MP = {
  base: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14',
  model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
};
export const DEFAULTS = { res: '640x480', facing: 'user', stride: 1, delegate: 'GPU', minConf: 0.5, mirror: true, video: true, skeleton: true, auto: true };
export const PRESETS = { high: { res: '1280x720', stride: 1 }, mid: { res: '640x480', stride: 1 }, low: { res: '320x240', stride: 2 } };
// حدود الحركة بوحدة "عرض الكف في الثانية" (مستقلة عن بعد اليد). ستُضبط في المرحلة 2 من تسجيلاتك.
export const MOTION = { staticMax: 1.0, fastMin: 4.0, window: 0.9, lostMs: 400 };
export const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
