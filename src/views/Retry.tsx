import { useEffect } from "react";
import { useData } from "../data-context";
import { advanceQuiz, checkQuiz, giveUpQuiz, markSeen, nextQuiz, setQuizMode } from "../logic";
import { openErr, openOwn, ownPhrases, withErr } from "../select";
import { micOK, say, synthOK } from "../speech";
import { emit, ui } from "../state";
import { Icon, MicButtons, Spk } from "./parts";

export function RetryView() {
  const { phrases, scenes, course } = useData(), steps = course ? course.steps : [];
  if (!ui.quizMode) ui.quizMode = openErr(phrases).length || !ownPhrases(phrases).length ? "mistake" : "bank";
  const asOwn = ui.quizMode === "bank", open = asOwn ? openOwn(phrases) : openErr(phrases);
  const cur = ui.quiz ? phrases.find((p) => p.id === ui.quiz!.id) : undefined;
  // choose a sentence when there is none, or when the current one is gone or already mastered
  const needNext = open.length > 0 && (!ui.quiz || !cur || (cur.mastered && !ui.quiz.result));
  useEffect(() => { if (needNext) void nextQuiz(); }, [needNext, ui.quizMode]);
  const tabs = ownPhrases(phrases).length > 0 && (
    <div className="row">
      <button className={"btn small" + (!asOwn ? " primary" : "")} aria-pressed={!asOwn} onClick={() => setQuizMode("mistake")}>まちがえた文 {openErr(phrases).length}</button>
      <button className={"btn small" + (asOwn ? " primary" : "")} aria-pressed={asOwn} onClick={() => setQuizMode("bank")}>自分の文 {openOwn(phrases).length}</button>
    </div>
  );
  if (!open.length && !(ui.quiz && ui.quiz.result)) return <>
    <h2>言い直し</h2>{tabs}
    <div className="notice">{asOwn ? "自分の文はぜんぶ言えるようになりました。プロフィールを増やしてコースを作り直すと、新しい文が加わります。"
      : withErr(phrases).length ? "いま言い直す表現はありません。ぜんぶ克服しました。会話をして、新しい表現に出会いましょう。"
      : "ここでは、会話で間違えた文をもう一度英語で言い直します。まず会話をして、ふり返りをしてみてください。"}</div>
  </>;
  if (!ui.quiz || !cur || needNext) return <><h2>言い直し</h2>{tabs}</>;
  const quiz = ui.quiz, m = cur;
  const stepNo = m.stepId ? steps.findIndex((x) => x.id === m.stepId) + 1 : 0;
  const scene = m.sceneId ? scenes.find((x) => x.id === m.sceneId) : undefined;
  const tag = asOwn ? (scene ? "場面：" + scene.title : stepNo ? "ステップ" + stepNo + " " + steps[stepNo - 1].title : "自分の文") : (m.err ? m.err.cat : "");
  const setAnswer = (t: string) => { quiz.answer = t; emit(); };
  return <>
    <h2>言い直し</h2>{tabs}
    <p className="tip">のこり {open.length}件。2回つづけて言えたら「{asOwn ? "言える" : "克服"}」です。</p>
    <div className="card">
      <div className="entry-top"><span className="tag">{tag}</span><span>{m.ok && !m.mastered ? "あと1回" : ""}</span></div>
      {quiz.learn ? <>
        {/* first meeting with one's own sentence: listen and copy before being asked to recall it */}
        <h3>まず聞いて、まねして言ってみよう</h3>
        <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>{m.ja}</div>
        <div className="correct" lang="en" style={{ fontSize: "1.35rem" }}><span>{m.en}</span></div>
        {synthOK && <div className="row">
          <button className="btn" onClick={() => say(m.en)}><Icon name="speaker" />聞く</button>
          <button className="btn" onClick={() => say(m.en, true)}><Icon name="slow" />ゆっくり</button>
        </div>}
        <button className="btn primary" onClick={() => void markSeen(m)}>3回まねして言えた → 次へ</button>
      </> : <>
        <h3>これを英語で言うと？</h3>
        <div style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.45 }}>{m.ja}</div>
        {!quiz.result ? <>
          <textarea id="quiz-input" rows={2} lang="en" placeholder={micOK ? "話した言葉がここに出ます" : "キーボードのマイクで英語を話そう"} value={quiz.answer} onChange={(e) => setAnswer(e.target.value)} />
          <MicButtons value={quiz.answer} onText={setAnswer} disabled={quiz.busy} withJapanese={false} />
          {ui.mic.msg && <div className="err">{ui.mic.msg}</div>}
          {quiz.err && <div className="err" role="alert">{quiz.err}</div>}
          <div className="row">
            <button className="btn wide" disabled={quiz.busy} onClick={() => void giveUpQuiz()}>わからない</button>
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
          <div className="row"><button className="btn primary wide" onClick={() => void advanceQuiz()}>{open.length ? "次へ" : "おわり"}</button></div>
        </>}
      </>}
    </div>
  </>;
}
