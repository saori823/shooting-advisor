import { CAMERA, PHOTO } from './config.js';

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('getUserMedia is unavailable', 'InsecureContextError');
  }
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: CAMERA.width },
      height: { ideal: CAMERA.height },
    },
  });
  await video.play();
}

/** 他アプリから戻ったときなど、映像が止まっていたら再開する */
export async function resumeCamera(video) {
  const track = video.srcObject?.getVideoTracks()[0];
  if (!track) return;
  if (track.readyState === 'ended') await startCamera(video);
  else if (video.paused) await video.play();
}

export function cameraErrorMessage(err) {
  switch (err.name) {
    case 'NotAllowedError':
      return 'カメラの使用が許可されていません。Chromeのサイト設定でカメラを許可してから、もう一度押してください。';
    case 'NotFoundError':
      return 'カメラが見つかりません。';
    case 'NotReadableError':
      return 'カメラを使用できません。他のカメラアプリを閉じてから、もう一度押してください。';
    case 'InsecureContextError':
      return 'カメラを使うには、https:// または localhost で開いてください。';
    default:
      return `カメラを起動できませんでした（${err.name}）。もう一度押してください。`;
  }
}

/** object-fit: cover で実際に見えている範囲を、元映像の座標で返す */
export function visibleRect(videoW, videoH, viewW, viewH) {
  const scale = Math.max(viewW / videoW, viewH / videoH);
  const w = Math.round(viewW / scale);
  const h = Math.round(viewH / scale);
  return { x: Math.round((videoW - w) / 2), y: Math.round((videoH - h) / 2), w, h };
}

/** 中央基準でズームした可視範囲を返す(パンはしない。zoom<=1ならそのまま) */
export function zoomRect(rect, zoom) {
  if (zoom <= 1) return rect;
  const w = rect.w / zoom;
  const h = rect.h / zoom;
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
}

/** 現在の映像フレームだけを画像にする(オーバーレイは DOM なので含まれない) */
export function capturePhoto(video, zoom = 1) {
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!vw || !vh) return Promise.reject(new Error('video is not ready'));
  const base = PHOTO.cropToPreview
    ? visibleRect(vw, vh, video.clientWidth, video.clientHeight)
    : { x: 0, y: 0, w: vw, h: vh };
  const r = zoomRect(base, zoom);

  const canvas = document.createElement('canvas');
  canvas.width = r.w;
  canvas.height = r.h;
  canvas.getContext('2d').drawImage(video, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), PHOTO.type, PHOTO.quality);
  });
}

export function downloadPhoto(blob, date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}`;
  const time = `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `photo_${day}_${time}_${ms}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
