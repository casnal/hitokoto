import { useState } from "react";
import { CATEGORIES, HELPERS, LEVELS, PROFILE, PROFILE_ITEMS } from "../content";
import { useData, type Data } from "../data-context";
import { addReviewFact, addScene, deletePerson, deleteScene, makePlan, prepareScene, removeFact, saveProfileFields } from "../logic";
import { EpisodesSection, StoryPractice } from "./Episodes";
import { checkDue, levelOf, ownPhrases } from "../select";
import { micOK, say, synthOK } from "../speech";
import { emit, key, saveSettings, settings, shortDate, ui } from "../state";
import { discardSavedTalk, finishTalk, leaveTalk, resumeTalk, retryOpening, savedTalk, send, startTalk, talk } from "../talk/effects";
import { learnerSpoke, type TalkState } from "../talk/machine";
import type { Scene } from "../types";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { DeleteButton, Icon, MicButtons, MistakeCard, OwnList } from "./parts";

const profileFilled = (d: Data) => PROFILE_ITEMS.some((f) => d.profile.fields[f.k]) || d.profile.facts.length > 0;

type Chatting = Extract<TalkState, { tag: "waiting" | "speaking" | "ready" | "listening" }>;

export function TalkView() {
  const s = talk.use();
  if (s.tag === "idle") return <Start />;
  if (s.tag === "reviewing") return (
    <div className="card" role="status">
      <h2>ふり返りを作っています…</h2>
      <p className="tip">会話を読み返して、間違いをまとめています。30秒〜1分ほどかかります。このままお待ちください。</p>
    </div>
  );
  return s.tag === "reviewed" ? <Review s={s} /> : <Chat s={s} />;
}

/* ---------- start screen ---------- */
function Start() {
  const d = useData(), lv = levelOf(d.level);
  const saved = savedTalk(), hasKey = !!key.value, filled = profileFilled(d);
  const people = [...d.people].sort((a, b) => b.at - a.at);
  return <>
    {!hasKey && <div className="card">
      <h2>はじめに：APIキーを設定します</h2>
      <p className="tip">AIと話すには、Claude ConsoleのAPIキーが必要です。キーはこのスマホの中だけに保存されます。</p>
      <a className="btn primary" href="#settings" style={{ textDecoration: "none" }}>設定をひらく</a>
    </div>}
    {saved && <div className="card">
      <h3>途中の会話があります</h3>
      <div className="tip">{saved.scene}</div>
      <div className="row">
        <button className="btn primary wide" disabled={!hasKey} onClick={() => resumeTalk(saved)}>つづける</button>
        <button className="btn wide" onClick={discardSavedTalk}>捨てる</button>
      </div>
    </div>}
    {!filled && <ProfileForm />}
    {hasKey && checkDue(d.checks.length ? d.checks[d.checks.length - 1].at : null, d.stats.convs, settings.checkDays) && <div className="card">
      <h3>定点チェックの時期です</h3>
      <p className="tip">同じ6つの問いに答えて、話す力の伸びを見ます。5分ほどです。</p>
      <a className="btn" href="#progress" style={{ textDecoration: "none" }}>上達タブをひらく</a>
    </div>}
    <CourseCard />
    <ScenesSection />
    <EpisodesSection />
    <StoryPractice />
    {people.length > 0 && <div className="stack" style={{ gap: 10 }}>
      <h2>続きから話す</h2>
      <p className="tip">前に話した相手は、あなたのことを覚えています。</p>
      {people.slice(0, 5).map((x) => (
        <div className="card person" key={x.id}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <div><b>{x.name}</b><span className="tip">　{x.ja}・{x.meets}回</span></div>
            <DeleteButton title={x.name + " を消しますか？"} onConfirm={() => void deletePerson(x.id)}><div>この相手が覚えていること（{x.memory.length}件）も一緒に消えます。元には戻せません。</div></DeleteButton>
          </div>
          {x.last && <div className="tip">前回：{x.last}</div>}
          <button className="btn" disabled={!hasKey} onClick={() => void startTalk({ person: x })}>{x.name} とまた話す</button>
        </div>
      ))}
    </div>}
    <div className="stack" style={{ gap: 10 }}>
      <h2>自由に話す</h2>
      <p className="tip">会話中は間違いを指摘しません。終わってから、まとめてふり返ります。いまのレベル：{lv}（{LEVELS[lv].name}）</p>
      <div className="cat-grid">
        {CATEGORIES.map((c) => <button key={c.id} className="cat" disabled={!hasKey} onClick={() => void startTalk({ cat: c })}><b>{c.name}</b><small>{c.desc}</small></button>)}
      </div>
    </div>
    {filled && <ProfileSummary />}
    <Sheet open={ui.editProfile} onOpenChange={(o) => { ui.editProfile = o; emit(); }}>
      <SheetContent>
        <SheetTitle>あなたのこと</SheetTitle>
        <SheetDescription>すべて任意です。日本語でOK。ここに書いた内容が、会話とコースの材料になります。</SheetDescription>
        <ProfileForm sheet />
      </SheetContent>
    </Sheet>
  </>;
}

