// 話のネタ: stories from the learner's own life, kept and practised until they can tell them in English.
import { useRef, useState } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { useData } from "../data-context";
import { addEpisode, addReviewFact, deleteEpisode, prepareEpisode } from "../logic";
import { ownPhrases } from "../select";
import { listen, micOK, micStop, say, synthOK } from "../speech";
import { emit, key, ui } from "../state";
import { checkRetell, story } from "../story/effects";
import type { Episode } from "../types";
import { DeleteButton, Icon, MicButtons, OwnList, Spk } from "./parts";

const sentencesOf = (phrases: ReturnType<typeof useData>["phrases"], id: string) => ownPhrases(phrases).filter((p) => p.episodeId === id).sort((a, b) => a.at - b.at);

export function EpisodesSection() {
  const d = useData(), u = ui.episode, list = [...d.episodes].sort((a, b) => b.at - a.at);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <h2>話のネタ</h2>
      <p className="tip">使う場面は決まっていなくても、英語で話したいと思った自分の話を日本語で残しておくと、英語で話せる持ちネタにします。会話の相手が、話すきっかけを作ります。</p>
      {list.map((e) => <EpisodeCard key={e.id} ep={e} />)}
      <button className="btn" onClick={() => { u.adding = true; emit(); }}>＋ 話を登録する</button>
      <Drawer open={u.adding} onOpenChange={(o) => { u.adding = o; if (!o) u.err = ""; emit(); }}>
        <DrawerContent>
          <DrawerTitle>話を登録する</DrawerTitle>
          <DrawerDescription>思いついたままの日本語でかまいません。いつ、どこで、何があって、どう思ったか、が入っていると話にしやすくなります。</DrawerDescription>
          <EpisodeForm />
          {u.adding && u.err && <div className="err" role="alert">{u.err}</div>}
        </DrawerContent>
      </Drawer>
      {!u.adding && u.err && <div className="err" role="alert">{u.err}</div>}
    </div>
  );
}

function EpisodeForm() {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState("");
  const base = useRef("");
  const toggle = () => {
    if (on) { micStop(); return; }
    base.current = text; setMsg(""); setOn(true);
    listen("ja-JP", text, (t) => setText(t), (error) => { setOn(false); setMsg(error); });
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="field">
        <label htmlFor="ep-text">どんな話？（日本語でOK）</label>
        <textarea id="ep-text" rows={6} maxLength={1200} value={text} readOnly={on} onChange={(e) => setText(e.target.value)}
          placeholder="例：先月、家族で台北に行った。初日に夜市で迷子になったけど、屋台のおばさんが日本語で道を教えてくれて助かった。" />
      </div>
      {micOK && <button className={"mic ja" + (on ? " on" : "")} style={{ alignSelf: "flex-start" }} onClick={toggle}>{on ? "止める" : "日本語で話して入力"}</button>}
      {msg && <div className="err">{msg}</div>}
      <div className="row">
        <button className="btn primary wide" disabled={on} onClick={() => void addEpisode(text)}>登録して準備する</button>
        <button className="btn wide" onClick={() => { micStop(); ui.episode.adding = false; ui.episode.err = ""; emit(); }}>やめる</button>
      </div>
    </div>
  );
}

function EpisodeCard({ ep }: { ep: Episode }) {
  const d = useData(), u = ui.episode, hasKey = !!key.value;
  const own = sentencesOf(d.phrases, ep.id), open = u.open === ep.id, busy = u.busyId === ep.id;
  const facts = u.facts && u.facts.id === ep.id ? u.facts.list.filter((f) => !d.profile.facts.some((x) => x.text === f)) : [];
  return (
    <div className="card person">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
        <div><b>{ep.title}</b><span className="tip">　練習 {ep.retells}回・会話で {ep.told}回</span></div>
        <DeleteButton title={"「" + ep.title + "」を消しますか？"} onConfirm={() => void deleteEpisode(ep.id)}><div>この話と、まだ練習していない文が消えます。練習済みの文は「自分の文」に残ります。元には戻せません。</div></DeleteButton>
      </div>
      {ep.tags.length > 0 && <div className="row" style={{ gap: 6 }}>{ep.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>}
      {ep.ready ? <div className="correct" lang="en" style={{ fontSize: "1.1rem" }}><span>{ep.oneLine.en}</span><Spk text={ep.oneLine.en} /></div>
        : <div className="tip">{ep.text.slice(0, 80)}{ep.text.length > 80 ? "…" : ""}</div>}
      {ep.ready && <div className="tip">{ep.oneLine.ja}</div>}
      {facts.length > 0 && <div className="insight">
        <div>この話からわかった、あなたのこと。プロフィールに追加すると、ほかの会話の話題にもなります。</div>
        {facts.map((f) => <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }} key={f}><span className="me-line">{f}</span><button className="btn small" onClick={() => void addReviewFact(f)}>追加</button></div>)}
      </div>}
      {open && own.length > 0 && <><h3>話の文（先に聞いて、まねしてみよう）</h3><OwnList own={own} /></>}
      <div className="row">
        {ep.ready
          ? <button className="btn primary wide" disabled={!hasKey} onClick={() => story.dispatch({ type: "OPEN", id: ep.id })}>練習する</button>
          : <button className="btn primary wide" disabled={!hasKey || !!u.busyId} onClick={() => void prepareEpisode(ep)}>{busy ? "準備しています…（30秒ほど）" : "話を準備する"}</button>}
        {ep.ready && <button className="btn wide" onClick={() => { u.open = open ? "" : ep.id; emit(); }}>{open ? "とじる" : "文を見る（" + own.length + "）"}</button>}
      </div>
      {open && ep.ready && <button className="btn ghost small" style={{ alignSelf: "flex-start" }} disabled={!hasKey || !!u.busyId} onClick={() => void prepareEpisode(ep)}>{busy ? "作り直しています…" : "いまのレベルで作り直す"}</button>}
    </div>
  );
}

