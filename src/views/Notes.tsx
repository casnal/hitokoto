import { CATS } from "../ai";
import { CAT_TIPS } from "../content";
import { useData } from "../data-context";
import { withErr } from "../select";
import { emit, ui } from "../state";
import { MistakeCard } from "./parts";

export function NotesView() {
  const all = withErr(useData().phrases), n = ui.notes;
  if (!all.length) return <>
    <h2>まちがいノート</h2>
    <div className="notice">まだ記録がありません。会話をして「会話を終えてふり返る」を押すと、あなたの文・正しい言い方・理由がここにたまっていきます。</div>
  </>;
  const counts = CATS.map((c) => ({ c: c as string, n: all.filter((m) => m.err!.cat === c).reduce((s, m) => s + m.err!.count, 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const max = counts[0].n, focus = n.cat || counts[0].c;
  const list = all.filter((m) => !n.cat || m.err!.cat === n.cat)
    .sort(n.sort === "new" ? (a, b) => b.err!.at - a.err!.at : (a, b) => b.err!.count - a.err!.count || b.err!.at - a.err!.at);
  const setSort = (s: "new" | "many") => { n.sort = s; emit(); };
  return <>
    <h2>まちがいノート</h2>
    <div className="card">
      <h3>苦手の傾向（間違えた回数・タップでしぼりこみ）</h3>
      <div className="bars">
        {counts.map((x) => (
          <button key={x.c} className="bar-row" aria-pressed={n.cat === x.c} title={x.c + "：" + x.n + "回"} onClick={() => { n.cat = n.cat === x.c ? null : x.c; emit(); }}>
            <span>{x.c}</span>
            <span className="bar-track"><span className="bar" style={{ width: Math.max(2, Math.round((x.n / max) * 100)) + "%" }} /></span>
            <span className="bar-n">{x.n}</span>
          </button>
        ))}
      </div>
      <div className="insight"><b>{(n.cat ? "" : "いちばん多いのは") + "「" + focus + "」" + (n.cat ? "" : "です") + "　"}</b>{CAT_TIPS[focus] || ""}</div>
    </div>
    <div className="row" style={{ justifyContent: "space-between" }}>
      <h3>{(n.cat ? "「" + n.cat + "」 " : "すべて ") + list.length + "件"}</h3>
      <span className="row" style={{ gap: 6 }}>
        <button className={"btn small" + (n.sort === "new" ? " primary" : "")} aria-pressed={n.sort === "new"} onClick={() => setSort("new")}>新しい順</button>
        <button className={"btn small" + (n.sort === "many" ? " primary" : "")} aria-pressed={n.sort === "many"} onClick={() => setSort("many")}>多い順</button>
      </span>
    </div>
    {list.map((m) => <MistakeCard key={m.id} m={m} removable />)}
  </>;
}
