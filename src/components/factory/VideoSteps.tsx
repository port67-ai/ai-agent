"use client";
import { useCallback, useEffect, useState } from "react";
import type { Commission, CustomerAccount, Generation, VideoPlan } from "@/lib/factory/model";
import { GENERATIONS } from "@/lib/factory/commissions";
import { STEP_LABEL } from "@/lib/factory/video-steps";
import { PromptsSection, ReferencesSection, ScriptSection, SheetsSection, type ScriptSeed } from "./VideoStepsSections";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { FileText, Clapperboard, BookOpen, History, ScanEye } from "lucide-react";
import { StyleReferencePanel } from "./StyleReferencePanel";
import { ImageLibrary, type LibraryImage } from "./ImageLibrary";
import { Empty, Field } from "./shared";
import { VideoPipelineSection } from "./VideoPipelineSection";
import { api } from "./workspace-api";

// Video steps page (CHG-0115): pick a customer, a project and one of its selected age groups, then work through the four sections.
export type VideoSection = "references" | "script" | "sheets" | "prompts";
const NOTICE: Record<string, string> = { "reference-add": "Reference added.", "reference-update": "Reference saved.", "reference-remove": "Reference removed.", "reference-accept": "Updated.", "script-save": "Script saved.", "sheet-add": "Sheet added.", "sheet-update": "Sheet saved.", "sheet-remove": "Sheet removed.", "sheet-accept": "Updated.", "prompts-save": "Prompt edits saved." };

