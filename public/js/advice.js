/**
 * アドバイスの判定(DOM・センサに依存しない純粋なロジック)。
 *
 * ルールは優先度の高い順に並べる。各ルールは ctx を見て、
 * 指示が必要なら { id, axis, text }、不要なら null を返す。
 * 骨格・余白判定などは、ctx に結果を足して RULES に関数を1つ加えれば拡張できる。
 *
 * ctx = { mode: MODES の1要素, roll, pitch, rollValid }
 */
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

const RULES = [rollRule, pitchRule];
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
