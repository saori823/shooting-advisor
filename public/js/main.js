/** 各モジュールをつなぐ: センサ → 平滑化 → 角度 → 判定 → 表示 (+骨格検出 → 構図) */
import { ADVICE, DEFAULT_MODE, MODES, SENSOR } from './config.js';
import { createAdviceStabilizer, getAdvice } from './advice.js';
import { cameraErrorMessage, capturePhoto, downloadPhoto, resumeCamera, startCamera, visibleRect } from './camera.js';
import { analyzeComposition } from './composition.js';
import { anglesFromUp, createVectorSmoother, upVector } from './orientation.js';
import { drawDebugOverlay, getLatestLandmarks, loadPoseLandmarker, pollPose } from './pose.js';
import { getLatestOrientation, startSensor } from './sensor.js';
import * as ui from './ui.js';

let modeKey = DEFAULT_MODE;
let mode = MODES[modeKey];
const smooth = createVectorSmoother(SENSOR.smoothingMs);
let stabilize = createAdviceStabilizer(ADVICE.holdMs);
let startedAt = 0;

ui.setActiveMode(modeKey);

// 骨格検出は任意の拡張機能として扱う: 読み込みはカメラ・センサの起動を待たず裏で進め、
// 失敗したり間に合わなくても、傾きガイドだけで引き続き使えるようにする。
let poseReady = false;
loadPoseLandmarker()
  .then(() => { poseReady = true; })
  .catch((err) => console.error('骨格検出モデルの読み込みに失敗しました(傾きガイドのみで継続します)', err));

const EMPTY_COMPOSITION = {
  hasPerson: null, topMargin: null, bottomMargin: null, heightRatio: null, shoulderTilt: null, chinUp: null,
};

function computeComposition(now) {
  if (!poseReady) return EMPTY_COMPOSITION;
  const video = ui.el.video;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return EMPTY_COMPOSITION;

  pollPose(video, now);
  const landmarks = getLatestLandmarks();
  const rect = visibleRect(vw, vh, video.clientWidth, video.clientHeight);

  if (!ui.el.poseCanvas.hidden) drawDebugOverlay(ui.el.poseCanvas, landmarks, vw, vh, rect);

  return analyzeComposition(landmarks, vw, vh, rect, modeKey);
}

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
  const composition = computeComposition(now);
  const advice = stabilize(getAdvice({ mode, modeKey, roll, pitch, rollValid, ...composition }), now);
  ui.render({ advice, roll, pitch, rollValid, raw, mode, composition });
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
    modeKey = btn.dataset.mode;
    stabilize = createAdviceStabilizer(ADVICE.holdMs); // モード切替は即座に反映する(チラつき防止のホールドは適用しない)
    ui.setActiveMode(modeKey);
  });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  resumeCamera(ui.el.video).catch((err) => {
    console.error(err);
    ui.showToast('カメラを再開できません。再読み込みしてください');
  });
});
