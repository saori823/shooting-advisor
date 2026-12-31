/**
 * MediaPipe Pose Landmarker (lite モデル) の読み込みと推論。
 * ビルド工程なしで使うため、CDN から ES Modules として直接読み込む。
 */
import { FilesetResolver, PoseLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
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
  } catch (err) {
    // 端末によっては推論が失敗することがある。ここで止めずに、以降は骨格検出なしで継続する
    console.error('骨格検出の推論に失敗しました(以降は傾きガイドのみで継続します)', err);
    landmarker = null;
    latest = null;
  } finally {
    busy = false;
  }
}

/** @returns {Array|null} 直近の推論結果(33点の正規化ランドマーク、検出なしは null) */
export const getLatestLandmarks = () => latest;

/** @returns {boolean} 骨格検出が(読み込み済みで、かつ壊れていない状態で)使える状態か */
export const isPoseAvailable = () => !!landmarker;