function ProfileSummary() {
  const p = useData().profile, items = PROFILE_ITEMS.filter((f) => p.fields[f.k]);
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>あなたのこと（{items.length} / {PROFILE_ITEMS.length} 項目）</h3>
        <button className="btn ghost small" onClick={() => { ui.editProfile = true; emit(); }}>見る・変える</button>
      </div>
      <p className="tip">AIはこの内容から毎回1〜2個を選んで、あなたが自分のことを英語で話す場面を作ります。項目が多いほど、話題が広がります。</p>
      {items.slice(0, 4).map((f) => <div className="me-line" key={f.k}><span>{f.label}</span>{p.fields[f.k]}</div>)}
      {items.length > 4 && <div className="tip">ほか {items.length - 4} 項目</div>}
      {p.facts.length > 0 && <div className="tip">会話や訂正から追加：{p.facts.length} 件</div>}
    </div>
  );
}

function ProfileForm({ sheet }: { sheet?: boolean }) {
  const d = useData(), p = d.profile, filled = profileFilled(d);
  const [fields, setFields] = useState<Record<string, string>>({ ...p.fields });
  const close = () => { ui.editProfile = false; emit(); };
  const submit = () => {
    void saveProfileFields(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)));
    ui.editProfile = false; emit();
  };
  return (
    <div className={sheet ? "stack" : "card"} style={sheet ? { gap: 12 } : undefined}>
      {!sheet && <>
        <h2>あなたのことを教えてください</h2>
        <p className="tip">すべて任意です。日本語でOK。書いた内容はこのスマホに保存され、会話を作るときにだけClaudeに送られます。初心者がいちばん早く話せるようになるのは「自分のこと」なので、ここが会話の材料になります。</p>
      </>}
      {PROFILE.map((sec) => <div className="stack" style={{ gap: 12 }} key={sec.sec}>
        <h3>{sec.sec}</h3>
        {sec.items.map((f) => (
          <div className="field" key={f.k}>
            <label htmlFor={"pf-" + f.k}>{f.label}</label>
            <input id={"pf-" + f.k} type="text" maxLength={f.max || 160} placeholder={f.ph} autoComplete="off" value={fields[f.k] || ""} onChange={(e) => setFields({ ...fields, [f.k]: e.target.value })} />
          </div>
        ))}
      </div>)}
      {p.facts.length > 0 && <>
        <h3>会話や訂正から追加されたこと</h3>
        {p.facts.map((x) => (
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }} key={x.id}>
            <span className="me-line"><span>{x.src === "fix" ? "訂正" : "会話"}</span>{x.text}</span>
            <button className="btn ghost small" aria-label="消す" onClick={() => void removeFact(x.id)}>消す</button>
          </div>
        ))}
      </>}
      <div className="row">
        <button className="btn primary wide" onClick={submit}>保存する</button>
        {filled && <button className="btn wide" onClick={close}>やめる</button>}
      </div>
    </div>
  );
}

