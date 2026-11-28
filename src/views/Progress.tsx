import { Progress } from "@/components/ui/progress";
import { beginCheck, check, closeCheck, retryScoring, submitAnswer } from "../check/effects";
import type { CheckState } from "../check/machine";
import { CHECK_TASKS } from "../content";
import { useData } from "../data-context";
import { analyseSounds, deleteCheck } from "../logic";
import { checkDue, heardRate } from "../select";
import { micOK, say, synthOK } from "../speech";
import { key, settings, shortDate, ui } from "../state";
import type { Check, Heard, TalkLog } from "../types";
import { Confirm, DeleteButton, Icon, MicButtons, Spk } from "./parts";

export function ProgressView() {
  const c = check.use();
  return c.tag === "off" ? <Overview /> : <CheckFlow s={c} />;
}

/* ---------- charts ---------- */
/** A small line of a value over time, newest at the right, with the last point marked. Needs at least two points. */
function Spark({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <svg className="spark" role="img" aria-label={label + "：まだ推移を出せるだけの記録がありません"} />;
  const W = 96, H = 36, pad = 5, min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const x = (i: number) => pad + (i / (values.length - 1)) * (W - 2 * pad), y = (v: number) => H - pad - ((v - min) / span) * (H - 2 * pad);
  const last = values.length - 1;
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}の推移：${values.length}回、最初 ${fmt(values[0])}、最新 ${fmt(values[last])}`}>
      <path d={values.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join(" ")} />
      <circle cx={x(last)} cy={y(values[last])} r="3.5" />
    </svg>
  );
}
const fmt = (n: number) => (Math.abs(n) >= 10 ? n.toFixed(0) : n.toFixed(1));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** One measure from the conversation log: the recent average, how it compares with the start, and its line. */
function Metric({ label, values, unit, better }: { label: string; values: number[]; unit: string; better: "up" | "down" }) {
  const recent = avg(values.slice(-3)), first = avg(values.slice(0, 3)), diff = recent - first;
  const enough = values.length >= 6 && Math.abs(diff) >= 0.05 * Math.max(1, Math.abs(first));
  const trend = !enough ? "" : (diff > 0) === (better === "up") ? "はじめより良い" : "はじめより下";
  return (
    <div className="metric">
      <div><div className="lbl">{label}</div><div className="val">{fmt(recent)}{unit}{trend && <small>{trend}</small>}</div></div>
      <Spark values={values} label={label} />
    </div>
  );
}

/* ---------- overview ---------- */
function Overview() {
  const d = useData(), last = d.checks[d.checks.length - 1];
  const due = checkDue(last ? last.at : null, d.stats.convs, settings.checkDays);
  return <>
    <h2>上達</h2>
    <div className="card">
      <h3>定点チェック</h3>
      {due && <div className="insight">{last ? "前回から" + Math.round((Date.now() - last.at) / 86400000) + "日たちました。" : ""}定点チェックの時期です。</div>}
      {last ? <CheckResult c={last} /> : <p className="tip">毎回同じ6つの問いに、ヒントなしで答えます。AIが同じ基準で採点するので、月ごとに比べられます。5分ほどです。</p>}
      <button className="btn primary" disabled={!key.value} onClick={beginCheck}>{last ? "もう一度受ける（約5分）" : "定点チェックをはじめる（約5分）"}</button>
      {d.checks.length > 1 && <CheckHistory checks={d.checks} />}
      <p className="tip">AIの採点は毎回少し揺れます。1回ごとの上下ではなく、数回の流れで見てください。CEFRは試験の結果ではなく目安です。</p>
    </div>
    <TalkStats talks={d.talks} />
    <Pronunciation heard={d.heard} />
  </>;
}

function CheckResult({ c }: { c: Check }) {
  const rows: [string, number][] = [["伝わるか", c.convey], ["文の組み立て", c.grammar], ["語彙", c.vocab]];
  return <>
    <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
      <div><div className="tip">{shortDate(c.at)} の結果・CEFRの目安</div><div className="cefr">{c.cefr}</div></div>
      <div className="tip" style={{ textAlign: "right" }}>{c.words} 語・英語で答えた {c.english} / {c.answers.length}{c.heardRate != null ? "・通じた率 " + Math.round(c.heardRate * 100) + "%" : ""}</div>
    </div>
    {rows.map(([label, n]) => <div className="score" key={label}><span>{label}</span><Progress value={n} max={5} aria-label={label} /><b>{n} / 5</b></div>)}
    {c.summary && <p>{c.summary}</p>}
    {c.can.length > 0 && <><h3>できていること</h3><ul className="cando">{c.can.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
    {c.next.length > 0 && <><h3>次にできるようになること</h3><ul className="cando">{c.next.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
  </>;
}
function CheckHistory({ checks }: { checks: Check[] }) {
  return <>
    <h3>これまでの結果</h3>
    <div className="metric"><div><div className="lbl">3つの点数の合計（15点満点）</div><div className="val">{checks[checks.length - 1].convey + checks[checks.length - 1].grammar + checks[checks.length - 1].vocab}</div></div>
      <Spark values={checks.map((c) => c.convey + c.grammar + c.vocab)} label="定点チェックの合計点" /></div>
    {[...checks].reverse().map((c) => (
      <div className="kv" key={c.id}>
        <span>{shortDate(c.at)}　{c.cefr}　伝 {c.convey}・文 {c.grammar}・語 {c.vocab}</span>
        <DeleteButton title="この結果を消しますか？" onConfirm={() => void deleteCheck(c.id)}><div>{shortDate(c.at)} の定点チェックの結果を消します。元には戻せません。</div></DeleteButton>
      </div>
    ))}
  </>;
}

function TalkStats({ talks }: { talks: TalkLog[] }) {
  const ts = talks.filter((t) => t.turns > 0).slice(-30);
  return (
    <div className="card">
      <h3>ふだんの会話（直近{ts.length || ""}回・数値は最近3回の平均）</h3>
      {ts.length === 0 ? <p className="tip">会話をしてふり返ると、ここに記録がたまります。語数、英語で言えた割合、間違い、ヒント、返事までの時間の推移が見られます。</p> : <>
        <Metric label="1回の発話あたりの語数" unit=" 語" better="up" values={ts.map((t) => t.words / t.turns)} />
        <Metric label="英語で言えた割合" unit="%" better="up" values={ts.map((t) => (t.english / t.turns) * 100)} />
        <Metric label="発話あたりの間違い" unit=" 件" better="down" values={ts.map((t) => t.mistakes / t.turns)} />
        <Metric label="発話あたりのヒント" unit=" 回" better="down" values={ts.map((t) => t.hints / t.turns)} />
        {ts.some((t) => t.ms > 0) && <Metric label="返事までの時間" unit=" 秒" better="down" values={ts.filter((t) => t.ms > 0).map((t) => t.ms / 1000)} />}
        <p className="tip">会話の相手はレベルに合わせて難しくなるので、間違いやヒントは横ばいでも伸びていることがあります。語数と英語で言えた割合を主に見てください。</p>
      </>}
    </div>
  );
}

function Pronunciation({ heard }: { heard: Heard[] }) {
  const d = useData(), report = d.sounds, u = ui.sounds;
  const byDay = new Map<string, Heard[]>();
  heard.forEach((h) => { const k = new Date(h.at).toDateString(); byDay.set(k, [...(byDay.get(k) || []), h]); });
  const rates = [...byDay.values()].map((xs) => (heardRate(xs) || 0) * 100);
  const all = heardRate(heard.slice(-60));
  const counts = new Map<string, number>();
  heard.forEach((h) => h.misses.forEach((m) => { if (m.want) counts.set(m.want, (counts.get(m.want) || 0) + 1); }));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8), missTotal = [...counts.values()].reduce((a, b) => a + b, 0);
  return (
    <div className="card">
      <h3>通じる発音か</h3>
      {heard.length === 0 ? <p className="tip">言い直しで、マイクを使って答えると記録されます。お手本の文と、マイクが聞き取った文を単語ごとに比べ、通じた割合を出します。</p> : <>
        <div className="metric">
          <div><div className="lbl">通じた率（声で言った単語のうち、正しく聞き取られた割合・直近）</div><div className="val">{all == null ? "—" : Math.round(all * 100) + "%"}</div></div>
          <Spark values={rates} label="通じた率" />
        </div>
        {top.length > 0 && <>
          <h3>通じにくかった単語</h3>
          {top.map(([w, n]) => <div className="kv" key={w}><span lang="en" style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>{w}<Spk text={w} /></span><b>{n} 回</b></div>)}
        </>}
        {report && report.sounds.length > 0 && <>
          <h3>通じにくい音（{shortDate(report.at)} の分析）</h3>
          {report.sounds.map((s, i) => (
            <div className="stack" style={{ gap: 6 }} key={i}>
              <div style={{ fontSize: "1.15rem" }}>{s.label}</div>
              <div className="tip" lang="en">{s.examples.join("　")}</div>
              <div>{s.tip}</div>
              {s.drill.map((x, j) => <div className="own" key={j}><div className="correct" lang="en"><span>{x.en}</span><Spk text={x.en} /></div><div className="tip">{x.ja}</div></div>)}
            </div>
          ))}
        </>}
        {report && report.sounds.length === 0 && <p className="tip">{shortDate(report.at)} の分析では、はっきりした傾向は見つかりませんでした。</p>}
        <button className="btn" disabled={!key.value || u.busy || missTotal < 5} onClick={() => void analyseSounds()}>{u.busy ? "分析しています…" : "通じにくい音を分析する"}</button>
        {missTotal < 5 && <p className="tip">通じなかった単語が5つたまると分析できます（いま {missTotal}）。</p>}
        {u.err && <div className="err" role="alert">{u.err}</div>}
      </>}
      <p className="tip">判定には音声認識を使っています。人の聞き手とは違うので、目安として見てください。</p>
    </div>
  );
}

/* ---------- taking the check ---------- */
function CheckFlow({ s }: { s: Exclude<CheckState, { tag: "off" }> }) {
  const d = useData(), dispatch = check.dispatch;
  if (s.tag === "scoring") return (
    <div className="card" role="status"><h2>採点しています…</h2><p className="tip">6つの答えを同じ基準で採点しています。30秒〜1分ほどかかります。</p></div>
  );
  if (s.tag === "failed") return (
    <div className="card">
      <h2>採点できませんでした</h2>
      <div className="err" role="alert">{s.error}</div>
      <p className="tip">答えは残っています。もう一度採点できます。</p>
      <div className="row"><button className="btn primary wide" onClick={retryScoring}>もう一度採点する</button><button className="btn wide" onClick={closeCheck}>やめる</button></div>
    </div>
  );
  if (s.tag === "done") {
    const c = d.checks.find((x) => x.id === s.id);
    return <>
      <h2>定点チェックの結果</h2>
      {c && <div className="card">
        <CheckResult c={c} />
        <h3>問いごとのメモ</h3>
        {CHECK_TASKS.map((t, i) => <div className="stack" style={{ gap: 2 }} key={t.id}>
          <div className="tip" lang="en">{t.en}</div>
          <div className="said">{c.answers[i] && c.answers[i].text ? c.answers[i].text : "（答えなし）"}</div>
          {c.notes[i] && <div className="reason">{c.notes[i]}</div>}
        </div>)}
      </div>}
      <button className="btn primary" onClick={closeCheck}>とじる</button>
    </>;
  }
  const t = CHECK_TASKS[s.i], lastOne = s.i + 1 === s.n;
  return <>
    <div className="row" style={{ justifyContent: "space-between" }}>
      <h2>定点チェック {s.i + 1} / {s.n}</h2>
      <Confirm title="定点チェックをやめますか？" action="やめる" onConfirm={closeCheck} trigger={<button className="btn ghost small">中断する</button>}><div>ここまでの答えは残りません。</div></Confirm>
    </div>
    <Progress value={s.i} max={s.n} aria-label="定点チェックの進み具合" />
    <div className="card">
      <div className="prompt-ja learn">{t.ja}</div>
      <div className="en-line" lang="en">{t.en}</div>
      {synthOK && <div className="mini"><button onClick={() => say(t.en)}><Icon name="speaker" />もう一度聞く</button><button onClick={() => say(t.en, { slow: true })}><Icon name="slow" />ゆっくり</button></div>}
      <textarea id="check-input" rows={3} lang="en" value={s.draft} readOnly={s.listening} placeholder={micOK ? "話した言葉がここに出ます" : "英語で答えを入力"} onChange={(e) => dispatch({ type: "DRAFT", text: e.target.value })} />
      <MicButtons withJapanese={false} listening={s.listening ? "en-US" : ""} onStart={() => dispatch({ type: "MIC_START" })} onStop={() => dispatch({ type: "MIC_STOP" })} />
      {s.error && <div className="err" role="alert">{s.error}</div>}
      <div className="row">
        <button className="btn wide" disabled={s.listening} onClick={() => { dispatch({ type: "DRAFT", text: "" }); submitAnswer(); }}>とばす</button>
        <button className="btn primary wide" disabled={s.listening || !s.draft.trim()} onClick={submitAnswer}>{lastOne ? "採点する" : "次へ"}</button>
      </div>
      <p className="tip">ヒントもお手本もありません。いまの力でそのまま答えてください。言えなければ、とばして大丈夫です。</p>
    </div>
  </>;
}
