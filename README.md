# ひとこと英会話

AIと英語で話して、間違いを会話のあとにまとめてノートに記録する、自分用の英会話練習アプリ（PWA）。

- **コース**：プロフィールから、その人専用の10ステップの会話コースと、実際に言う文（約40個）をAIが作る。
- **自分の場面**：過去に困った場面や、これから必要になる場面を登録すると、その場面のロールプレイと、そこで言う文を用意する。
- **会話**：ボタンを押して話し、文字を確かめてから送る。会話中は間違いを指摘しない。相手は前回の内容を覚えていて、続きから話せる。
- **ふり返り**：会話を終えると「自分の文 → 正しい言い方 → 理由」をまとめてノートに記録する。レベル（5段階）もここで上下する。
- **言い直し**：間違えた文と自分の文を、聞いてまねる → 見ずに言う、の順で練習する。2回つづけて言えたら身についた扱い。

## 構成

サーバーなしの静的サイト。`docs/` を GitHub Pages で公開する。Claude API をブラウザから直接呼び、APIキーは設定画面で入力してその端末にだけ保存する（このリポジトリには含めない）。

| 技術 | 用途 |
|---|---|
| TypeScript + Vite | 言語とビルド |
| React 19 | 画面 |
| Dexie（IndexedDB） | 学習データの保存 |
| vite-plugin-pwa + Workbox | Service Worker、マニフェスト、オフライン起動、更新 |
| Anthropic SDK + zod | Claude の呼び出しと構造化出力 |
| Vitest / Playwright | 単体テスト / 通しテスト |

| ファイル | 役割 |
|---|---|
| `src/types.ts` | 保存するデータの型（現在は版2） |
| `src/data.ts` | 旧い版からの移行と、参照の整合性 |
| `src/db.ts` | IndexedDB への読み書き（変わったレコードだけ書く） |
| `src/state.ts` | アプリの状態と、画面への変更通知 |
| `src/prompts.ts` | Claude への指示文のすべて |
| `src/logic.ts` | 会話・ふり返り・コース・場面・練習・バックアップの処理 |
| `src/ai.ts` | SDK の呼び出し、モデル、応答のスキーマ |
| `src/speech.ts` / `src/pwa.ts` | 音声の入出力 / 更新・オフライン・インストール |
| `src/views/` | 画面（React） |

実行中はメモリ上のストアが正で、`save()` のたびに変わったレコードだけを IndexedDB に書く。起動時とバックアップ読み込み時は必ず `migrate()` を通す。

## データを変えるとき

`src/types.ts` の型を変え、`src/data.ts` の `VERSION` を上げて `migrate()` に変換を足し、`test/data.test.ts` に旧形式のサンプルを加える。移行前のデータは端末に残る（版1は `hitokoto-data-v1`、localStorage 時代のデータは `hitokoto-data-moved-to-idb`）。

## 開発

```bash
npm install
npm run dev         # 開発サーバー
npm run typecheck   # 型チェック
npm test            # 単体テスト（データの移行と整合性）
npm run build       # docs/ を作る
npm run e2e         # 通しテスト（ビルドしたものに対して。Claude API とマイクは偽物に差し替え）
```

変更したら `npm run build` して `docs/` ごとコミットする。`main` に入ると公開される。
