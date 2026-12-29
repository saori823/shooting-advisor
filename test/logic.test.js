import test from 'node:test';
import assert from 'node:assert/strict';
import { anglesFromUp, createVectorSmoother, upVector } from '../public/js/orientation.js';
import { createAdviceStabilizer, getAdvice } from '../public/js/advice.js';
import { visibleRect } from '../public/js/camera.js';
import { MODES } from '../public/js/config.js';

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
