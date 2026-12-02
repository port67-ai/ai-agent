"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, FolderKanban, LayoutDashboard, LogOut, Menu, ShieldCheck, Clapperboard, Bot, Users, PenLine } from "lucide-react";
import type { Principal } from "@/lib/factory/model";
import { AccountLogin } from "./AccountLogin";
import { CustomerAccounts } from "./CustomerAccounts";
import { Projects } from "./Projects";
import { VideoSteps, type VideoSection } from "./VideoSteps";
import { WorkflowOverview, type WorkflowSelection } from "./WorkflowOverview";
import { Field } from "./shared";
import { api } from "./workspace-api";
import AiAgents from "./AiAgents";
import AdminCosts from "./AdminCosts";
import Team from "./Team";
import SkillWriter from "./SkillWriter";

// Video workspace shell (CHG-0103, FAC-VWS-001 and 002): producers and admins only, three sidebar entries, more added one at a time.
// The previous portal tabs stay in the repository, parked and unreachable from here.
type Tab = "overview" | "customers" | "projects" | "video-references" | "video-script" | "video-sheets" | "video-prompts" | "agents" | "admin" | "team" | "skillwriter";
const NAV: { id: Tab; label: string; icon: typeof Building2 }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "customers", label: "Customer account", icon: Building2 },
  { id: "projects", label: "Projects", icon: FolderKanban },
];
const ADMIN_NAV: { id: Tab; label: string; icon: typeof Building2 }[] = [
  { id: "agents", label: "AI Agents", icon: Bot },
  { id: "admin", label: "Model Costs", icon: ShieldCheck },
  { id: "team", label: "Team access", icon: Users },
  { id: "skillwriter", label: "Skill writer", icon: PenLine },
];
/** Video steps: a group in the sidebar with its four sections underneath. */
const VIDEO_NAV: { id: Tab; label: string }[] = [
  // CHG-0146: project assets come before scripting, so the script is written about the real assets.
  { id: "video-references", label: "References" }, { id: "video-sheets", label: "Project assets" },
  { id: "video-script", label: "Scripting" }, { id: "video-prompts", label: "Video generation" },
];

export function Placeholder({ title, children }: { title: string; children: string }) {
  return (
    <div className="w-page">
      <header className="f-page-header"><h1>{title}</h1></header>
      <div className="w-placeholder">{children}</div>
    </div>
  );
}

/** Who may use the workspace: producers and admins. Customers and the synthetic demo are turned away. */
export const isStaff = (p: Principal | null): p is Principal => !!p && p.role === "operator" && !p.demo;

export const isOwnerAdmin = (p: Principal) => isStaff(p) && !!p.admin && p.identity === "firebase";

export function Shell({ principal, tab, setTab, onSignOut, children }: { principal: Principal; tab: Tab; setTab: (t: Tab) => void; onSignOut: () => void; children: React.ReactNode }) {
  const [mobile, setMobile] = useState(false);
  const ownerAdmin = isOwnerAdmin(principal);
  const label = ADMIN_NAV.find(n => n.id === tab)?.label || NAV.find((n) => n.id === tab)?.label || (VIDEO_NAV.some((n) => n.id === tab) ? `Video steps / ${VIDEO_NAV.find((n) => n.id === tab)!.label}` : "");
  return (
    <div className="f-shell">
      <aside className={"f-sidebar " + (mobile ? "open" : "")}>
        <Link className="f-wordmark" href="/">PORT67<span> / VIDEO</span></Link>
        <div className="f-workspace-label">CREATIVE WORKSPACE</div>
        <nav aria-label="Workspace navigation">
          {NAV.map(({ id, label: text, icon: Icon }) => (
            <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => { setTab(id); setMobile(false); }}><Icon size={18} /><span>{text}</span></button>
          ))}
          <div className="w-navgroup"><Clapperboard size={18} aria-hidden="true" /> Video steps</div>
          {VIDEO_NAV.map(({ id, label: text }) => (
            <button key={id} type="button" className={"w-navsub " + (tab === id ? "active" : "")} onClick={() => { setTab(id); setMobile(false); }} aria-label={id==="video-sheets"?"Project assets — Characters, locations and props":text}><span>{text}</span></button>
          ))}
        </nav>
        {ownerAdmin && (
          <>
            <div className="f-workspace-label">ADMIN</div>
            <nav aria-label="Admin">
              {ADMIN_NAV.map(({id,label,icon:Icon}) => <button key={id} type="button" className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setMobile(false); }}><Icon size={18} /><span>{label}</span></button>)}
            </nav>
          </>
        )}
        <div className="f-sidebar-bottom">
          <div>
            <strong>{principal.email || "Producer"}</strong>
            <span>{ownerAdmin ? "Admin" : "Producer"}</span>
          </div>
          <button type="button" onClick={onSignOut} aria-label="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>
      <div className="f-main">
        <header className="f-topbar">
          <button className="f-mobile-menu" aria-label="Open navigation" onClick={() => setMobile(!mobile)}><Menu /></button>
          <div className="f-breadcrumb">Workspace / <span>{label}</span></div>
        </header>
        {children}
      </div>
    </div>
  );
}

