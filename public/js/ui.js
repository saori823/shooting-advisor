/** 画面表示だけを担当する。判定はしない */
const $ = (id) => document.getElementById(id);

export const el = {
  video: $('video'), start: $('start'), shutter: $('shutter'), debugToggle: $('debug-toggle'),
  modeButtons: Array.from(document.querySelectorAll('#mode-switch button')),
  zoomButtons: Array.from(document.querySelectorAll('#zoom-switch button')),
  lensSwitch: $('lens-switch'),
  poseCanvas: $('pose-canvas'),
};
const overlay = $('overlay');
const level = $('level');
const levelCurrent = $('level-current');
const adviceEl = $('advice');
const debug = $('debug');
const toast = $('toast');
const lensLabel = $('lens-label');

export function showCameraScreen() {
  $('start-screen').hidden = true;
  overlay.hidden = false;
}

export function showStartError(message) {
  $('start-error').textContent = message;
}

/** センサ値がまだない / 取得できないとき */
export function renderMessage(text) {
  setAdviceText(text);
  level.hidden = true;
  overlay.classList.remove('is-ok');
}

export function render({ advice, roll, pitch, rollValid, raw, mode, composition, zoom }) {
  setAdviceText(advice.text);
  overlay.classList.toggle('is-ok', advice.id === 'ok');
  level.hidden = !rollValid;
  level.classList.toggle('is-ok', advice.axis !== 'roll');
  // 端末が時計回りに roll 度回ると、画面上の本当の水平線は反時計回りに同じだけ回って見える
  levelCurrent.style.transform = `rotate(${(-roll).toFixed(2)}deg)`;

  if (!debug.hidden) {
    const f = (n) => (n === null || n === undefined ? '   ---' : n.toFixed(1).replace(/^-0\.0$/, '0.0').padStart(6));
    const pct = (n) => (n === null || n === undefined ? ' ---' : `${Math.round(n * 100)}`.padStart(4));
    const bool = (b) => (b === null || b === undefined ? '---' : b ? 'yes' : 'no');
    debug.textContent =
      `ロール ${rollValid ? f(roll) : '   ---'}° (${mode.roll.min}〜${mode.roll.max})\n` +
      `ピッチ ${f(pitch)}° (${mode.pitch.min}〜${mode.pitch.max})\n` +
      `生値 β${f(raw.beta)} γ${f(raw.gamma)}\n` +
      `人物 ${bool(composition?.hasPerson)}  上余白${pct(composition?.topMargin)}%  下余白${pct(composition?.bottomMargin)}%\n` +
      `占有率${pct(composition?.heightRatio)}%  肩傾き${f(composition && composition.shoulderTilt !== null ? composition.shoulderTilt * 100 : null)}  顎上${bool(composition?.chinUp)}\n` +
      `ズーム ${zoom.toFixed(2)}x`;
  }
}

// 毎フレーム書き換えると読み上げが繰り返されるため、変化時のみ更新する
function setAdviceText(text) {
  if (adviceEl.textContent !== text) adviceEl.textContent = text;
}

export function setActiveMode(modeKey) {
  el.modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === modeKey)));
}

/** ピンチ操作で連続的に変わるため、プリセットに近い値のときだけボタンを選択状態にする */
export function setActiveZoom(zoom) {
  el.zoomButtons.forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.zoom) - zoom) < 0.01)));
}

/** 背面カメラが2台以上あるときだけ、C0/C1/... のチップを表示する */
export function setLensOptions(cameras, activeDeviceId) {
  el.lensSwitch.innerHTML = '';
  const show = cameras.length >= 2;
  el.lensSwitch.hidden = !show;
  if (!show) {
    lensLabel.hidden = true;
    el.lensButtons = [];
    return;
  }
  el.lensButtons = cameras.map((cam, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.deviceId = cam.deviceId;
    btn.textContent = `C${i}`;
    btn.setAttribute('aria-pressed', String(cam.deviceId === activeDeviceId));
    el.lensSwitch.appendChild(btn);
    return btn;
  });
  setActiveLens(cameras, activeDeviceId);
}

/** デバッグ用に、現在選択中のレンズの生ラベルを表示する */
export function setActiveLens(cameras, activeDeviceId) {
  el.lensButtons?.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.deviceId === activeDeviceId)));
  const active = cameras.find((c) => c.deviceId === activeDeviceId);
  lensLabel.hidden = !active;
  if (active) lensLabel.textContent = active.label || '(ラベルなし)';
}

export function toggleDebug() {
  debug.hidden = !debug.hidden;
  el.poseCanvas.hidden = debug.hidden; // 骨格の描画も同じトグルで連動させる
  el.debugToggle.setAttribute('aria-pressed', String(!debug.hidden));
}

export function flash() {
  $('flash').animate([{ opacity: 0.8 }, { opacity: 0 }], 200);
}

let toastTimer;
export function showToast(text) {
  toast.textContent = text;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2000);
}
