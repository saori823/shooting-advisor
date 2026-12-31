/** 各モジュールをつなぐ: センサ → 平滑化 → 角度 → 判定 → 表示 (+骨格検出 → 構図 / ピンチ → ズーム) */
import { ADVICE, DEFAULT_MODE, MODES, SENSOR, ZOOM } from './config.js';
import { createAdviceStabilizer, getAdvice } from './advice.js';
import {
  cameraErrorMessage, capturePhoto, currentDeviceId, downloadPhoto, listRearCameras,
  resumeCamera, startCamera, switchCamera, visibleRect, zoomRect,
} from './camera.js';
import { analyzeComposition } from './composition.js';
import {
  applyOrder, buildLensView, clearSettings, loadSettings, materializeDefaults, moveInOrder, saveSettings,
  updateDeviceSetting,
} from './lensSettings.js';
import { anglesFromUp, createVectorSmoother, upVector } from './orientation.js';
import { getLatestLandmarks, isPoseAvailable, loadPoseLandmarker, pollPose } from './pose.js';
import { getLatestOrientation, startSensor } from './sensor.js';
import * as ui from './ui.js';
import { enablePinchZoom } from './zoom.js';

let modeKey = DEFAULT_MODE;
let mode = MODES[modeKey];
const smooth = createVectorSmoother(SENSOR.smoothingMs);
let stabilize = createAdviceStabilizer(ADVICE.holdMs);
let startedAt = 0;
let zoom = ZOOM.min;
let rearCameras = [];
let lensSettings = loadSettings();
let lensView = [];

ui.setActiveMode(modeKey);
ui.setActiveZoom(zoom);

/** ズームはvideo要素自体を中央基準で拡大するだけ(パンなし)。オーバーレイはvideoの兄弟要素なので動かない */
function applyZoom(z) {
  zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, z));
  ui.el.video.style.transform = zoom > 1 ? `scale(${zoom})` : '';
  ui.setActiveZoom(zoom);
}

ui.el.zoomButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyZoom(Number(btn.dataset.zoom)));
});
enablePinchZoom(ui.el.video, ZOOM, () => zoom, applyZoom);

/** カメラ一覧・設定から表示用の配列を作り直し、撮影画面のボタンと設定パネルの両方を再描画する */
function rebuildLensView() {
  lensView = buildLensView(rearCameras, lensSettings);
  const active = currentDeviceId(ui.el.video);
  // 背面カメラが1台だけなら切替自体が意味を持たないので、ボタンは出さない
  ui.renderLensSwitch(rearCameras.length >= 2 ? lensView : [], active);
  ui.renderLensPanel(lensView, active);
}

/** 設定の変更を即座に保存し、表示に反映する */
function persistLensSettings() {
  saveSettings(lensSettings);
  rebuildLensView();
}

/** 初回のgetUserMedia許可後に呼ぶ。背面カメラが2台以上あるときだけ切替UIを出す */
async function refreshLensOptions() {
  rearCameras = await listRearCameras();
  ui.setLensSettingsAvailable(rearCameras.length >= 2);
  if (Object.keys(lensSettings).length === 0 && rearCameras.length > 0) {
    // 初回起動: その場で計算されただけの「お気に入り」を、後から1台だけ変更しても巻き添えが
    // 起きないよう確定保存する(labelやorderは引き続き動的に計算されるフォールバックのままでよい)
    lensSettings = materializeDefaults(buildLensView(rearCameras, lensSettings));
    saveSettings(lensSettings);
  }
  rebuildLensView();
}

/** お気に入りボタン・設定パネルの「試す」どちらからも使う、実際のレンズ切り替え */
async function selectLens(deviceId) {
  if (deviceId === currentDeviceId(ui.el.video)) return;
  try {
    await switchCamera(ui.el.video, deviceId);
    applyZoom(ZOOM.min); // レンズ切替時はデジタルズームを1.0xにリセットする
    const active = currentDeviceId(ui.el.video);
    ui.setActiveLensSwitch(active);
    ui.renderLensPanel(lensView, active);
  } catch (err) {
    console.error(err);
    ui.showToast('レンズを切り替えられませんでした');
  }
}

ui.el.lensSwitch.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-device-id]');
  if (btn) selectLens(btn.dataset.deviceId);
});

ui.el.lensSettingsToggle.addEventListener('click', () => ui.openLensPanel());
ui.el.lensPanelClose.addEventListener('click', () => ui.closeLensPanel());
ui.el.lensPanelBackdrop.addEventListener('click', () => ui.closeLensPanel());

ui.el.lensPanelReset.addEventListener('click', () => {
  clearSettings();
  lensSettings = {};
  rebuildLensView();
});

ui.el.lensPanelList.addEventListener('click', (e) => {
  const row = e.target.closest('.lens-row');
  if (!row) return;
  const deviceId = row.dataset.deviceId;
  const action = e.target.dataset.action;

  if (action === 'test') {
    selectLens(deviceId);
  } else if (action === 'favorite') {
    const current = lensView.find((v) => v.deviceId === deviceId)?.favorite ?? false;
    lensSettings = updateDeviceSetting(lensSettings, deviceId, { favorite: !current });
    persistLensSettings();
  } else if (action === 'up' || action === 'down') {
    const orderedIds = lensView.map((v) => v.deviceId);
    lensSettings = applyOrder(lensSettings, moveInOrder(orderedIds, deviceId, action));
    persistLensSettings();
  }
});

// labelの保存はchangeイベント(フォーカスが外れた時)にする。inputだと毎打鍵で再描画してしまい入力中にフォーカスが切れる
ui.el.lensPanelList.addEventListener('change', (e) => {
  if (e.target.dataset.action !== 'label') return;
  const deviceId = e.target.closest('.lens-row')?.dataset.deviceId;
  if (!deviceId) return;
  const value = e.target.value.trim();
  lensSettings = updateDeviceSetting(lensSettings, deviceId, { label: value || undefined });
  persistLensSettings();
});

// 骨格検出は任意の拡張機能として扱う: 読み込みはカメラ・センサの起動を待たず裏で進め、
// 失敗したり間に合わなくても、傾きガイドだけで引き続き使えるようにする。
let poseReady = false;
loadPoseLandmarker()
  .then(() => { poseReady = true; })
  .catch((err) => console.error('骨格検出モデルの読み込みに失敗しました(傾きガイドのみで継続します)', err));

const EMPTY_COMPOSITION = {
  hasPerson: null, topMargin: null, bottomMargin: null, heightRatio: null, shoulderTilt: null, chinUp: null,
};

/** 骨格検出まわりで何が起きても(推論失敗・想定外の例外)、傾きガイドの描画は止めない */
function computeComposition(now) {
  if (!poseReady || !isPoseAvailable()) return EMPTY_COMPOSITION;
  try {
    const video = ui.el.video;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return EMPTY_COMPOSITION;

    pollPose(video, now);
    const landmarks = getLatestLandmarks();
    // 画面に実際に見えている範囲(ズーム込み)に合わせて座標を解釈する
    const rect = zoomRect(visibleRect(vw, vh, video.clientWidth, video.clientHeight), zoom);

    return analyzeComposition(landmarks, vw, vh, rect, modeKey);
  } catch (err) {
    console.error('構図解析でエラーが発生しました(傾きガイドのみで継続します)', err);
    return EMPTY_COMPOSITION;
  }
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
  ui.render({ advice, roll, pitch, rollValid, raw, mode, composition, zoom });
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
    refreshLensOptions().catch((err) => console.error('カメラ一覧の取得に失敗しました', err));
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
    const photo = capturePhoto(ui.el.video, zoom);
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
