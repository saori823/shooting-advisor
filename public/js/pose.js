/**
 * MediaPipe Pose Landmarker (lite モデル) の読み込みと推論。
 * ビルド工程なしで使うため、CDN から ES Modules として直接読み込む。
 */
import { DrawingUtils, FilesetResolver, PoseLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
import { POSE } from './config.js';

let landmarker = null;
let loadingPromise = null;
let latest = null;
let lastRunAt = -Infinity;
let busy = false;

/** モデルの読み込み(初回のみ時間がかかる)。カメラ・センサの起動は待たせない */
export function loadPoseLandmarker() {
  if (landmarker) return Promise.resolve(landmarker);
  loadingPromise ??= (async () => {
    const vision = await FilesetResolver.forVisionTasks(POSE.wasmUrl);
    landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE.modelUrl, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    return landmarker;
  })();
  return loadingPromise;
}

/**
 * 間引きながら、準備ができていれば1フレーム分だけ推論する(結果は getLatestLandmarks で読む)。
 * 前回の推論間隔が短すぎる、モデル未読込、動画がまだ準備できていない場合は何もしない。
 */
export function pollPose(video, now) {
  if (!landmarker || busy) return;
  if (now - lastRunAt < POSE.inferenceIntervalMs) return;
  if (video.readyState < 2 || !video.videoWidth) return;
  busy = true;
  lastRunAt = now;
  try {
    const result = landmarker.detectForVideo(video, now);
    latest = result.landmarks?.[0] ?? null;
  } finally {
    busy = false;
  }
}

/** @returns {Array|null} 直近の推論結果(33点の正規化ランドマーク、検出なしは null) */
export const getLatestLandmarks = () => latest;

/** デバッグ用に骨格を描画する(canvas はDOMオーバーレイなので撮影画像には含まれない) */
export function drawDebugOverlay(canvas, landmarks, videoW, videoH, rect) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx2d = canvas.getContext('2d');
  ctx2d.clearRect(0, 0, w, h);
  if (!landmarks) return;

  const mapped = landmarks.map((lm) => ({
    x: (lm.x * videoW - rect.x) / rect.w,
    y: (lm.y * videoH - rect.y) / rect.h,
    visibility: lm.visibility,
  }));
  const drawing = new DrawingUtils(ctx2d);
  drawing.drawConnectors(mapped, PoseLandmarker.POSE_CONNECTIONS, { color: '#2ee66b', lineWidth: 2 });
  drawing.drawLandmarks(mapped, { color: '#ffc233', fillColor: '#ffc233', radius: 3 });
}
