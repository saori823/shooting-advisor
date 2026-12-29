/** DeviceOrientationEvent の購読。最新の生値を保持するだけで、計算はしない */
let latest = null;

function onOrientation(e) {
  // センサ非搭載の PC では null のイベントが1度だけ届く
  if (e.beta === null || e.gamma === null) return;
  latest = { beta: e.beta, gamma: e.gamma };
}

/** ユーザー操作の中から呼ぶこと(許可ダイアログを要求するブラウザがあるため) */
export async function startSensor() {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    // 拒否されてもカメラは使えるので、ここでは止めない(値が来なければ画面で知らせる)
    await DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  window.addEventListener('deviceorientation', onOrientation);
}

/** @returns {{beta:number, gamma:number}|null} */
export const getLatestOrientation = () => latest;
