import { POSE } from './config.js';

/**
 * アドバイスの判定(DOM・センサ・骨格検出に依存しない純粋なロジック)。
 *
 * ルールは優先度の高い順に並べる。各ルールは ctx を見て、
 * 指示が必要なら { id, axis, text }、不要なら null を返す。
 * 新しい判定は、ctx に結果を足して RULES に関数を1つ加えれば拡張できる。
 *
 * ctx = {
 *   mode: MODES の1要素, modeKey: 'fullBody'|'bustUp',
 *   roll, pitch, rollValid,
 *   hasPerson: 骨格検出で人物が見つかったか(推論未実施なら null),
 *   topMargin, bottomMargin: 画面端からの余白(0〜1、検出不可は null),
 *   heightRatio: 被写体の高さの占有率(0〜1、検出不可は null),
 *   shoulderTilt: 左肩y - 右肩y(0に近いほど水平、検出不可は null),
 *   chinUp: 顎が上がっているとみなせるか(検出不可は null),
 * }
 */

/** 骨格検出がまだ(hasPersonがnull)なら、判定せず後続ルールに任せる */
function personRule({ hasPerson }) {
  if (hasPerson !== false) return null;
  return { id: 'person-missing', axis: null, text: '被写体（人物）を画面に入れてください' };
}

function rollRule({ mode, roll, rollValid }) {
  if (!rollValid) return null;
  // + は右下がりなので、左へ戻してもらう
  if (roll > mode.roll.max) {
    return { id: 'roll-left', axis: 'roll', text: 'スマホを左に少し傾けて水平にしてください' };
  }
  if (roll < mode.roll.min) {
    return { id: 'roll-right', axis: 'roll', text: 'スマホを右に少し傾けて水平にしてください' };
  }
  return null;
}

/** 人物が見えている場合だけ、モードごとの構図(距離・余白)を判定する */
function distanceMarginRule({ mode, hasPerson, topMargin, bottomMargin, heightRatio }) {
  if (!hasPerson) return null;
  const c = mode.composition;
  if (!c) return null;

  if ('topMarginMin' in c) {
    if (topMargin === null || topMargin < c.topMarginMin) {
      return { id: 'dist-back-head', axis: 'distance', text: 'もう少し下がって頭上に余白を作ってください' };
    }
    if (heightRatio !== null && heightRatio < c.heightRatioMin) {
      return { id: 'dist-closer-bust', axis: 'distance', text: 'もう少し近づくか、ズームしてください' };
    }
    return null;
  }

  // 全身モード
  if (bottomMargin === null || bottomMargin < c.bottomMarginMin || (heightRatio !== null && heightRatio > c.heightRatioMax)) {
    return { id: 'dist-back-feet', axis: 'distance', text: 'もう少し下がって全身を入れてください' };
  }
  if (heightRatio !== null && heightRatio < c.heightRatioMin) {
    return { id: 'dist-closer', axis: 'distance', text: 'もう少し近づいてください' };
  }
  if (bottomMargin !== null && bottomMargin > c.bottomMarginMax) {
    return {
      id: 'dist-lower-frame',
      axis: 'distance',
      text: '足元を画面の下ギリギリにすると脚が長く見えます（少しカメラを下に向けて調整）',
    };
  }
  return null;
}

/** mode.pitchHint があれば、案内文に短い補足として添える */
function withPitchHint(text, mode) {
  return mode.pitchHint ? `${text}（${mode.pitchHint}）` : text;
}

function pitchRule({ mode, pitch }) {
  if (pitch < mode.pitch.min) {
    return { id: 'pitch-up', axis: 'pitch', text: withPitchHint('カメラを少し上に向けてください', mode) };
  }
  if (pitch > mode.pitch.max) {
    return { id: 'pitch-down', axis: 'pitch', text: withPitchHint('カメラを少し下に向けてください', mode) };
  }
  return null;
}

/** 傾き・距離がOKになった後、さらに良くできる点があれば1行だけ添える(任意・優先度は最下位) */
function poseRule({ mode, hasPerson, shoulderTilt, chinUp }) {
  if (!hasPerson) return null;
  if (!mode.composition) return null;

  if ('bottomMarginMin' in mode.composition) {
    // 全身: 両肩がほぼ水平(=正面を向きすぎ)なら、ひねりのポーズを提案
    if (shoulderTilt !== null && Math.abs(shoulderTilt) < POSE.shoulderLevelMax) {
      return { id: 'pose-step-forward', axis: null, text: 'OK！さらに片足を少し前に出すとスタイルアップします' };
    }
    return null;
  }

  // バストアップ: 顎が上がって見えるなら引いてもらう
  if (chinUp) {
    return { id: 'pose-chin-down', axis: null, text: '少し顎を引くとスッキリ見えます' };
  }
  return null;
}

const RULES = [personRule, rollRule, distanceMarginRule, pitchRule, poseRule];
const OK = { id: 'ok', axis: null, text: 'OK！そのままシャッターを押してください' };

/** 最も優先度の高いアドバイスを1つだけ返す */
export function getAdvice(ctx, rules = RULES) {
  for (const rule of rules) {
    const advice = rule(ctx);
    if (advice) return advice;
  }
  return OK;
}

/** 表示中と異なる判定が holdMs 続いたときだけ切り替える */
export function createAdviceStabilizer(holdMs) {
  let shown = null;
  let differsSince = null;
  return (next, now) => {
    if (!shown || next.id === shown.id) {
      shown = next;
      differsSince = null;
    } else {
      differsSince ??= now;
      if (now - differsSince >= holdMs) {
        shown = next;
        differsSince = null;
      }
    }
    return shown;
  };
}
