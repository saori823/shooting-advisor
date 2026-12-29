/**
 * 骨格ランドマーク(MediaPipe Pose Landmarker, 33点・画像全体基準の正規化座標)から、
 * 構図判定に使う指標を計算する(DOM・モデルに依存しない純粋関数)。
 *
 * ランドマークは動画フレーム全体(videoW x videoH)が基準になっているため、
 * object-fit: cover で実際に画面に見えている範囲(rect, camera.js の visibleRect と同じもの)
 * に座標を変換してから指標を出す。見えていない部分の人物を「余白」として誤判定しないため。
 */
import { POSE } from './config.js';

const LM = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
};

function isVisible(lm) {
  return !!lm && (lm.visibility ?? 1) >= POSE.visibilityThreshold;
}

/** 動画全体基準の正規化座標 → 画面に実際に見えているプレビュー範囲基準(0〜1)に変換 */
function toPreviewSpace(lm, videoW, videoH, rect) {
  return { x: (lm.x * videoW - rect.x) / rect.w, y: (lm.y * videoH - rect.y) / rect.h };
}

function pick(landmarks, index, videoW, videoH, rect) {
  const lm = landmarks[index];
  return isVisible(lm) ? toPreviewSpace(lm, videoW, videoH, rect) : null;
}

const EMPTY = {
  hasPerson: false,
  topMargin: null,
  bottomMargin: null,
  heightRatio: null,
  shoulderTilt: null,
  chinUp: null,
};

/**
 * @param {Array|null} landmarks 33点の正規化ランドマーク(未検出なら null)
 * @param {number} videoW 元動画フレームの幅
 * @param {number} videoH 元動画フレームの高さ
 * @param {{x:number,y:number,w:number,h:number}} rect 画面に見えている範囲(元動画座標系)
 * @param {'fullBody'|'bustUp'} modeKey 現在のモード
 */
export function analyzeComposition(landmarks, videoW, videoH, rect, modeKey) {
  if (!landmarks) return EMPTY;

  const p = (i) => pick(landmarks, i, videoW, videoH, rect);
  const nose = p(LM.nose);
  const leftEye = p(LM.leftEye);
  const rightEye = p(LM.rightEye);
  const leftEar = p(LM.leftEar);
  const rightEar = p(LM.rightEar);
  const leftShoulder = p(LM.leftShoulder);
  const rightShoulder = p(LM.rightShoulder);
  const leftAnkle = p(LM.leftAnkle);
  const rightAnkle = p(LM.rightAnkle);
  const leftHeel = p(LM.leftHeel);
  const rightHeel = p(LM.rightHeel);

  const headPoints = [nose, leftEye, rightEye, leftEar, rightEar].filter(Boolean);
  const shoulders = [leftShoulder, rightShoulder].filter(Boolean);
  if (!headPoints.length && !shoulders.length) return EMPTY;

  const topY = headPoints.length ? Math.min(...headPoints.map((pt) => pt.y)) : Math.min(...shoulders.map((pt) => pt.y));

  let bottomY = null;
  if (modeKey === 'fullBody') {
    const feet = [leftAnkle, rightAnkle, leftHeel, rightHeel].filter(Boolean);
    bottomY = feet.length ? Math.max(...feet.map((pt) => pt.y)) : null;
  } else if (modeKey === 'bustUp') {
    bottomY = shoulders.length ? Math.max(...shoulders.map((pt) => pt.y)) : null;
  }

  const topMargin = topY;
  const bottomMargin = modeKey === 'fullBody' && bottomY !== null ? 1 - bottomY : null;
  const heightRatio = bottomY !== null ? bottomY - topY : null;

  const shoulderTilt = leftShoulder && rightShoulder ? leftShoulder.y - rightShoulder.y : null;

  let chinUp = null;
  if (nose && leftEar && rightEar) {
    chinUp = (leftEar.y + rightEar.y) / 2 - nose.y > POSE.chinUpThreshold;
  }

  return { hasPerson: true, topMargin, bottomMargin, heightRatio, shoulderTilt, chinUp };
}
