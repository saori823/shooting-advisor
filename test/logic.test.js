import test from 'node:test';
import assert from 'node:assert/strict';
import { anglesFromUp, createVectorSmoother, upVector } from '../public/js/orientation.js';
import { createAdviceStabilizer, getAdvice } from '../public/js/advice.js';
import { visibleRect, zoomRect } from '../public/js/camera.js';
import { analyzeComposition } from '../public/js/composition.js';
import { MODES } from '../public/js/config.js';
import { zoomFromPinch } from '../public/js/zoom.js';

/** index: {x, y, visibility} の形でランドマークを組み立てる(他は未検出扱い) */
const landmarks = (points) => {
  const arr = Array(33).fill(null);
  for (const [i, pt] of Object.entries(points)) arr[i] = { x: pt.x, y: pt.y, visibility: pt.visibility ?? 1 };
  return arr;
};
const IDENTITY_RECT = { x: 0, y: 0, w: 1000, h: 1000 };
const NOSE = 0, L_SHOULDER = 11, R_SHOULDER = 12, L_ANKLE = 27, R_ANKLE = 28;

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const angles = (b, g) => anglesFromUp(upVector(b, g));

test('ピッチ: 垂直=0, 上向き=+, 下向き=-', () => {
  near(angles(90, 0).pitch, 0);
  near(angles(100, 0).pitch, 10);
  near(angles(80, 0).pitch, -10);
  near(angles(0, 0).pitch, -90); // 机に置く=カメラは真下
});

test('ロール: 垂直のまま右/左に10°回転(特異点)', () => {
  near(angles(80, 90).roll, 10);
  near(angles(80, 90).pitch, 0);
  near(angles(80, -90).roll, -10);
});

test('垂直付近で gamma が暴れてもロール・ピッチは安定', () => {
  for (const g of [-89, -30, 45, 89]) {
    near(angles(90, g).roll, 0);
    near(angles(90, g).pitch, 0);
  }
});

test('アドバイスの優先順位と境界', () => {
  const id = (roll, pitch, rollValid = true) =>
    getAdvice({ mode: MODES.fullBody, roll, pitch, rollValid }).id;
  assert.equal(id(5, 0), 'roll-left'); // 両方範囲外ならロール優先
  assert.equal(id(-5, 20), 'roll-right');
  assert.equal(id(0, 4.9), 'pitch-up');
  assert.equal(id(0, 12.1), 'pitch-down');
  assert.equal(id(2, 5), 'ok');
  assert.equal(id(-2, 12), 'ok');
  assert.equal(id(90, -85, false), 'pitch-up'); // ロール不定ならピッチを案内
});

test('バストアップモード: 目標範囲とヒント文言の切り替え', () => {
  const advice = (pitch) => getAdvice({ mode: MODES.bustUp, roll: 0, pitch, rollValid: true });
  assert.equal(advice(-8.1).id, 'pitch-up');
  assert.match(advice(-8.1).text, /小顔に見える角度です/);
  assert.equal(advice(0.1).id, 'pitch-down');
  assert.match(advice(0.1).text, /小顔に見える角度です/);
  assert.equal(advice(-4).id, 'ok');
});

test('構図解析: 人物未検出', () => {
  assert.deepEqual(analyzeComposition(null, 1000, 1000, IDENTITY_RECT, 'fullBody'), {
    hasPerson: false, topMargin: null, bottomMargin: null, heightRatio: null, shoulderTilt: null, chinUp: null,
  });
});

test('構図解析: 全身モードのtopMargin/bottomMargin/heightRatio', () => {
  const lm = landmarks({ [NOSE]: { x: 0.5, y: 0.08 }, [L_ANKLE]: { x: 0.5, y: 0.95 } });
  const r = analyzeComposition(lm, 1000, 1000, IDENTITY_RECT, 'fullBody');
  assert.equal(r.hasPerson, true);
  near(r.topMargin, 0.08);
  near(r.bottomMargin, 0.05);
  near(r.heightRatio, 0.87);
});

test('構図解析: 可視範囲(crop)にあわせて座標を変換する', () => {
  // videoの上下が切り取られて表示されている状況(rect.y=200, rect.h=600)
  const lm = landmarks({ [NOSE]: { x: 0.5, y: 0.3 }, [L_ANKLE]: { x: 0.5, y: 0.8 } });
  const rect = { x: 0, y: 200, w: 1000, h: 600 };
  const r = analyzeComposition(lm, 1000, 1000, rect, 'fullBody');
  near(r.topMargin, (0.3 * 1000 - 200) / 600); // = (300-200)/600
  near(r.heightRatio, ((0.8 * 1000 - 200) - (0.3 * 1000 - 200)) / 600);
});

test('構図解析: visibilityが低いランドマークは未検出扱い', () => {
  const lm = landmarks({ [NOSE]: { x: 0.5, y: 0.1, visibility: 0.1 } });
  const r = analyzeComposition(lm, 1000, 1000, IDENTITY_RECT, 'fullBody');
  assert.equal(r.hasPerson, false);
});

test('構図解析: バストアップモードは肩を下端として使う', () => {
  const lm = landmarks({
    [NOSE]: { x: 0.5, y: 0.1 },
    [L_SHOULDER]: { x: 0.4, y: 0.4 },
    [R_SHOULDER]: { x: 0.6, y: 0.4 },
  });
  const r = analyzeComposition(lm, 1000, 1000, IDENTITY_RECT, 'bustUp');
  near(r.topMargin, 0.1);
  near(r.heightRatio, 0.3);
  assert.equal(r.bottomMargin, null); // バストアップでは使わない
  near(r.shoulderTilt, 0);
});

