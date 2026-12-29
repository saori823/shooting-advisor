/**
 * 端末姿勢の計算(DOM に依存しない純粋関数)。
 *
 * 端末座標系: x=画面右, y=画面上, z=画面手前。背面カメラは -z を向く。
 *
 * gamma をそのままロール角に使ってはいけない: beta=90°(垂直に立てた状態)は
 * オイラー角の特異点(ジンバルロック)で、gamma が大きく暴れる。
 * 例) 垂直のまま 10° 回転させると beta=80°, gamma=90° になる。
 * そこで「重力の逆向き(鉛直上向き)が端末座標でどちらか」を求め、そこから角度を出す。
 */
const RAD = Math.PI / 180;

/**
 * beta/gamma[度] → 端末座標での鉛直上向き単位ベクトル。
 * W3C 仕様の回転行列 R = Rz(alpha)Rx(beta)Ry(gamma) の第3行にあたり、alpha には依存しない。
 */
export function upVector(beta, gamma) {
  const b = beta * RAD;
  const g = gamma * RAD;
  return {
    x: -Math.cos(b) * Math.sin(g),
    y: Math.sin(b),
    z: Math.cos(b) * Math.cos(g),
  };
}

/** 上向きベクトル → { roll, pitch }[度]。gamma=0 のとき pitch = beta - 90 */
export function anglesFromUp({ x, y, z }) {
  return {
    roll: Math.atan2(-x, y) / RAD,
    pitch: Math.atan2(-z, Math.hypot(x, y)) / RAD,
  };
}

/**
 * ベクトルの指数移動平均。角度ではなくベクトルを平滑化するので
 * ±180° の折り返しや特異点の影響を受けない。係数は経過時間から決め、
 * 端末ごとのフレームレートの差で効き方が変わらないようにする。
 */
export function createVectorSmoother(timeConstantMs) {
  let state = null;
  let last = 0;
  return (v, now) => {
    if (!state) {
      state = { ...v };
    } else {
      const a = 1 - Math.exp(-Math.max(0, now - last) / timeConstantMs);
      for (const k of ['x', 'y', 'z']) state[k] += a * (v[k] - state[k]);
    }
    last = now;
    return { ...state };
  };
}
