/** 各モジュールをつなぐ: センサ → 平滑化 → 角度 → 判定 → 表示 */
import { ADVICE, DEFAULT_MODE, MODES, SENSOR } from './config.js';
import { createAdviceStabilizer, getAdvice } from './advice.js';
import { cameraErrorMessage, capturePhoto, downloadPhoto, resumeCamera, startCamera } from './camera.js';
import { anglesFromUp, createVectorSmoother, upVector } from './orientation.js';
import { getLatestOrientation, startSensor } from './sensor.js';
import * as ui from './ui.js';

let mode = MODES[DEFAULT_MODE];
const smooth = createVectorSmoother(SENSOR.smoothingMs);
let stabilize = createAdviceStabilizer(ADVICE.holdMs);
let startedAt = 0;

ui.setActiveMode(DEFAULT_MODE);

function tick(now) {
  requestAnimationFrame(tick);
  const raw = getLatestOrientation();
  if (!raw) {
    ui.renderMessage(now - startedAt < SENSOR.timeoutMs
      ? 'センサを準備しています'
      : '傾きを取得できません。Chromeのサイト設定でモーションセンサーを許可してください');
    return;
  }
  // 静止中はセンサイベントが届かないことがあるので、イベント単位ではなくフレーム単位で平滑化する
  const { roll, pitch } = anglesFromUp(smooth(upVector(raw.beta, raw.gamma), now));
  const rollValid = Math.abs(pitch) <= SENSOR.rollValidMaxPitch;
  const advice = stabilize(getAdvice({ mode, roll, pitch, rollValid }), now);
  ui.render({ advice, roll, pitch, rollValid, raw, mode });
}

/** 縦向きに固定する(固定には全画面表示が必要)。できない環境ではそのまま続ける */
async function lockPortrait() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('portrait');
  } catch { /* 非対応 */ }
}

ui.el.start.addEventListener('click', async () => {
  ui.el.start.disabled = true;
  ui.showStartError('');
  try {
    // どれもユーザー操作の直後に呼ぶ必要があるので、待たずに並行して始める
    await Promise.all([startSensor(), lockPortrait(), startCamera(ui.el.video)]);
    ui.showCameraScreen();
    startedAt = performance.now();
    requestAnimationFrame(tick);
  } catch (err) {
    console.error(err);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    ui.showStartError(cameraErrorMessage(err));
    ui.el.start.disabled = false;
  }
});

ui.el.shutter.addEventListener('click', async () => {
  ui.el.shutter.disabled = true;
  try {
    const photo = capturePhoto(ui.el.video);
    ui.flash();
    downloadPhoto(await photo);
    ui.showToast('写真を保存します');
  } catch (err) {
    console.error(err);
    ui.showToast('撮影できませんでした。もう一度押してください');
  } finally {
    ui.el.shutter.disabled = false;
  }
});

ui.el.debugToggle.addEventListener('click', ui.toggleDebug);

ui.el.modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = MODES[btn.dataset.mode];
    if (!next || next === mode) return;
    mode = next;
    stabilize = createAdviceStabilizer(ADVICE.holdMs); // モード切替は即座に反映する(チラつき防止のホールドは適用しない)
    ui.setActiveMode(btn.dataset.mode);
  });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  resumeCamera(ui.el.video).catch((err) => {
    console.error(err);
    ui.showToast('カメラを再開できません。再読み込みしてください');
  });
});
