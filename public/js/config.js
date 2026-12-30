/**
 * 調整用の設定値。実機テスト後の微調整は基本的にこのファイルだけで行う。
 * 角度の単位はすべて「度」。
 *   roll : 画面を見て時計回り(右下がり)が +、水平が 0
 *   pitch: カメラが上向き(アオリ)が +、下向き(俯瞰)が -、垂直が 0
 */

/**
 * 撮影モードごとの目標角度・構図。モードはここに追加する。
 * composition の単位はすべて画面に対する比率(0.0〜1.0、プレビューの可視範囲が基準)。
 *   topMargin   : 頭頂部の画面上端からの余白
 *   bottomMargin: 足元の画面下端からの余白(全身モードのみ)
 *   heightRatio : 被写体の高さの占有率(全身=頭〜足首 / バストアップ=頭〜肩)
 */
export const MODES = {
  fullBody: {
    label: '全身',
    roll: { min: -2, max: 2 },
    pitch: { min: 5, max: 12 },
    composition: {
      /** これを下回る、または検出不可なら足元が見切れている可能性が高い */
      bottomMarginMin: 0.02,
      /** これを超えると足元の余白が広すぎる */
      bottomMarginMax: 0.12,
      /** これを超えると人物が大きすぎる(全身が収まっていない) */
      heightRatioMax: 0.88,
      /** これを下回ると人物が小さすぎる(遠すぎる) */
      heightRatioMin: 0.55,
    },
  },
  bustUp: {
    label: 'バストアップ',
    roll: { min: -2, max: 2 },
    pitch: { min: -8, max: 0 },
    /** ピッチ案内に添える短い補足 */
    pitchHint: '小顔に見える角度です',
    composition: {
      /** これを下回る、または検出不可なら頭上の余白が足りない */
      topMarginMin: 0.05,
      /** これを下回ると顔・肩が小さすぎる(遠すぎる) */
      heightRatioMin: 0.35,
    },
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

export const ZOOM = {
  /** 1.0x未満は物理レンズ切替なしでは不可能なため、最小値は1.0に固定 */
  min: 1,
  max: 3,
  /** ボタンで選べるプリセット(ピンチ操作ではmin〜maxの間を連続的に調整できる) */
  presets: [1, 1.5, 2],
};

export const POSE = {
  /** MediaPipe Tasks Vision (ビルド不要、CDNからESモジュールとして読み込む) */
  wasmUrl: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
  modelUrl:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  /** 推論を間引く最小間隔[ms]。requestAnimationFrameごとではなくこの間隔でしか実行しない */
  inferenceIntervalMs: 150,
  /** これを下回るランドマークは「見えていない」として扱う */
  visibilityThreshold: 0.5,
  /** 顎が上がっている(見上げている)と判定する、耳の中心と鼻のy差のしきい値 */
  chinUpThreshold: 0.03,
  /** 両肩がほぼ水平とみなすy差のしきい値(これ未満ならほぼ水平) */
  shoulderLevelMax: 0.015,
};
