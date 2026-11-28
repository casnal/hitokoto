import { useRef, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { MODELS, type ModelKey } from "../ai";
import { CHECK_INTERVALS, LEVELS } from "../content";
import { useData } from "../data-context";
import { useLiveQuery } from "dexie-react-hooks";
import { db, undoAt } from "../db";
import { applyImport, canShareBackup, deleteCourse, deleteTranscripts, importBackup, lastSaved, restorePrevious, saveBackup, saveDue, shareBackup, makePlan, resetUsage, setLevel, testKey, usageUsd } from "../logic";
import { levelOf, ownPhrases } from "../select";
import { promptInstall, standalone } from "../pwa";
import { micOK, synthOK } from "../speech";
import { quiz } from "../quiz/effects";
import { emit, key, saveSettings, setKey, settings, ui } from "../state";
import { talk } from "../talk/effects";
import { setTheme } from "../theme";
import { Confirm } from "./parts";


const when = (t: number) => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export function SettingsView() {
  const d = useData(), own = ownPhrases(d.phrases);
  const transcripts = useLiveQuery(() => db.transcripts.count());
  const s = ui.set, lv = levelOf(d.level), usd = usageUsd(d.usage), plan = ui.plan, steps = d.course ? d.course.steps : [];
  const [keyInput, setKeyInput] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const saved = lastSaved(), undo = undoAt(), share = canShareBackup();
  const due = saveDue(saved, Object.keys(d.phrases).length > 0 || d.stats.convs > 0);
  const saveKey = () => {
    const v = keyInput.trim();
    if (!v) { s.keyOk = false; s.keyMsg = "キーを貼りつけてください。"; emit(); return; }
    setKey(v); setKeyInput(""); void testKey();
  };
  const modelSelect = (id: string, label: string, cur: ModelKey, set: (v: ModelKey) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={cur} onChange={(e) => { set(e.target.value as ModelKey); saveSettings(); }}>
        {(Object.keys(MODELS) as ModelKey[]).map((k) => <option key={k} value={k}>{MODELS[k].label}</option>)}
      </select>
    </div>
  );
  return <>
    <h2>設定</h2>
    <div className="card">
      <h3>Claude APIキー</h3>
      {key.value ? <>
        <div className="kv"><span>設定済み</span><b>…{key.value.slice(-4)}</b></div>
        <div className="row">
          <button className="btn wide" disabled={s.testing} onClick={() => void testKey()}>{s.testing ? "確かめています…" : "接続テスト"}</button>
          <button className="btn wide" onClick={() => { s.keyMsg = "キーをこのスマホから消しました。"; s.keyOk = true; setKey(""); }}>キーを消す</button>
        </div>
      </> : <>
        <ol className="steps">
          <li>PCかスマホのブラウザで <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console の「APIキー」</a> を開く</li>
          <li>「キーを作成」で、このアプリ専用のキーを新しく作る</li>
          <li>表示されたキー（sk-ant- で始まる文字列）をコピーして、下に貼りつける</li>
        </ol>
        <div className="field">
          <label htmlFor="key-input">APIキー</label>
          <input id="key-input" type="password" placeholder="sk-ant-…" autoComplete="off" autoCapitalize="off" spellCheck={false} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
        </div>
        <button className="btn primary" onClick={saveKey}>保存して接続テスト</button>
      </>}
      {s.keyMsg && <div className={s.keyOk ? "ok" : "err"} role="status">{s.keyMsg}</div>}
      <p className="tip">キーはこのスマホのブラウザの中だけに保存され、Claudeとの通信にだけ使われます。スマホをなくしたときや心配なときは、Consoleでこのキーを無効にしてください。使いすぎを防ぐには、Consoleで利用上限を設定しておくと安心です。</p>
    </div>

    <div className="card">
      <h3>AIのモデル</h3>
      {modelSelect("model-chat", "会話と言い直しの判定", settings.chatModel, (v) => { settings.chatModel = v; })}
      {modelSelect("model-review", "ふり返り（間違いの指摘）", settings.reviewModel, (v) => { settings.reviewModel = v; })}
      <p className="tip">会話は返事の速さ、ふり返りは指摘のていねいさを優先した組み合わせが初期設定です。</p>
    </div>

    <div className="card">
      <h3>表示</h3>
      <div className="seg" role="group" aria-label="表示モード">
        {([["system", "端末と同じ"], ["light", "ライト"], ["dark", "ダーク"]] as const).map(([k, label]) =>
          <button key={k} aria-pressed={settings.theme === k} onClick={() => setTheme(k)}>{label}</button>)}
      </div>
    </div>

    <div className="card">
      <h3>会話のレベル</h3>
      <div className="kv"><span>いま</span><b>{lv} / 5　{LEVELS[lv].name}</b></div>
      <p className="tip">会話のたびに、間違いの数・日本語になった回数・ヒントを見た回数から自動で上下します。合わないときはここで変えられます。</p>
      <div className="row">
        <button className="btn wide" disabled={lv <= 1} onClick={() => void setLevel(lv - 1)}>やさしくする</button>
        <button className="btn wide" disabled={lv >= 5} onClick={() => void setLevel(lv + 1)}>むずかしくする</button>
      </div>
    </div>

    <div className="card">
      <h3>定点チェック</h3>
      <div className="field">
        <label htmlFor="check-days">案内する間隔</label>
        <select id="check-days" value={settings.checkDays} onChange={(e) => { settings.checkDays = Number(e.target.value); saveSettings(); }}>
          {CHECK_INTERVALS.map((x) => <option key={x.days} value={x.days}>{x.label}</option>)}
        </select>
      </div>
      <p className="tip">同じ課題に答えて、話す力の伸びを見るチェックです。時期が来ると会話タブと上達タブで案内します。受けるかどうかは自由で、上達タブからいつでも受けられます。</p>
    </div>

    {d.course && <div className="card">
      <h3>コースと自分の文</h3>
      <div className="kv"><span>コース {d.course.n}</span><b>{steps.filter((x) => x.passed).length} / {steps.length}</b></div>
      <div className="kv"><span>自分の文（言える / 全部）</span><b>{own.filter((p) => p.mastered).length} / {own.length}</b></div>
      {d.history.length > 0 && <div className="kv"><span>修了したコース</span><b>{d.history.length}</b></div>}
      <Progress value={own.filter((p) => p.mastered).length} max={own.length || 1} aria-label="自分の文の習得" />
      <div className="row">
        <Confirm title={"コース " + d.course.n + " を作り直しますか？"} action="作り直す" onConfirm={() => void makePlan("redo")}
          trigger={<button className="btn wide" disabled={!key.value || plan.busy}>{plan.busy ? "作っています…（1分ほど）" : "作り直す"}</button>}>
          <ul className="plain">
            <li>消えるもの：このコースのステップと達成の記録（{steps.filter((x) => x.passed).length} / {steps.length}）、まだ練習していない文</li>
            <li>残るもの：新しいコースにも出てくる文の進み具合、練習済みの文（ステップなしの「自分の文」になります）、まちがいノート、登録した場面、プロフィール{d.history.length > 0 ? "、修了したコース" : ""}</li>
            <li>いまのプロフィールから同じ番号のコースを作ります。1分ほどかかり、ふり返り用のモデルを1回使います。</li>
            <li>元には戻せません。残したい場合は、先に「データの管理」で保存しておいてください。</li>
          </ul>
        </Confirm>
        <Confirm title={"コース " + d.course.n + " を削除しますか？"} action="削除する" onConfirm={() => void deleteCourse()}
          trigger={<button className="btn wide" disabled={plan.busy}>削除する</button>}>
          <ul className="plain">
            <li>消えるもの：このコースのステップと達成の記録（{steps.filter((x) => x.passed).length} / {steps.length}）、まだ練習していない文</li>
            <li>残るもの：練習済みの文（ステップなしの「自分の文」になります）、まちがいノート、登録した場面、プロフィール{d.history.length > 0 ? "、修了したコース" : ""}</li>
            <li>元には戻せません。残したい場合は、先に「データの管理」で保存しておいてください。</li>
          </ul>
        </Confirm>
      </div>
      {plan.err && <div className="err" role="alert">{plan.err}</div>}
    </div>}

    <div className="card">
      <h3>このスマホでの利用量（目安）</h3>
      {(Object.keys(MODELS) as ModelKey[]).map((k) => { const x = d.usage[k] || { in: 0, out: 0 };
        return <div className="kv" key={k}><span>{MODELS[k].label.split("（")[0]}</span><b>{Math.round((x.in + x.out) / 1000).toLocaleString()}K tokens</b></div>; })}
      <div className="kv"><span>料金の目安</span><b>${usd.toFixed(usd < 1 ? 3 : 2)}</b></div>
      <p className="tip">公開されている単価から計算した概算です。正確な金額はClaude Consoleで確認してください。</p>
      <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => void resetUsage()}>ゼロにもどす</button>
    </div>

    <div className="card" id="data-card">
      <h3>データの管理</h3>
      <p className="tip">ノートと記録は、このスマホのブラウザの中だけにあります。ブラウザのデータを消したり機種を変えたりすると消えるので、ときどき保存しておくと安心です。</p>
      <div className="kv"><span>最後に保存した日時</span><b>{saved ? when(saved) : "まだありません"}</b></div>
      {due && <div className="err" role="status">{saved ? "前の保存から30日以上たちました。" : "まだ一度も保存していません。"}下の「{share ? "共有する" : "端末に保存"}」で保存しておきましょう。</div>}
      <div className="kv"><span>文の数</span><b>{Object.keys(d.phrases).length} 件</b></div>
      <div className="kv"><span>会話の回数</span><b>{d.stats.convs} 回</b></div>
      <div className="kv"><span>会話の全文</span><b>{transcripts ?? 0} 件</b></div>
      <div className="kv"><span>データの保護</span><b>{ui.shell.persisted === true ? "有効" : ui.shell.persisted === false ? "未設定" : "確認中"}</b></div>

      <h4>保存して送る</h4>
      {(settings.keepTranscripts || (transcripts ?? 0) > 0) && <label className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
        <input type="checkbox" id="opt-with-transcripts" checked={s.withTranscripts} onChange={(e) => { s.withTranscripts = e.target.checked; emit(); }} />
        <span>会話の全文を含める</span>
      </label>}
      {share && <button className="btn primary" onClick={() => void shareBackup(s.withTranscripts)}>共有する</button>}
      <button className={share ? "btn" : "btn primary"} onClick={() => void saveBackup(s.withTranscripts)}>端末に保存</button>
      <p className="tip">ファイルには、プロフィール、まちがいノート、話のネタ、上達の記録{s.withTranscripts ? "、会話の全文" : ""}が入ります。APIキーは入りません。{share ? "「共有する」では、Googleドライブ、ファイル、メールなど、送り先を選べます。" : ""}</p>
      <p className="tip">Claude Codeに見てもらうときは、ドライブなどに保存してから、置いた場所をClaude Codeに伝えてください。</p>

      <h4>戻す</h4>
      <button className="btn" onClick={() => file.current && file.current.click()}>ファイルから戻す</button>
      <input id="backup-file" ref={file} type="file" accept="application/json,.json,text/plain,.txt" hidden onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) void importBackup(f); e.target.value = ""; }} />
      {!s.pending && s.backupMsg && <div className="err" role="alert">{s.backupMsg}</div>}
      <Confirm open={!!s.pending} onOpenChange={(o) => { if (!o) { s.pending = null; s.backupMsg = ""; emit(); } }} title="いまのデータと置きかえますか？" action="いまのデータと置きかえる"
        onConfirm={() => { talk.dispatch({ type: "LEAVE" }); quiz.dispatch({ type: "RESET" }); void applyImport(); }}>
        <div>{s.backupMsg}</div>
        <div>このスマホにあるいまのデータは、ファイルの内容に置きかわります。置きかえる前の状態は、1回分だけ「読み込む前の状態に戻す」で戻せます。</div>
      </Confirm>
      {undo != null && <Confirm title="読み込む前の状態に戻しますか？" action="読み込む前に戻す"
        onConfirm={() => { talk.dispatch({ type: "LEAVE" }); quiz.dispatch({ type: "RESET" }); void restorePrevious(); }}
        trigger={<button className="btn">読み込む前の状態に戻す</button>}>
        <div>{undo ? when(undo) + " にファイルから戻す前の状態に戻します。" : "ファイルから戻す前の状態に戻します。"}そのあとに増えた記録は消えます。</div>
      </Confirm>}
    </div>

    <div className="card">
      <h3>会話の記録（改善用）</h3>
      <label className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
        <input type="checkbox" id="opt-transcripts" checked={settings.keepTranscripts} onChange={(e) => { settings.keepTranscripts = e.target.checked; saveSettings(); }} />
        <span>会話の全文を残す</span>
      </label>
      <p className="tip">オンにすると、ふり返りを終えた会話について、やりとりの全文、AIに渡した指示、ふり返りの結果を、このスマホに新しい順に200件まで残します。アプリの改善のための記録です。外へは送りません。保存して送るときに「会話の全文を含める」を選んだときだけ、ファイルに入ります。</p>
      <div className="kv"><span>残っている会話</span><b>{transcripts ?? 0} 件</b></div>
      {(transcripts ?? 0) > 0 && <Confirm title="会話の記録をすべて消しますか？" action="すべて消す" onConfirm={() => void deleteTranscripts()}
        trigger={<button className="btn small" style={{ alignSelf: "flex-start" }}>すべて消す</button>}>
        <div>残っている {transcripts} 件の会話の全文を消します。まちがいノートや上達の記録は消えません。元には戻せません。</div>
      </Confirm>}
    </div>

    <div className="card">
      <h3>このアプリについて</h3>
      {standalone() ? <p className="tip">インストール済みです。GitHubを更新すると、次に開いたときに自動で新しい版になります。</p>
        : ui.shell.canInstall ? <button className="btn primary" onClick={() => void promptInstall()}>アプリとしてインストール</button>
        : <p className="tip">Chromeの右上のメニュー（︙）から「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリのように開けます。</p>}
      <div className="kv"><span>版</span><b>{__BUILD__}</b></div>
      <div className="kv"><span>データの保存先</span><b>IndexedDB</b></div>
      <div className="kv"><span>音声認識</span><b>{micOK ? "使えます" : "使えません"}</b></div>
      <div className="kv"><span>読み上げ</span><b>{synthOK ? "使えます" : "使えません"}</b></div>
    </div>
  </>;
}