/** The practice panel: listen and copy, retell from keywords, retell from nothing. */
export function StoryPractice() {
  const s = story.use(), d = useData();
  const ep = s.tag === "closed" ? undefined : d.episodes.find((x) => x.id === s.id);
  const sents = ep ? sentencesOf(d.phrases, ep.id) : [];
  const dispatch = story.dispatch;
  return (
    <Drawer open={s.tag !== "closed" && !!ep} onOpenChange={(o) => { if (!o) dispatch({ type: "CLOSE" }); }}>
      <DrawerContent>
        {ep && s.tag !== "closed" && <>
          <DrawerTitle>{ep.title}</DrawerTitle>
          <div className="seg" role="group" aria-label="練習の段階">
            {([["listen", "聞いてまねる"], ["cue", "キーワードで"], ["free", "何も見ずに"]] as const).map(([k, label]) => {
              const cur = s.tag === "listen" ? "listen" : s.stage;
              return <button key={k} aria-pressed={cur === k} onClick={() => dispatch({ type: "STAGE", stage: k })}>{label}</button>;
            })}
          </div>
          {s.tag === "listen" ? <>
            <DrawerDescription>1文ずつ聞いて、まねして言ってみましょう。最後に通して聞くと、話の流れがつかめます。</DrawerDescription>
            {synthOK && <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => say(sents.map((p) => p.en).join(" "))}><Icon name="speaker" />通して聞く</button>}
            <div className="own-list">{sents.map((p) => <div className="own" key={p.id}><div className="correct" lang="en"><span>{p.en}</span><Spk text={p.en} /></div><div className="tip">{p.ja}</div></div>)}</div>
            {ep.questions.length > 0 && <>
              <h3>聞かれそうな質問</h3>
              {ep.questions.map((q, i) => <div className="stack" style={{ gap: 2 }} key={i}>
                <div className="en-line" lang="en" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{q.q}<Spk text={q.q} /></div>
                <div className="tip">{q.qJa}</div>
                <div className="correct" lang="en" style={{ fontSize: "1rem" }}><span>{q.a}</span><Spk text={q.a} /></div>
                <div className="tip">{q.aJa}</div>
              </div>)}
            </>}
            <button className="btn primary" onClick={() => dispatch({ type: "STAGE", stage: "cue" })}>次へ：キーワードで話す</button>
          </> : <>
            <DrawerDescription>{s.stage === "cue" ? "キーワードを順にたどって、自分の言葉で話してみましょう。お手本どおりでなくてかまいません。" : "何も見ずに、相手に話すつもりで話してみましょう。"}</DrawerDescription>
            {s.stage === "cue" && <div className="row" style={{ gap: 6 }}>{ep.keywords.map((k, i) => <span className="tag" key={i} lang="en" style={{ fontSize: ".95rem", padding: "3px 12px" }}>{k}</span>)}</div>}
            {s.tag === "judged" ? <>
              <div className="said">{s.answer}</div>
              <div className={s.conveyed ? "good-list" : "insight"}>
                <b>{s.conveyed ? "話が伝わりました" : "もう少しで伝わります"}</b>
                {s.note && <div>{s.note}</div>}
              </div>
              {s.got.length > 0 && <><h3>伝わったこと</h3><ul className="cando">{s.got.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
              {s.missing.length > 0 && <><h3>伝わらなかったこと</h3><ul className="cando">{s.missing.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
              <h3>お手本</h3>
              <div className="own-list">{sents.map((p) => <div className="correct" lang="en" style={{ fontSize: "1rem" }} key={p.id}><span>{p.en}</span><Spk text={p.en} /></div>)}</div>
              <div className="row">
                {s.stage === "cue" ? <button className="btn primary wide" onClick={() => dispatch({ type: "STAGE", stage: "free" })}>次へ：何も見ずに話す</button>
                  : <button className="btn primary wide" onClick={() => dispatch({ type: "STAGE", stage: "free" })}>もう一度話す</button>}
                <button className="btn wide" onClick={() => dispatch({ type: "CLOSE" })}>とじる</button>
              </div>
            </> : <>
              <textarea id="story-input" rows={4} lang="en" value={s.answer} readOnly={s.tag === "judging" || (s.tag === "telling" && s.listening)}
                placeholder={micOK ? "話した言葉がここに出ます" : "英語で入力"} onChange={(e) => dispatch({ type: "ANSWER", text: e.target.value })} />
              <MicButtons withJapanese={false} listening={s.tag === "telling" && s.listening ? "en-US" : ""} disabled={s.tag === "judging"}
                onStart={() => dispatch({ type: "MIC_START" })} onStop={() => dispatch({ type: "MIC_STOP" })} />
              {s.tag === "telling" && s.error && <div className="err" role="alert">{s.error}</div>}
              <button className="btn primary" disabled={s.tag === "judging" || (s.tag === "telling" && (s.listening || !s.answer.trim()))} onClick={checkRetell}>{s.tag === "judging" ? "たしかめています…" : "伝わったかたしかめる"}</button>
            </>}
          </>}
        </>}
      </DrawerContent>
    </Drawer>
  );
}