function CourseCard() {
  const d = useData(), course = d.course, plan = ui.plan, hasKey = !!key.value;
  const past = d.history.length > 0 && <PastCourses />;
  if (!course) {
    if (!profileFilled(d)) return null;
    return <>
      <div className="card">
        <h2>あなた専用のコースを作る</h2>
        <p className="tip">プロフィールをもとに、10ステップの会話コースと、あなたが実際に言う文（約40個）を作ります。1分ほどかかり、ふり返り用のモデルを1回使います。</p>
        <button className="btn primary" disabled={!hasKey || plan.busy} onClick={() => void makePlan("first")}>{plan.busy ? "作っています…（1分ほど）" : "コースを作る"}</button>
        {plan.err && <div className="err" role="alert">{plan.err}</div>}
      </div>
      {past}
    </>;
  }
  const steps = course.steps, passed = steps.filter((x) => x.passed).length, done = passed === steps.length;
  const picked = steps.find((x) => x.id === plan.sel);
  const cur = picked || steps.find((x) => !x.passed) || steps[steps.length - 1];
  const mine = ownPhrases(d.phrases).filter((p) => p.stepId && steps.some((x) => x.id === p.stepId));
  const own = mine.filter((p) => p.stepId === cur.id);
  return <>
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>あなたのコース {course.n}　{passed} / {steps.length}</h3>
        <button className="btn ghost small" onClick={() => { plan.open = true; emit(); }}>すべてのステップ</button>
      </div>
      <Progress value={passed} max={steps.length} aria-label="コースの進み具合" />
      <Drawer open={plan.open} onOpenChange={(o) => { plan.open = o; emit(); }}>
        <DrawerContent>
          <DrawerTitle>コース {course.n} のステップ</DrawerTitle>
          <DrawerDescription>えらんだステップを話せます。達成済みのステップも話し直せます。</DrawerDescription>
          <div className="steps-list">
            {steps.map((x, i) => (
              <button key={x.id} className={"step" + (x.id === cur.id ? " cur" : "")} onClick={() => { plan.sel = x.id; plan.open = false; emit(); }}>
                <span className={"step-n" + (x.passed ? " done" : "")}>{x.passed ? "✓" : i + 1}</span><span>{x.title}</span>
              </button>
            ))}
          </div>
        </DrawerContent>
      </Drawer>
      {done && !picked ? <>
        {/* every step passed: say what was achieved, and offer the course that follows from it */}
        <h2>コース {course.n} を修了しました</h2>
        <div className="good-list">
          <div>{steps.length} ステップすべての目標を達成しました。</div>
          <div>このコースの文：{mine.length} 個のうち {mine.filter((p) => p.mastered).length} 個が「言える」になっています。</div>
          {mine.some((p) => !p.mastered) && <div>まだの {mine.filter((p) => !p.mastered).length} 個は、次のコースの最初のステップ（復習）に持ち越します。</div>}
        </div>
        <p className="tip">次のコースは、いまのレベル（{levelOf(d.level)}）、まちがいノートで多かった種類、会話から増えたプロフィール、登録した場面をもとに作ります。前のコースは「これまでのコース」に残り、いつでも話し直せます。</p>
        <button className="btn primary" disabled={!hasKey || plan.busy} onClick={() => void makePlan("next")}>{plan.busy ? "作っています…（1分ほど）" : "次のコースを作る"}</button>
        {plan.err && <div className="err" role="alert">{plan.err}</div>}
      </> : <>
        <div>
          <div className="tip">ステップ {steps.indexOf(cur) + 1}{cur.passed ? "（達成済み）" : ""}</div>
          <h2>{cur.title}</h2>
          <div className="goal-line">目標：{cur.goal}</div>
        </div>
        {own.length > 0 && <><h3>このステップで使う、あなたの文（先に聞いて、まねしてみよう）</h3><OwnList own={own} /></>}
        <button className="btn primary" disabled={!hasKey} onClick={() => void startTalk({ step: cur })}>このステップを話す</button>
      </>}
    </div>
    {past}
  </>;
}
/** Finished courses: any step can be talked through again. */
function PastCourses() {
  const d = useData(), plan = ui.plan, hasKey = !!key.value;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>これまでのコース（{d.history.length}）</h3>
        <button className="btn ghost small" onClick={() => { plan.past = true; emit(); }}>ひらく</button>
      </div>
      <Drawer open={plan.past} onOpenChange={(o) => { plan.past = o; emit(); }}>
        <DrawerContent>
          <DrawerTitle>これまでのコース</DrawerTitle>
          <DrawerDescription>修了したコースのステップを、もう一度話せます。</DrawerDescription>
          {[...d.history].reverse().map((c) => (
            <div className="stack" style={{ gap: 4 }} key={c.n}>
              <div className="tip">コース {c.n}{c.doneAt ? "（" + shortDate(c.doneAt) + " 修了）" : ""}</div>
              <div className="steps-list">
                {c.steps.map((x) => (
                  <button key={x.id} className="step" disabled={!hasKey} onClick={() => { plan.past = false; emit(); void startTalk({ step: x }); }}>
                    <span className={"step-n" + (x.passed ? " done" : "")}>{x.passed ? "✓" : "・"}</span><span>{x.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
function ScenesSection() {
  const sc = ui.scene, scenes = [...useData().scenes].sort((a, b) => b.at - a.at);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <h2>自分の場面</h2>
      <p className="tip">過去に困った場面や、これから必要になる場面を登録すると、その場面の練習と、そこで言う文を用意します。いくつでも登録できます。</p>
      {scenes.map((x) => <SceneCard key={x.id} sc={x} />)}
      <button className="btn" onClick={() => { sc.adding = true; emit(); }}>＋ 場面を登録する</button>
      <Drawer open={sc.adding} onOpenChange={(o) => { sc.adding = o; if (!o) sc.err = ""; emit(); }}>
        <DrawerContent>
          <DrawerTitle>場面を登録する</DrawerTitle>
          <DrawerDescription>登録すると、その場面の練習と、そこで言う文を用意します。</DrawerDescription>
          <SceneForm />
          {sc.adding && sc.err && <div className="err" role="alert">{sc.err}</div>}
        </DrawerContent>
      </Drawer>
      {!sc.adding && sc.err && <div className="err" role="alert">{sc.err}</div>}
    </div>
  );
}
function SceneCard({ sc }: { sc: Scene }) {
  const u = ui.scene, hasKey = !!key.value;
  const own = ownPhrases(useData().phrases).filter((p) => p.sceneId === sc.id), open = u.open === sc.id, busy = u.busyId === sc.id;
  return (
    <div className="card person">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
        <div><b>{sc.title}</b><span className="tip">　{sc.kind === "past" ? "困った場面" : "これからの場面"}{sc.tries ? "・" + sc.tries + "回" : ""}{sc.passed ? "・達成" : ""}</span></div>
        <DeleteButton title={"「" + sc.title + "」を消しますか？"} onConfirm={() => void deleteScene(sc.id)}><div>この場面と、まだ練習していない文が消えます。練習済みの文は「自分の文」に残ります。元には戻せません。</div></DeleteButton>
      </div>
      {sc.goal && <div><span className="goal-line" style={{ marginTop: 0 }}>目標：{sc.goal}</span></div>}
      <div className="tip">{sc.text.slice(0, open ? 800 : 60)}{!open && sc.text.length > 60 ? "…" : ""}</div>
      {open && own.length > 0 && <><h3>この場面で言う文（先に聞いて、まねしてみよう）</h3><OwnList own={own} /></>}
      <div className="row">
        {sc.ready
          ? <button className="btn primary wide" disabled={!hasKey} onClick={() => void startTalk({ scene: sc })}>この場面を話す</button>
          : <button className="btn primary wide" disabled={!hasKey || !!u.busyId} onClick={() => void prepareScene(sc)}>{busy ? "準備しています…（30秒ほど）" : "場面を準備する"}</button>}
        {sc.ready && <button className="btn wide" onClick={() => { u.open = open ? "" : sc.id; emit(); }}>{open ? "とじる" : "言う文を見る（" + own.length + "）"}</button>}
      </div>
    </div>
  );
}
function SceneForm() {
  const [kind, setKind] = useState<"past" | "future">("future");
  const [text, setText] = useState("");
  const [want, setWant] = useState("");
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="field">
        <label htmlFor="sc-kind">どちらの場面？</label>
        <select id="sc-kind" value={kind} onChange={(e) => setKind(e.target.value as "past" | "future")}>
          <option value="future">これから必要になる場面</option>
          <option value="past">過去に困った場面</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="sc-text">どんな場面？（相手・場所・何をするか。日本語でOK）</label>
        <textarea id="sc-text" rows={4} maxLength={800} value={text} onChange={(e) => setText(e.target.value)} placeholder="例：来月のカンファレンスの懇親会で、初対面の海外エンジニアと立ち話をする。自社のプロダクトを聞かれて答えられなかった。" />
      </div>
      <div className="field">
        <label htmlFor="sc-want">言いたいこと・言えなかったこと（任意）</label>
        <textarea id="sc-want" rows={3} maxLength={600} value={want} onChange={(e) => setWant(e.target.value)} placeholder="例：うちは物流会社向けのSaaSを作っている、と言いたい。相手の会社のことも聞き返したい。" />
      </div>
      <div className="row">
        <button className="btn primary wide" onClick={() => void addScene(kind, text, want)}>登録して準備する</button>
        <button className="btn wide" onClick={() => { ui.scene.adding = false; ui.scene.err = ""; emit(); }}>やめる</button>
      </div>
    </div>
  );
}

/* ---------- conversation ---------- */
function Chat({ s }: { s: Chatting }) {
  const t = s.ctx, d = talk.dispatch;
  const busy = s.tag === "waiting", draft = s.draft, hints = s.tag !== "waiting" && s.hints;
  const error = s.tag === "ready" ? s.error : "", listening = s.tag === "listening" ? s.lang : "";
  const last = t.items[t.items.length - 1];
  return <>
    <div className="scene">
      <b>場面{t.partner && t.partner.name ? "　相手：" + t.partner.name + "（" + t.partner.ja + "）" : ""}</b>
      <div>{t.scene || "場面を考えています…"}</div>
      {t.goal && <div><b>{t.done ? "目標達成：" : "目標："}</b>{t.goal}</div>}
    </div>
    <div className="settings">
      <label><input type="checkbox" id="opt-autoplay" checked={settings.autoplay} onChange={(e) => { settings.autoplay = e.target.checked; saveSettings(); }} />返事を自動で読み上げ</label>
      <label><input type="checkbox" id="opt-showja" checked={settings.showJa} onChange={(e) => { settings.showJa = e.target.checked; saveSettings(); }} />訳を最初から表示</label>
    </div>
    <div className="log" aria-live="polite">
      {t.items.map((it, i) => it.who === "ai" ? (
        <div className="msg ai" key={i}><div className="bubble">
          <div className="en-line" lang="en">{it.en}</div>
          {it.showJa && <div className="ja-line">{it.ja}</div>}
          <div className="mini">
            {synthOK && <><button onClick={() => say(it.en || "")}><Icon name="speaker" />聞く</button><button onClick={() => say(it.en || "", { slow: true })}><Icon name="slow" />ゆっくり</button></>}
            {!it.showJa && <button onClick={() => d({ type: "SHOW_JA", index: i })}><Icon name="eye" />訳を見る</button>}
          </div>
        </div></div>
      ) : <div className="msg me" key={i}><div className="bubble">{it.text}</div></div>)}
      {busy && <div className="msg ai"><div className="bubble thinking">考えています…</div></div>}
    </div>
    {last && last.who === "ai" && !busy && last.hints && last.hints.length > 0 && <>
      <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => d({ type: "HINTS" })}>返事が出てこない → ヒントを見る</button>
      <Drawer open={hints} onOpenChange={(o) => { if (!o) d({ type: "HINTS_CLOSE" }); }}>
        <DrawerContent>
          <DrawerTitle>こう返せます</DrawerTitle>
          <DrawerDescription>タップで聞いて、まねして言ってみましょう。とじてから、マイクで話します。</DrawerDescription>
          <div className="hints">
            {last.hints.map((h, i) => <button className="hint" key={i} onClick={() => say(h.en)}><span className="en" lang="en">{h.en}</span><small>{h.ja}</small></button>)}
          </div>
        </DrawerContent>
      </Drawer>
    </>}
    {error && <div className="err" role="alert">{error}</div>}
    {!t.items.length && !busy && <button className="btn primary" onClick={retryOpening}>もう一度はじめる</button>}
    {learnerSpoke(t) && <button className={"btn" + (t.done ? " primary" : "")} disabled={busy} onClick={finishTalk}>{t.done ? "目標達成！ 会話を終えてふり返る" : "会話を終えてふり返る"}</button>}
    <div className="composer">
      <div className="helpers" aria-label="聞き返しのひとこと">
        {HELPERS.map((h) => <button key={h} disabled={busy || !t.items.length} onClick={() => send(h)}>{h}</button>)}
      </div>
      <div className="compose-row">
        <textarea id="talk-input" rows={1} value={draft} readOnly={busy || !!listening} placeholder={micOK ? "話した言葉がここに出ます（直すこともできます）" : "キーボードのマイクで英語を話そう"}
          onChange={(e) => d({ type: "DRAFT", text: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
        <button className="icon-btn primary" aria-label="送る" disabled={busy} onClick={() => send(draft)}><Icon name="send" /></button>
      </div>
      <MicButtons listening={listening} disabled={busy} onStart={(lang) => d({ type: "MIC_START", lang })} onStop={() => d({ type: "MIC_STOP" })} />
      {!micOK && <div className="tip" style={{ fontSize: ".75rem" }}>このブラウザでは音声認識が使えません。AndroidのChromeで開くか、キーボードのマイクを使ってください。</div>}
    </div>
    <button className="btn ghost small" style={{ alignSelf: "center" }} onClick={leaveTalk}>ふり返らずにやめる</button>
  </>;
}

/* ---------- review ---------- */
function Review({ s }: { s: Extract<TalkState, { tag: "reviewed" }> }) {
  const r = s.result, t = s.ctx, d = useData();
  const phraseById = (id: string) => d.phrases.find((p) => p.id === id);
  const person = r.person ? d.people.find((x) => x.id === r.person) : undefined;
  const notes: string[] = [];
  if (r.step && r.step.courseDone) notes.push("「" + r.step.title + "」を達成し、コースのすべてのステップを終えました。会話タブで次のコースを作れます。");
  else if (r.step) notes.push(r.step.passed ? "コースの「" + r.step.title + "」を達成しました。次のステップに進めます。" : "コースの「" + r.step.title + "」は、目標まであと少し。もう一度話してみましょう。");
  if (r.scene) notes.push(r.scene.passed ? "「" + r.scene.title + "」の目標を達成しました。何度でも話せます。" : "「" + r.scene.title + "」は、目標まであと少し。もう一度話してみましょう。");
  if (r.level && r.level.to > r.level.from) notes.push("レベルが " + r.level.from + " → " + r.level.to + " に上がりました。次から相手の話が少し長くなります。");
  else if (r.level && r.level.to < r.level.from) notes.push("次の会話は、相手がもう少しやさしく話します（レベル " + r.level.from + " → " + r.level.to + "）。");
  else if (r.level && r.level.almost) notes.push("この調子でもう1回話せたら、レベルが上がります。");
  if (person) notes.push(person.name + " とは「続きから話す」でまた会えます。");
  (r.stories || []).forEach((x) => notes.push(x.status === "told" ? "話のネタ「" + x.title + "」を話せました。" : "話のネタ「" + x.title + "」は途中まで話せました。次は最後まで話してみましょう。"));
  const ms = r.ids.map(phraseById).filter((m) => !!m && !!m.err);
  return <>
    <div className="stack" style={{ gap: 6 }}><h2>ふり返り</h2><div className="tip">{t.scene}</div></div>
    {r.summary && <p>{r.summary}</p>}
    {notes.length > 0 && <div className="insight">{notes.map((x, i) => <div key={i}>{x}</div>)}</div>}
    {r.good.length > 0 && <div className="good-list"><h3>よかったところ</h3>{r.good.map((g, i) => <div key={i}>{g}</div>)}</div>}
    {r.retries.length > 0 && <div className="card">
      <h3>練習中の文を、会話で使えたか</h3>
      {r.retries.map((x) => { const m = phraseById(x.id); return m ? <div className="me-line" key={x.id}><span>{x.ok ? (m.mastered ? "身についた" : "言えた") : "もう一度"}</span>{m.en}</div> : null; })}
    </div>}
    {r.facts.length > 0 && <div className="card">
      <h3>会話から分かったあなたのこと</h3>
      <p className="tip">追加すると、次からの会話の話題になります。</p>
      {r.facts.map((f) => (
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }} key={f}>
          <span className="me-line">{f}</span>
          {d.profile.facts.some((x) => x.text === f) ? <span className="tag done">追加済み</span> : <button className="btn small" onClick={() => void addReviewFact(f)}>追加</button>}
        </div>
      ))}
    </div>}
    <h3>{ms.length ? "今回の間違い " + ms.length + "件（ノートに記録しました）" : "今回の間違い"}</h3>
    {ms.length ? ms.map((m) => <MistakeCard key={m!.id} m={m!} />) : <div className="notice">直すところは見つかりませんでした。この調子です。</div>}
    <div className="row">
      {ms.length > 0 && <a className="btn wide" href="#retry" style={{ textDecoration: "none" }}>言い直しをする</a>}
      <button className="btn primary wide" onClick={leaveTalk}>もう一度会話する</button>
    </div>
  </>;
}
