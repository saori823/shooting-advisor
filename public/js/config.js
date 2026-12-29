/**
 * 調整用の設定値。実機テスト後の微調整は基本的にこのファイルだけで行う。
 * 角度の単位はすべて「度」。
 *   roll : 画面を見て時計回り(右下がり)が +、水平が 0
 *   pitch: カメラが上向き(アオリ)が +、下向き(俯瞰)が -、垂直が 0
 */

/** 撮影モードごとの目標角度。モードはここに追加する */
export const MODES = {
  fullBody: {
    label: '全身',
    roll: { min: -2, max: 2 },
    pitch: { min: 5, max: 12 },
  },
  bustUp: {
    label: 'バストアップ',
    roll: { min: -2, max: 2 },
    pitch: { min: -8, max: 0 },
    /** ピッチ案内に添える短い補足 */
    pitchHint: '小顔に見える角度です',
  },
};

export const DEFAULT_MODE = 'fullBody';

export const SENSOR = {
  /** 平滑化の時定数[ms]。大きいほど滑らかだが、反応は遅れる */
  smoothingMs: 150,
  /** 起動後この時間[ms]センサ値が来なければ「センサなし」と表示する */
  timeoutMs: 3000,
  /** ピッチがこの角度を超える(ほぼ真上・真下向き)とロールは定まらないので判定しない */
  rollValidMaxPitch: 75,
};

export const ADVICE = {
  /** 判定がこの時間[ms]変わり続けたら表示を切り替える(境界付近のチラつき防止) */
  holdMs: 200,
};

export const CAMERA = {
  // Android Chrome は縦持ちのとき縦横を入れ替えて返すので、横長の値で指定する
  width: 1920,
  height: 1080,
};

export const PHOTO = {
  type: 'image/jpeg', // PNG にする場合は 'image/png'
  quality: 0.95,
  /** true: 画面に見えている範囲だけ保存 / false: カメラ映像の全範囲を保存 */
  cropToPreview: true,
};
