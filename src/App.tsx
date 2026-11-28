import { useEffect } from "react";
import { syncWakeLock, updateNow } from "./pwa";
import { micStop } from "./speech";
import { emit, openErr, store, streak, ui, useApp, withErr } from "./state";
import { NotesView } from "./views/Notes";
import { Icon } from "./views/parts";
import { RetryView } from "./views/Retry";
import { SettingsView } from "./views/Settings";
import { TalkView } from "./views/Talk";

const VIEWS = ["talk", "notes", "retry", "settings"] as const;
type View = (typeof VIEWS)[number];
const TABS: { id: View; label: string }[] = [{ id: "talk", label: "会話" }, { id: "notes", label: "ノート" }, { id: "retry", label: "言い直し" }, { id: "settings", label: "設定" }];
const viewFromHash = (): View => { const h = location.hash.slice(1) as View; return VIEWS.includes(h) ? h : "talk"; };

export function App() {
  useApp();
  useEffect(() => {
    const onHash = () => { micStop(); ui.view = viewFromHash(); emit(); window.scrollTo({ top: 0 }); };
    ui.view = viewFromHash(); emit();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { void syncWakeLock(); });

  const all = withErr(), open = openErr().length, b = ui.banner;
  return <>
    {(b.update || b.offline) && <div id="banner" className="banner" role="status">
      {b.update ? <><span>新しい版があります。</span><button onClick={updateNow}>更新する</button></>
        : <span>オフラインです。ノートは見られますが、AIとの会話と答え合わせにはネットが必要です。</span>}
    </div>}
    <div className="wrap">
      <header className="top">
        <div className="brand">
          <h1><span>ひとこと</span>英会話</h1>
          <p>話して、間違えて、ノートにためる。</p>
        </div>
        <div className="stats" aria-label="きろく">
          <div className="stat"><b id="st-streak">{streak()}</b><small>連続日数</small></div>
          <div className="stat"><b id="st-convs">{store.stats.convs || 0}</b><small>会話</small></div>
          <div className="stat"><b id="st-done">{all.filter((m) => m.mastered).length}</b><small id="st-done-lbl">克服 / {all.length}</small></div>
        </div>
      </header>
      {!ui.ready ? <main className="stack"><div className="notice">読み込んでいます…</div></main> : <>
        <main id="view-talk" className="stack" hidden={ui.view !== "talk"}><TalkView /></main>
        <main id="view-notes" className="stack" hidden={ui.view !== "notes"}>{ui.view === "notes" && <NotesView />}</main>
        <main id="view-retry" className="stack" hidden={ui.view !== "retry"}>{ui.view === "retry" && <RetryView />}</main>
        <main id="view-settings" className="stack" hidden={ui.view !== "settings"}>{ui.view === "settings" && <SettingsView />}</main>
      </>}
    </div>
    <nav className="tabs" aria-label="メニュー">
      <div className="in">
        {TABS.map((t) => (
          <a key={t.id} href={"#" + t.id} id={"tab-" + t.id} aria-current={ui.view === t.id ? "page" : undefined}>
            <Icon name={t.id} />{t.label}
            {t.id === "retry" && open > 0 && <span className="pip" id="retry-pip">{open}</span>}
          </a>
        ))}
      </div>
    </nav>
  </>;
}
