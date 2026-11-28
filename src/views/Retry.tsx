import { useEffect } from "react";
import { useData } from "../data-context";
import { check, copied, giveUp, next, pickNext, quiz, setQuizMode } from "../quiz/effects";
import { openErr, openOwn, ownPhrases, withErr } from "../select";
import { micOK, say, synthOK } from "../speech";
import { ui } from "../state";
import { matchWords } from "../select";
import { HeardWords, Icon, MicButtons, Spk, VoiceCompare, WordDrill } from "./parts";

export function RetryView() {
  const { phrases, scenes, course, episodes } = useData(), steps = course ? course.steps : [];
  const q = quiz.use();
  if (!ui.quizMode) ui.quizMode = openErr(phrases).length || !ownPhrases(phrases).length ? "mistake" : "bank";
  const asOwn = ui.quizMode === "bank", open = asOwn ? openOwn(phrases) : openErr(phrases);
  const m = "id" in q ? phrases.find((p) => p.id === q.id) : undefined;
  // choose a card when there is none and something to practise; drop the card if its sentence has gone
  const needCard = q.tag === "none" && open.length > 0, orphan = "id" in q && !m;
  useEffect(() => { if (needCard) pickNext(); else if (orphan) quiz.dispatch({ type: "RESET" }); }, [needCard, orphan]);

  const tabs = ownPhrases(phrases).length > 0 && (
    <div className="row">
      <button className={"btn small" + (!asOwn ? " primary" : "")} aria-pressed={!asOwn} onClick={() => setQuizMode("mistake")}>まちがえた文 {openErr(phrases).length}</button>
      <button className={"btn small" + (asOwn ? " primary" : "")} aria-pressed={asOwn} onClick={() => setQuizMode("bank")}>自分の文 {openOwn(phrases).length}</button>
    </div>
  );
  if (!open.length && q.tag !== "result") return <>
    <h2>言い直し</h2>{tabs}
    <div className="notice">{asOwn ? "自分の文はぜんぶ言えるようになりました。プロフィールを増やしてコースを作り直すと、新しい文が加わります。"
      : withErr(phrases).length ? "いま言い直す表現はありません。ぜんぶ克服しました。会話をして、新しい表現に出会いましょう。"
      : "ここでは、会話で間違えた文をもう一度英語で言い直します。まず会話をして、ふり返りをしてみてください。"}</div>
  </>;
  if (!m || q.tag === "none" || q.tag === "picking") return <><h2>言い直し</h2>{tabs}</>;

  const stepNo = m.stepId ? steps.findIndex((x) => x.id === m.stepId) + 1 : 0;
  const scene = m.sceneId ? scenes.find((x) => x.id === m.sceneId) : undefined;
  const ep = m.episodeId ? episodes.find((x) => x.id === m.episodeId) : undefined;
  const tag = asOwn ? (scene ? "場面：" + scene.title : ep ? "ネタ：" + ep.title : stepNo ? "ステップ" + stepNo + " " + steps[stepNo - 1].title : "自分の文") : (m.err ? m.err.cat : "");
  const d = quiz.dispatch;
  return <>
    <h2>言い直し</h2>{tabs}
    <p className="tip">のこり {open.length}件。2回つづけて言えたら「{asOwn ? "言える" : "克服"}」です。</p>
    <div className="card">
      <div className="entry-top"><span className="tag">{tag}</span><span>{m.ok && !m.mastered ? "あと1回" : ""}</span></div>
      {q.tag === "learn" ? <>
        {/* first meeting with one's own sentence: listen and copy before being asked to recall it */}
        <h3>まず聞いて、まねして言ってみよう</h3>
        <div className="prompt-ja learn">{m.ja}</div>
        <div className="correct" lang="en" style={{ fontSize: "1.5rem" }}><span>{m.en}</span></div>
        {synthOK && <div className="row">
          <button className="btn" onClick={() => say(m.en)}><Icon name="speaker" />聞く</button>
          <button className="btn" onClick={() => say(m.en, { slow: true })}><Icon name="slow" />ゆっくり</button>
        </div>}
        <VoiceCompare text={m.en} />
        <button className="btn primary" onClick={copied}>3回まねして言えた → 次へ</button>
      </> : <>
        <h3>これを英語で言うと？</h3>
        <div className="prompt-ja">{m.ja}</div>
        {q.tag === "result" ? <>
          {!q.gaveUp && <div className="said">{q.answer}</div>}
          <div className={q.ok ? "good-list" : "insight"}>
            <b>{q.ok ? (q.mastered ? (asOwn ? "もう自分の言葉です！" : "克服しました！") : "言えました！") : "おしい"}</b>
            <div>{q.note}</div>
          </div>
          <h3>お手本</h3>
          <div className="correct" lang="en"><span>{m.en}</span><Spk text={m.en} /></div>
          {m.err && m.err.reason && <div className="reason">{m.err.reason}</div>}
          {q.spoken && !q.gaveUp && <div className="stack" style={{ gap: 8 }}>
            <h3>通じたか（マイクが聞き取った結果）</h3>
            <HeardWords target={m.en} heard={q.answer} />
            {matchWords(m.en, q.answer).misses.length > 0 && <>
              <div className="tip">通じなかった単語を、単語だけで言ってみましょう。文の中より判定が厳しくなります。</div>
              {matchWords(m.en, q.answer).misses.map((x, i) => <WordDrill key={i + x.want} word={x.want} />)}
            </>}
          </div>}
          <VoiceCompare text={m.en} />
          <div className="row"><button className="btn primary wide" onClick={next}>{open.length ? "次へ" : "おわり"}</button></div>
        </> : <>
          {/* answering, or checking the answer */}
          <textarea id="quiz-input" rows={2} lang="en" placeholder={micOK ? "話した言葉がここに出ます" : "キーボードのマイクで英語を話そう"}
            value={q.answer} readOnly={q.tag === "checking" || q.listening} onChange={(e) => d({ type: "ANSWER", text: e.target.value })} />
          <MicButtons withJapanese={false} listening={q.tag === "answering" && q.listening ? "en-US" : ""} disabled={q.tag === "checking"}
            onStart={() => d({ type: "MIC_START" })} onStop={() => d({ type: "MIC_STOP" })} />
          {q.tag === "answering" && q.error && <div className="err" role="alert">{q.error}</div>}
          <div className="row">
            <button className="btn wide" disabled={q.tag === "checking"} onClick={giveUp}>わからない</button>
            <button className="btn primary wide" disabled={q.tag === "checking"} onClick={check}>{q.tag === "checking" ? "たしかめています…" : "答え合わせ"}</button>
          </div>
        </>}
      </>}
    </div>
  </>;
}
