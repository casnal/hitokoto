import { advanceQuiz, checkQuiz, giveUpQuiz, markSeen, nextQuiz, quizPool, setQuizMode } from "../logic";
import { micOK, say, synthOK } from "../speech";
import { courseSteps, emit, openErr, openOwn, ownPhrases, phraseById, stepIndex, store, ui, withErr } from "../state";
import { Icon, MicButtons, Spk } from "./parts";

export function RetryView() {
  if (!ui.quizMode) ui.quizMode = openErr().length || !ownPhrases().length ? "mistake" : "bank";
  const asOwn = ui.quizMode === "bank", open = quizPool();
  const tabs = ownPhrases().length > 0 && (
    <div className="row">
      <button className={"btn small" + (!asOwn ? " primary" : "")} aria-pressed={!asOwn} onClick={() => setQuizMode("mistake")}>まちがえた文 {openErr().length}</button>
      <button className={"btn small" + (asOwn ? " primary" : "")} aria-pressed={asOwn} onClick={() => setQuizMode("bank")}>自分の文 {openOwn().length}</button>
    </div>
  );
  if (!open.length && !(ui.quiz && ui.quiz.result)) return <>
    <h2>言い直し</h2>{tabs}
    <div className="notice">{asOwn ? "自分の文はぜんぶ言えるようになりました。プロフィールを増やしてコースを作り直すと、新しい文が加わります。"
      : withErr().length ? "いま言い直す表現はありません。ぜんぶ克服しました。会話をして、新しい表現に出会いましょう。"
      : "ここでは、会話で間違えた文をもう一度英語で言い直します。まず会話をして、ふり返りをしてみてください。"}</div>
  </>;
  let q = ui.quiz, cur = q ? phraseById(q.id) : undefined;
  if (!q || !cur || (cur.mastered && !q.result)) { nextQuiz(); q = ui.quiz; cur = q ? phraseById(q.id) : undefined; }
  if (!q || !cur) return <><h2>言い直し</h2>{tabs}</>;
  const quiz = q, m = cur;
  const stepNo = m.stepId ? stepIndex(m.stepId) + 1 : 0;
  const tag = asOwn ? (m.sceneId && store.scenes[m.sceneId] ? "場面：" + store.scenes[m.sceneId].title : stepNo ? "ステップ" + stepNo + " " + courseSteps()[stepNo - 1].title : "自分の文") : (m.err ? m.err.cat : "");
  const setAnswer = (t: string) => { quiz.answer = t; emit(); };
  return <>
    <h2>言い直し</h2>{tabs}
    <p className="tip">のこり {open.length}件。2回つづけて言えたら「{asOwn ? "言える" : "克服"}」です。</p>
    <div className="card">
      <div className="entry-top"><span className="tag">{tag}</span><span>{m.ok && !m.mastered ? "あと1回" : ""}</span></div>
      {!m.seen ? <>
        {/* first meeting with one's own sentence: listen and copy before being asked to recall it */}
        <h3>まず聞いて、まねして言ってみよう</h3>
        <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>{m.ja}</div>
        <div className="correct" lang="en" style={{ fontSize: "1.35rem" }}><span>{m.en}</span></div>
        {synthOK && <div className="row">
          <button className="btn" onClick={() => say(m.en)}><Icon name="speaker" />聞く</button>
          <button className="btn" onClick={() => say(m.en, true)}><Icon name="slow" />ゆっくり</button>
        </div>}
        <button className="btn primary" onClick={() => markSeen(m)}>3回まねして言えた → 次へ</button>
      </> : <>
        <h3>これを英語で言うと？</h3>
        <div style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.45 }}>{m.ja}</div>
        {!quiz.result ? <>
          <textarea id="quiz-input" rows={2} lang="en" placeholder={micOK ? "話した言葉がここに出ます" : "キーボードのマイクで英語を話そう"} value={quiz.answer} onChange={(e) => setAnswer(e.target.value)} />
          <MicButtons value={quiz.answer} onText={setAnswer} disabled={quiz.busy} withJapanese={false} />
          {ui.mic.msg && <div className="err">{ui.mic.msg}</div>}
          {quiz.err && <div className="err" role="alert">{quiz.err}</div>}
          <div className="row">
            <button className="btn wide" disabled={quiz.busy} onClick={giveUpQuiz}>わからない</button>
            <button className="btn primary wide" disabled={quiz.busy} onClick={() => void checkQuiz()}>{quiz.busy ? "たしかめています…" : "答え合わせ"}</button>
          </div>
        </> : <>
          {!quiz.gaveUp && <div className="said">{quiz.answer}</div>}
          <div className={quiz.result.ok ? "good-list" : "insight"}>
            <b>{quiz.result.ok ? (m.mastered ? (asOwn ? "もう自分の言葉です！" : "克服しました！") : "言えました！") : "おしい"}</b>
            <div>{quiz.result.note}</div>
          </div>
          <h3>お手本</h3>
          <div className="correct" lang="en"><span>{m.en}</span><Spk text={m.en} /></div>
          {m.err && m.err.reason && <div className="reason">{m.err.reason}</div>}
          <div className="row"><button className="btn primary wide" onClick={advanceQuiz}>{quizPool().length ? "次へ" : "おわり"}</button></div>
        </>}
      </>}
    </div>
  </>;
}
