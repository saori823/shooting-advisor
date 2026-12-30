/** 2本指ピンチによるズーム操作(パンはしない・常に中央基準)。 */

function touchDistance(a, b) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

/**
 * ピンチ開始時からの指の間隔比をもとに、新しいズーム値を計算する(DOMに依存しない純粋関数)。
 * @param {number} startZoom ピンチ開始時点のズーム値
 * @param {number} startDistance ピンチ開始時点の指の間隔
 * @param {number} currentDistance 現在の指の間隔
 * @param {{min:number, max:number}} range
 */
export function zoomFromPinch(startZoom, startDistance, currentDistance, { min, max }) {
  if (startDistance <= 0) return Math.min(max, Math.max(min, startZoom));
  const z = startZoom * (currentDistance / startDistance);
  return Math.min(max, Math.max(min, z));
}

/**
 * 要素上の2本指ピンチでズームを操作できるようにする。
 * ブラウザ標準のピンチズーム/パンは touch-action: none(CSS側) で止めてあり、
 * ここでは preventDefault で念のため二重に抑止する。
 * @param {HTMLElement} target タッチを監視する要素
 * @param {{min:number, max:number}} range
 * @param {() => number} getZoom 現在のズーム値を返す
 * @param {(zoom:number) => void} setZoom ズームを適用する
 */
export function enablePinchZoom(target, range, getZoom, setZoom) {
  let startDistance = 0;
  let startZoom = 1;

  target.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    startDistance = touchDistance(e.touches[0], e.touches[1]);
    startZoom = getZoom();
  }, { passive: true });

  target.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const current = touchDistance(e.touches[0], e.touches[1]);
    setZoom(zoomFromPinch(startZoom, startDistance, current, range));
  }, { passive: false });
}