export function VideoSteps({ section, initialCustomer = "", initialProject = "", initialGeneration, onSelection }: { section: VideoSection; initialCustomer?: string; initialProject?: string; initialGeneration?: string; onSelection?: (s:{cid:string;pid:string;gen?:string})=>void }) {
  const [customers, setCustomers] = useState<Pick<CustomerAccount, "id" | "name">[]>([]);
  const [cid, setCid] = useState("");
  const [projects, setProjects] = useState<Commission[]>([]);
  const [pid, setPid] = useState("");
  const [gen, setGen] = useState<Generation | "">("");
  const [plan, setPlan] = useState<VideoPlan | null>(null);
  const [seed, setSeed] = useState<ScriptSeed & { n: number }>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [images, setImages] = useState<LibraryImage[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const project = projects.find((p) => p.id === pid);
  const groups = GENERATIONS.filter((g) => (project?.directionGenerations || []).includes(g.key) && project?.audience?.[g.key]);

  const run = useCallback(async (work: () => Promise<void>, done = ""): Promise<boolean> => {
    setBusy(true); setError(""); setNotice("");
    try { await work(); if (done) setNotice(done); return true; }
    catch (e) { setError((e as Error).message); window.scrollTo({ top: 0, behavior: "smooth" }); return false; }
    finally { setBusy(false); }
  }, []);
  const loadPlan = useCallback(async (c: string, p: string, g: string) => {
    const d = await api<{ plan: VideoPlan | null }>(`video/${c}/${p}/${g}`);
    setPlan(d.plan); setSeed(undefined);
  }, []);
  const chooseCustomer = useCallback(async (id: string) => {
    const d = await api<{ commissions: Commission[] }>(`commissions/${id}`);
    setCid(id); setProjects(d.commissions); setPid(""); setGen(""); setPlan(null); setSeed(undefined); setImages([]);
  }, []);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const d = await api<{ customers: CustomerAccount[] }>("customers");
        if (!alive) return;
        setCustomers(d.customers);
        const customer=d.customers.find(c=>c.id===initialCustomer)||d.customers[0];
        if(customer){ await chooseCustomer(customer.id); if(customer.id===initialCustomer&&initialProject){ const list=await api<{commissions:Commission[]}>(`commissions/${customer.id}`); const p=list.commissions.find(x=>x.id===initialProject); if(p&&alive){ setPid(p.id); const eligible=GENERATIONS.filter(g=>(p.directionGenerations||[]).includes(g.key)&&p.audience?.[g.key]); const first=eligible.find(g=>g.key===initialGeneration)||eligible[0]; setGen(first?.key||""); if(first) await loadPlan(customer.id,p.id,first.key); if(section==="prompts"||section==="script") setImages((await api<{images:LibraryImage[]}>(`video-images/${customer.id}/${p.id}`)).images); } } }
      } catch (e) { if (alive) setError((e as Error).message); } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [chooseCustomer,initialCustomer,initialProject,initialGeneration,loadPlan,section]);

  const chooseProject = (id: string) => run(async () => {
    setPid(id); setPlan(null); setSeed(undefined); setImages([]);
    const p = projects.find((x) => x.id === id);
    const first = GENERATIONS.find((g) => (p?.directionGenerations || []).includes(g.key) && p?.audience?.[g.key]);
    setGen(first?.key || "");
    if (first) await loadPlan(cid, id, first.key);
    if ((section === "prompts" || section === "script") && id) setImages((await api<{ images: LibraryImage[] }>(`video-images/${cid}/${id}`)).images); onSelection?.({cid,pid:id,gen:first?.key});
  });
  const chooseGen = (g: Generation) => run(async () => { setGen(g); setPlan(null); await loadPlan(cid, pid, g); onSelection?.({cid,pid,gen:g}); });
  const base = `video/${cid}/${pid}/${gen}`;
  const save = (action: string, payload: Record<string, unknown>) => run(async () => { setPlan((await api<{ plan: VideoPlan }>(base, { action, ...payload })).plan); }, NOTICE[action] || "Saved.");
  async function saveClip(payload:Record<string,unknown>){let result:VideoPlan|undefined;await run(async()=>{result=(await api<{plan:VideoPlan}>(base,payload)).plan;setPlan(result);},"Saved.");return result;}
  const generate = async (step: "references" | "script" | "sheets" | "prompts", extra: Record<string, unknown> = {}) => {
    setGenerating(true);
    let assetNotice = "";
    const ok = await run(async () => {
      const d = await api<{ plan: VideoPlan; draft?: ScriptSeed | null; assetNotice?: string }>(base, { action: "generate", step, ...extra });
      assetNotice = d.assetNotice || "";
      setPlan(d.plan);
      if (step === "script" && d.draft) setSeed({ ...d.draft, n: Date.now() });
    }, step === "script" ? "Draft ready in the editor. Check it, then press Save script." : "Done. Review the results below.");
    if (ok && assetNotice) setNotice((n) => `${n} ${assetNotice}`.trim());
    setGenerating(false);
  };
  const props = { plan, busy, generating, onSave: save, onGenerate: generate };


  return (
    <div className="w-page">
      <header className="f-page-header">
        <h1>{STEP_LABEL[section]}</h1>
        <p>Video steps for one project and one age group that was selected for direction.</p>
      </header>
      {error && <div className="f-toast error w-error" role="alert"><span><strong>Problem:</strong> {error}</span><button type="button" className="f-button secondary" onClick={() => setError("")}>Dismiss</button></div>}
      {!error && notice && <div className="f-toast f-toast-ok w-error" role="status">{notice}</div>}
      {loading ? <p>Opening video steps…</p> : customers.length === 0 ? (
        <Empty title="No customer account yet">Create a customer account and a project first.</Empty>
      ) : (
        <>
          <div className="w-pickers">
            <Field label="Customer account">
              <select aria-label="Customer account" value={cid} disabled={busy} onChange={(e) => { const id=e.target.value; void run(async()=>{await chooseCustomer(id);onSelection?.({cid:id,pid:""});}); }}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </Field>
            <Field label="Project">
              <select aria-label="Project" value={pid} disabled={busy} onChange={(e) => void chooseProject(e.target.value)}>
                <option value="">{projects.length ? "Choose a project" : "No projects yet"}</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          {!pid ? <Empty title="Choose a project">Pick the project to work on.</Empty> : <div key={cid+"/"+pid}>
            {section === "sheets" ? <ImageLibrary cid={cid} commissionId={pid} onChange={setImages} onError={setError} written={<>{groups.length===0?<Empty title="Select an age group for direction first">Save and select an audience on the project before generating written sheets.</Empty>:<><div className="w-tabs" role="tablist" aria-label="Age groups">{groups.map(g=><button key={g.key} type="button" role="tab" disabled={busy} aria-selected={gen===g.key} className={"f-button small"+(gen===g.key?"":" secondary")} onClick={()=>void chooseGen(g.key)}>{g.label} <span className="f-small">{g.range}</span></button>)}</div>{gen&&<SheetsSection {...props} assetCount={images.filter(i=>i.category!=="Scene").length}/>}</>}</>} /> : section==="references" ? <WorkspaceTabs label="Reference tools" disabled={busy} tabs={[
              {id:"style",label:"Style reference",description:"ShotDeck and visual baseline",icon:<ScanEye size={19}/>,content:<StyleReferencePanel cid={cid} pid={pid} embedded/>},
              {id:"brief",label:"Reference brief",description:"Generate and curate references",icon:<BookOpen size={19}/>,content:groups.length===0?<Empty title="Select an age group for direction first">Save and select an audience on the project before generating a reference brief.</Empty>:<><div className="w-tabs" role="tablist" aria-label="Age groups">{groups.map(g=><button key={g.key} type="button" role="tab" disabled={busy} aria-selected={gen===g.key} className={"f-button small"+(gen===g.key?"":" secondary")} onClick={()=>void chooseGen(g.key)}>{g.label} <span className="f-small">{g.range}</span></button>)}</div>{gen&&<ReferencesSection {...props}/>}</>}
            ]}/> : groups.length===0?<Empty title="Select an age group for direction first">Video steps start from a saved, selected age group. Open the project and select one for direction.</Empty>:<>
              <div className="w-tabs" role="tablist" aria-label="Age groups">{groups.map(g=><button key={g.key} type="button" role="tab" disabled={busy} aria-selected={gen===g.key} className={"f-button small"+(gen===g.key?"":" secondary")} onClick={()=>void chooseGen(g.key)}>{g.label} <span className="f-small">{g.range}</span></button>)}</div>
              {gen&&section==="script"&&<WorkspaceTabs key={gen} label="Scripting tools" disabled={busy} tabs={[{id:"editor",label:"Script editor",description:"Creative brief and narrative",icon:<FileText size={19}/>,content:<ScriptSection key={(plan?.script?.savedAt||"")+(seed?.n||"")} {...props} seed={seed} hideHistory cid={cid} images={images}/>},{id:"history",label:"Revision history",description:"Previous AI revisions",icon:<History size={19}/>,content:<section className="f-panel"><h3>Revision history</h3>{plan?.chat.length?<ul className="f-history">{[...plan.chat].reverse().map(c=><li key={c.id}><strong>{c.instruction}</strong> {c.reply}</li>)}</ul>:<p className="f-small">No revisions yet.</p>}</section>}]}/>}
              {gen&&section==="prompts"&&<WorkspaceTabs key={gen} label="Video generation tools" disabled={busy} tabs={[{id:"pipeline",label:"Generation pipeline",description:"Project info, beats and technical prompt",icon:<Clapperboard size={19}/>,content:<VideoPipelineSection key={plan?.id ?? "new-plan"} plan={plan} cid={cid} images={images} busy={busy} onSave={save} onClipSave={saveClip} onPlanUpdate={setPlan} error={error}/>},{id:"legacy",label:"Previous prompts",description:"Legacy generation outputs",icon:<History size={19}/>,content:<PromptsSection key={plan?.prompts?.generatedAt||"none"} {...props} images={images}/>}]} />}
            </>}
          </div>}
        </>
      )}
    </div>
  );
}
