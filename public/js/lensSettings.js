/**
 * レンズ(背面カメラ)ごとの表示名・お気に入り・並び順を localStorage に保存する。
 * マージ・並び替えのロジックは純粋関数にしてあるので、storage を差し替えてテストできる。
 *
 * 保存形式: { [deviceId]: { label?: string, favorite?: boolean, order?: number } }
 */
const STORAGE_KEY = 'shooting-advisor.lensSettings.v1';

function safeLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // Cookie/Storageがブロックされている環境
  }
}

export function loadSettings(storage = safeLocalStorage()) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {}; // 壊れたJSONなどは安全に無視する
  }
}

export function saveSettings(settings, storage = safeLocalStorage()) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* 保存できない環境(プライベートブラウジング等)では諦めて継続する */
  }
}

export function clearSettings(storage = safeLocalStorage()) {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch { /* noop */ }
}

/** ラベル未設定時のデフォルト表示名(端末のラベル文字列からそれらしい短縮名を推測する) */
function defaultLabel(rawLabel, index) {
  if (/ultra.?wide/i.test(rawLabel || '')) return '超広角';
  if (/wide/i.test(rawLabel || '')) return '広角';
  if (/tele/i.test(rawLabel || '')) return '望遠';
  return `C${index}`;
}

/**
 * カメラ一覧(enumerateDevicesの結果)と保存済み設定をマージし、表示順にソートした配列を返す(純粋関数)。
 * 保存済み設定が1件もない(=初回起動)ときだけ、先頭 defaultFavoriteCount 件を自動でお気に入りにする。
 * 過去に保存されたdeviceIdが現在のcamerasに存在しない場合は、単に参照されず無視される。
 */
export function buildLensView(cameras, settings, defaultFavoriteCount = 3) {
  const isFirstRun = Object.keys(settings).length === 0;
  return cameras
    .map((cam, i) => {
      const s = settings[cam.deviceId];
      return {
        deviceId: cam.deviceId,
        rawLabel: cam.label,
        label: s?.label || defaultLabel(cam.label, i),
        favorite: s?.favorite ?? (isFirstRun && i < Math.min(defaultFavoriteCount, cameras.length)),
        order: s?.order ?? i,
      };
    })
    .sort((a, b) => a.order - b.order);
}

/**
 * 初回起動時に計算された(その場限りの)お気に入り状態を、保存用settingsとして確定させる。
 * これをしないと、後から1台だけお気に入りを変更した瞬間に isFirstRun が false になり、
 * 他のカメラの「初回だけのデフォルトお気に入り」が巻き添えで消えてしまう。
 */
export function materializeDefaults(view) {
  const settings = {};
  view.forEach((v) => { settings[v.deviceId] = { favorite: v.favorite }; });
  return settings;
}

/** 1件分の設定を更新した、新しい設定オブジェクトを返す(イミュータブル) */
export function updateDeviceSetting(settings, deviceId, patch) {
  return { ...settings, [deviceId]: { ...settings[deviceId], ...patch } };
}

/**
 * 表示順(deviceIdの配列、ソート済み)の中で、指定のdeviceIdを1つ上/下に動かす。
 * 端にあって動かせない場合は、受け取った配列をそのまま返す。
 */
export function moveInOrder(orderedDeviceIds, deviceId, direction) {
  const idx = orderedDeviceIds.indexOf(deviceId);
  if (idx < 0) return orderedDeviceIds;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= orderedDeviceIds.length) return orderedDeviceIds;
  const next = orderedDeviceIds.slice();
  [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
  return next;
}

/** deviceIdの並び順配列を、settingsのorderフィールドへ一括反映する */
export function applyOrder(settings, orderedDeviceIds) {
  let next = settings;
  orderedDeviceIds.forEach((id, i) => {
    next = updateDeviceSetting(next, id, { order: i });
  });
  return next;
}
