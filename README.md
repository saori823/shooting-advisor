# 全身写真アドバイスカメラ

スマホの傾きをセンサで測り、全身写真を撮るときの構え方を1行で指示する Web アプリ（Android Chrome・縦持ち専用）。
依存ライブラリ・ビルド工程はなく、`public/` をそのまま配信する。

## 動かす

```bash
npm run dev    # http://localhost:5173
npm test       # 角度計算・判定ロジックのテスト
```

カメラとセンサは `https://` か `localhost` でしか使えない。`http://192.168.x.x:5173` では動かない。

### PC の Chrome で確認
DevTools →「その他のツール」→「センサー」で向きを設定し、ページを再読み込みする。
beta=98, gamma=0 で OK、beta=80, gamma=90 で「右に10°傾いた状態」になる。

### Android 実機をローカルにつなぐ
1. スマホの USB デバッグを有効にして PC と接続する
2. PC の Chrome で `chrome://inspect/#devices` を開き、Port forwarding に `5173` → `localhost:5173` を追加する
3. スマホの Chrome で `http://localhost:5173` を開く

### Vercel
`npx vercel --prod` を実行する（Framework は Other、設定変更は不要）。

## 構成

| ファイル | 役割 |
|---|---|
| `public/js/config.js` | **目標角度・平滑化などの設定値。調整はここだけ** |
| `public/js/orientation.js` | beta/gamma → ロール・ピッチの変換、平滑化 |
| `public/js/advice.js` | 優先順位つきのアドバイス判定 |
| `public/js/sensor.js` | DeviceOrientationEvent の購読 |
| `public/js/camera.js` | カメラ起動・撮影・保存 |
| `public/js/ui.js` | 画面表示 |
| `public/js/main.js` | 全体の接続 |

拡張: モードは `config.js` の `MODES`、判定項目は `advice.js` の `RULES` に追加する。

## 角度の計算

gamma をそのままロール角にすると、スマホを垂直に立てたとき（beta≈90°）にジンバルロックで値が暴れる。
そこで、端末座標系での鉛直上向きベクトル **u** を求め、そこから角度を計算する（alpha は不要）。

```
u = (-cosβ·sinγ, sinβ, cosβ·cosγ)
ロール = atan2(-u.x, u.y)              … 画面を見て時計回りが +
ピッチ = atan2(-u.z, √(u.x² + u.y²))   … カメラが上向きで +（γ=0 なら β-90°）
```

平滑化は角度ではなく **u** に対する指数移動平均で行う。係数は `1 - exp(-Δt/τ)`、既定は τ=150ms。
