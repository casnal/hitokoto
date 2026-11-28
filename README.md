# ひとこと英会話

AIと英語で話して、間違いを会話のあとにまとめてノートに記録する、自分用の英会話練習アプリ（PWA）。

- **コース**：プロフィールから、その人専用の10ステップの会話コースと、実際に言う文（約40個）をAIが作る。全ステップを達成すると、レベル・間違いの傾向・登録した場面をもとに次のコースを作る。言えるようになっていない文は次のコースの復習ステップに持ち越し、修了したコースは履歴に残る。
- **文の訂正**：AIが用意した文が事実と違うときは、日本語で理由を書くとその文だけ書き直す。理由はプロフィールに残り、以後の生成に反映される。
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
| Tailwind CSS v4 + shadcn/ui（一部） | 確認ダイアログ、ドロワー、シート、通知、進捗バー。それ以外は `src/styles.css` |
| Dexie（IndexedDB） | 学習データの保存 |
| vite-plugin-pwa + Workbox | Service Worker、マニフェスト、オフライン起動、更新 |
| Anthropic SDK + zod | Claude の呼び出しと構造化出力 |
| Vitest / Playwright | 単体テスト / 通しテスト |

| ファイル | 役割 |
|---|---|
| `src/main.tsx` / `src/App.tsx` | 起動（DBの初期化）と、画面の枠（タブ、通知、集計） |
| `src/content.ts` | 固定の内容（会話の種類、プロフィールの項目、レベルの定義） |
| `src/types.ts` | 学習データの型（現在は版3） |
| `src/data.ts` | 旧い版からの移行と、参照の整合性 |
| `src/db.ts` | データベース（Dexie）。スキーマ、単一値の読み書き、初期化と移行、バックアップの全読み書き |
| `src/data-context.tsx` | `liveQuery` でDBを購読し、画面にデータを渡す |
| `src/select.ts` | データから一覧や次の問題を選ぶ純粋関数 |
| `src/machine.ts` | 小さなステートマシンのストア（純粋な遷移関数 + 状態に入ったときに走る処理 + 購読） |
| `src/talk/` | 会話のステートマシン。`machine.ts` が状態と遷移（純粋）、`effects.ts` がAI・マイク・読み上げ・ふり返りの実行 |
| `src/quiz/` | 言い直しのステートマシン（同じ構成） |
| `src/state.ts` | そのほかの画面の状態（開いている欄、処理中の表示）と設定・APIキー |
| `src/prompts.ts` | Claude への指示文のすべて |
| `src/logic.ts` | ふり返りの反映・コース・場面・練習の判定・バックアップなどの処理。データの変更はすべてDBのトランザクション |
| `src/ai.ts` | SDK の呼び出し、モデル、応答のスキーマ |
| `src/speech.ts` / `src/pwa.ts` | 音声の入出力 / 更新・オフライン・インストール |
| `src/views/` | 画面（React） |
| `src/components/ui/` | shadcn/ui の部品（Alert Dialog、Drawer、Sheet、Sonner、Progress）。必要な分だけ手で置いている |
| `src/app.css` | スタイルの入口。Tailwind の読み込みと、shadcn の色トークンを既存のCSS変数に対応させる定義 |

学習データの正はデータベース。処理はトランザクションでDBを書き換え、画面は `liveQuery` でそれに追従する（メモリ上に学習データの写しは持たない）。会話と言い直しの進行は、Reactの外に置いたステートマシン（`talk/` `quiz/`）が持つ。状態は Discriminated Union、遷移は純粋関数で、非同期処理の結果は実行番号つきのイベントとして戻り、古いものは遷移関数が無視する。起動時とバックアップ読み込み時は必ず `migrate()` を通す。

## スタイルの方針

- 既存の画面は `src/styles.css`（素のCSS）。新しく置き換えた部品だけ Tailwind で書く。
- `src/app.css` で `styles.css` を Tailwind のユーティリティより下のレイヤーに置いているので、ユーティリティを付ければ必ず勝つ。Tailwind の初期化CSS（preflight）は読み込まない。枠線を引くときは `border border-solid` と書く。
- 配色は `styles.css` の先頭のCSS変数を変える。shadcn のトークン（`--color-primary` など）は `app.css` でその変数を参照している。
- 部品を増やすときは `src/components/ui/` に置く。採用しているのは、取り消せない操作の確認（Alert Dialog）、下から出る一覧やフォーム（Drawer）、長いフォーム（Sheet）、一時的な通知（Sonner）、進み具合（Progress）。

## データの置き場所

| 場所 | 内容 |
|---|---|
| IndexedDB `hitokoto`：表 `phrases` | 練習する文。1文1行。出どころ（コース／場面／間違い）、間違いの履歴、練習の進み具合を持つ |
| 同：表 `scenes` / `people` | 登録した場面 / 続きから話せる相手 |
| 同：表 `kv` | 単一の値：`profile` `stats` `level` `usage` `course`（いまのコース）`history`（修了したコース）`meta`（データの版） |
| localStorage | APIキー、設定、進行中の会話、移行前データの退避、復元直前の1世代 |

バックアップのファイルは、上のDBの内容を1つのオブジェクト（`Store` 型）にしたもの。APIキーは含まない。

## データを変えるとき

`src/types.ts` の型を変え、`src/data.ts` の `VERSION` を上げて `migrate()` に変換を足し、`test/data.test.ts` に旧形式のサンプルを加える。移行前のデータは端末に残る（版1は `hitokoto-data-v1`、localStorage 時代のデータは `hitokoto-data-moved-to-idb`）。

## 開発

```bash
npm install
npm run dev         # 開発サーバー
npm run typecheck   # 型チェック
npm test            # 単体テスト（データの移行と整合性、会話と言い直しの状態遷移）
npm run build       # docs/ を作る
npm run e2e         # 通しテスト（ビルドしたものに対して。Claude API とマイクは偽物に差し替え）
```

変更したら `npm run build` して `docs/` ごとコミットする。`main` に入ると公開される。push のたびに GitHub Actions（`.github/workflows/ci.yml`）が、型チェック → 単体テスト → ビルド → 通しテストを実行する。

通しテストは `e2e/` にある。`app.spec.ts`（初回設定、会話とふり返り、場面、文の訂正、言い直し、旧データの引き継ぎとバックアップ、ヒントのドロワーとプロフィールのシート）、`course.spec.ts`（修了と次のコース、作り直し、削除）、`pwa.spec.ts`（オフライン起動）。