export default function Workspace() {
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [selection, setSelection] = useState<WorkflowSelection>({cid:"",pid:""});
  const refresh = useCallback(async () => {
    const session = await api<{ principal: Principal | null }>("session");
    const p = session.principal;
    let cached: WorkflowSelection = {cid:"",pid:""};
    if (p && p.identity === "firebase" && isStaff(p)) {
      try {
        const raw = JSON.parse(localStorage.getItem("port67-selection:"+p.subject) || "null");
        if (raw && typeof raw.cid==="string" && typeof raw.pid==="string") {
          const {customers}=await api<{customers:{id:string}[]}>("customers");
          if(customers.some(x=>x.id===raw.cid)){
            const {commissions}=await api<{commissions:{id:string}[] }>("commissions/"+raw.cid);
            cached={cid:raw.cid,pid:commissions.some(x=>x.id===raw.pid)?raw.pid:"",gen:typeof raw.gen==="string"?raw.gen:undefined};
          }
        }
      } catch { /* inaccessible or stale selection: start without it */ }
    }
    setSelection(cached);
    setPrincipal(p);
  }, []);
  useEffect(() => {
    let active = true;
    void (async () => {
      try { await refresh(); } catch (e) { if (active) setError((e as Error).message); } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [refresh]);
  const updateSelection = useCallback((next: WorkflowSelection) => { setSelection(next); if(principal?.identity==="firebase") { try { localStorage.setItem("port67-selection:"+principal.subject,JSON.stringify(next)); } catch { /* storage unavailable */ } } }, [principal]);
  const selectCustomer = useCallback((cid:string) => { if(cid!==selection.cid) updateSelection({cid,pid:""}); },[selection.cid,updateSelection]);
  async function signOut() {
    try { await api("logout", {}); } catch { /* the session cookie is cleared by the server; reload either way */ }
    setSelection({cid:"",pid:""}); setPrincipal(null);
  }

  if (loading) return <main className="f-loading"><p>Opening your workspace…</p></main>;
  if (!principal)
    return (
      <main className="f-shell">
        <div className="w-signin">
          <div className="f-login-card">
            <h1>Port67 video workspace</h1>
            <p>For Port67 producers and admins.</p>
            {/* Customers never sign in here, so account creation is not offered. */}
            <AccountLogin allowSignup={false} onAuthenticated={async (idToken) => { await api("identity-login", { idToken }); await refresh(); }} />
            <details className="f-legacy-login">
              <summary>Producer password access</summary>
              <form onSubmit={async (e) => {
                e.preventDefault();
                const password = String(new FormData(e.currentTarget).get("password"));
                setError("");
                try { await api("login", { password }); await refresh(); } catch (err) { setError((err as Error).message); }
              }}>
                <Field label="Producer password"><input name="password" type="password" autoComplete="current-password" required minLength={16} /></Field>
                <button className="f-button secondary">Sign in</button>
              </form>
            </details>
            {error && <div className="f-toast error" role="alert">{error}</div>}
          </div>
        </div>
      </main>
    );
  if (!isStaff(principal))
    return (
      <main className="f-shell">
        <div className="w-signin">
          <div className="f-login-card">
            <h1>Producers and admins only</h1>
            <p>This workspace is for Port67 producers and admins. Ask the owner to add your email under Team access.</p>
            <button className="f-button secondary" onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
      </main>
    );
  return (
    <Shell principal={principal} tab={tab} setTab={setTab} onSignOut={() => void signOut()}>
      {tab === "agents" && isOwnerAdmin(principal) && <div className="w-page"><header className="f-page-header"><h1>AI Agents</h1></header><AiAgents /></div>}
      {isOwnerAdmin(principal) && tab === "admin" && <div className="w-page"><header className="f-page-header"><h1>Model Costs</h1></header><AdminCosts /></div>}
      {isOwnerAdmin(principal) && tab === "team" && <div className="w-page"><header className="f-page-header"><h1>Team access</h1></header><Team /></div>}
      {isOwnerAdmin(principal) && tab === "skillwriter" && <div className="w-page"><header className="f-page-header"><h1>Skill writer</h1></header><SkillWriter /></div>}
      {tab === "overview" && <WorkflowOverview selection={selection} onSelection={updateSelection} onOpen={(tab)=>setTab(tab)} />}
      {tab === "customers" && <CustomerAccounts initialCustomer={selection.cid} onCustomer={selectCustomer} />}
      {tab === "projects" && <Projects initialCustomer={selection.cid} initialProject={selection.pid} onSelection={updateSelection} />}
      {tab.startsWith("video-") && <VideoSteps key={tab} section={tab.slice(6) as VideoSection} initialCustomer={selection.cid} initialProject={selection.pid} initialGeneration={selection.gen} onSelection={updateSelection} />}
    </Shell>
  );
}