test('人物検出ルール: hasPersonがfalseのときだけ反応する', () => {
  const id = (hasPerson) => getAdvice({ mode: MODES.fullBody, roll: 0, pitch: 8, rollValid: true, hasPerson }).id;
  assert.equal(id(false), 'person-missing');
  assert.equal(id(true), 'ok');
  assert.equal(id(null), 'ok'); // 推論未実施(未検出と区別する)
  assert.equal(id(undefined), 'ok');
});

test('距離・余白ルール(全身): 優先順位は 検出不可/近すぎ > 遠すぎ > 余白広すぎ', () => {
  const ctx = (heightRatio, bottomMargin) =>
    getAdvice({ mode: MODES.fullBody, roll: 0, pitch: 8, rollValid: true, hasPerson: true, heightRatio, bottomMargin }).id;
  assert.equal(ctx(0.9, 0.05), 'dist-back-feet'); // 大きすぎる
  assert.equal(ctx(null, null), 'dist-back-feet'); // 足元が検出不可
  assert.equal(ctx(0.3, 0.5), 'dist-closer'); // 小さすぎる(余白も広いが近づく案内が優先)
  assert.equal(ctx(0.7, 0.2), 'dist-lower-frame'); // ちょうど良い大きさだが余白が広すぎる
  assert.equal(ctx(0.7, 0.05), 'ok');
});

test('距離・余白ルール(バストアップ): 頭上の余白 > 距離', () => {
  const ctx = (topMargin, heightRatio) =>
    getAdvice({ mode: MODES.bustUp, roll: 0, pitch: -4, rollValid: true, hasPerson: true, topMargin, heightRatio }).id;
  assert.equal(ctx(0.02, 0.5), 'dist-back-head');
  assert.equal(ctx(null, 0.5), 'dist-back-head');
  assert.equal(ctx(0.1, 0.2), 'dist-closer-bust');
  assert.equal(ctx(0.1, 0.5), 'ok');
});

test('簡易ポーズルール: 全身は肩が水平すぎると提案、バストアップは顎上がりで提案', () => {
  const fullBodyId = (shoulderTilt) =>
    getAdvice({ mode: MODES.fullBody, roll: 0, pitch: 8, rollValid: true, hasPerson: true, heightRatio: 0.7, bottomMargin: 0.05, shoulderTilt }).id;
  assert.equal(fullBodyId(0), 'pose-step-forward');
  assert.equal(fullBodyId(0.1), 'ok');

  const bustUpId = (chinUp) =>
    getAdvice({ mode: MODES.bustUp, roll: 0, pitch: -4, rollValid: true, hasPerson: true, topMargin: 0.1, heightRatio: 0.5, chinUp }).id;
  assert.equal(bustUpId(true), 'pose-chin-down');
  assert.equal(bustUpId(false), 'ok');
});

test('ルールの優先順位: 人物検出 > 水平 > 距離 > 上下傾き > ポーズ', () => {
  const id = (ctx) => getAdvice({ mode: MODES.fullBody, rollValid: true, hasPerson: true, ...ctx }).id;
  assert.equal(id({ hasPerson: false, roll: 10, pitch: 0 }), 'person-missing');
  assert.equal(id({ roll: 10, pitch: 0, heightRatio: null, bottomMargin: null }), 'roll-left');
  assert.equal(id({ roll: 0, pitch: 0, heightRatio: null, bottomMargin: null }), 'dist-back-feet');
  assert.equal(id({ roll: 0, pitch: 20, heightRatio: 0.7, bottomMargin: 0.05 }), 'pitch-down');
});

test('平滑化: 時定数で約63%追従し、フレームレートに依存しない', () => {
  const run = (step) => {
    const s = createVectorSmoother(150);
    s({ x: 0, y: 0, z: 0 }, 0);
    let v;
    for (let t = step; t <= 150; t += step) v = s({ x: 1, y: 0, z: 0 }, t);
    return v.x;
  };
  near(run(10), 1 - Math.exp(-1));
  near(run(50), run(10));
});

test('表示の切り替えは holdMs 継続後', () => {
  const s = createAdviceStabilizer(200);
  const [a, b] = [{ id: 'a' }, { id: 'b' }];
  assert.equal(s(a, 0).id, 'a');
  assert.equal(s(b, 100).id, 'a');
  assert.equal(s(a, 200).id, 'a'); // 戻ったら計測もリセット
  assert.equal(s(b, 250).id, 'a');
  assert.equal(s(b, 450).id, 'b');
});

test('表示範囲の切り抜き', () => {
  assert.deepEqual(visibleRect(1080, 1920, 360, 800), { x: 108, y: 0, w: 864, h: 1920 });
  assert.deepEqual(visibleRect(1920, 1080, 540, 1080), { x: 690, y: 0, w: 540, h: 1080 });
});

test('ズーム範囲: 中央基準でパンしない', () => {
  const rect = { x: 100, y: 0, w: 800, h: 1920 };
  assert.deepEqual(zoomRect(rect, 1), rect); // 等倍はそのまま
  const z2 = zoomRect(rect, 2);
  near(z2.w, 400);
  near(z2.h, 960);
  near(z2.x, 300); // 100 + (800-400)/2
  near(z2.y, 480); // 0 + (1920-960)/2
});

test('ピンチズームの倍率計算: 範囲にクランプされる', () => {
  const range = { min: 1, max: 3 };
  assert.equal(zoomFromPinch(1, 100, 100, range), 1); // 指の間隔が変わらなければ変化なし
  near(zoomFromPinch(1, 100, 200, range), 2); // 間隔2倍 → ズーム2倍
  assert.equal(zoomFromPinch(1, 100, 1000, range), 3); // 上限クランプ
  assert.equal(zoomFromPinch(2, 100, 10, range), 1); // 下限クランプ
});
