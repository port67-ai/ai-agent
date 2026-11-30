import type { Repository } from "./repository";
import type { Database } from "./model";
import { pricingFor } from "./costs";
import { STANDARD_PRICES } from "./standard-prices";
import { loadRouting } from "./ai-routing";

export type Subscription = { provider: string; plan: string; cycle: "annual" | "monthly"; paidMinor: number | null; currency: string; monthlyCredits: number | null; renewal: string; updatedAt?: string; updatedBy?: string };
type Store = Database & { modelSubscriptions?: Subscription[] };
const NS = "factory-model-subscriptions";
const seed: Subscription[] = [
  {provider:"artlist",plan:"AI Suite 40K",cycle:"annual",paidMinor:null,currency:"GBP",monthlyCredits:40000,renewal:""},
  {provider:"higgsfield",plan:"Plus",cycle:"annual",paidMinor:null,currency:"GBP",monthlyCredits:1210,renewal:""},
];
const commandRows = [
  ["/models","Discover models","Planning"],["/balance","Retrieve balances","Planning"],["/compare","Compare configurations","Planning"],["/quote","Live price quote","Planning"],["/preproduction","Prepare assets and approvals","Planning"],["/production","Execute approved workflow","Approval required"],["/image","Generate image","Approval required"],["/video","Generate video","Approval required"],["/magi2","Explicit MAGI-2 selection","Approval required"],["/audio","Generate audio","Approval required"],["/qa","Review assets","Review"],["/log","Record usage","Accounting"],["/report","Report costs","Accounting"]
];
export async function modelCostSettings(repo: Repository) {
  const config=await loadRouting(repo);
  const stored=(await repo.read(NS) as Store).modelSubscriptions;
  const env=JSON.parse(process.env.PORT67_MODEL_PRICING_JSON || "{}") as Record<string,unknown>;
  const keys=new Set([...Object.keys(STANDARD_PRICES),...Object.keys(env),...Object.keys(config.pricing||{}),...Object.values(config.slots||{}).map(r=>r.provider+":"+r.model),...Object.values(config.defaults||{}).map(r=>r.provider+":"+r.model)]);
  const pricing=[...keys].sort().map(key=>{
    const i=key.indexOf(":"); const provider=key.slice(0,i),model=key.slice(i+1);
    try {return {key,provider,model,pricing:pricingFor(provider,model,config.pricing)??null,source:Object.hasOwn(config.pricing||{},key)?"Admin override":Object.hasOwn(env,key)?"Environment":"Built-in / unpriced"};} catch {return {key,provider,model,pricing:null,source:"Invalid rate"};}
  });
  return {subscriptions:stored??seed,subscriptionsPersisted:!!stored,pricing,commands:commandRows.map(([command,purpose,stage])=>({command,purpose,stage,status:"Specified; execution not wired"})),creativeRates:[{provider:"higgsfield",model:"MAGI-2",configuration:"10s / 1080p / audio",credits:25,verifiedAt:"2026-11-30",source:"Account quote via ChatGPT connector; not a live backend quote"}]};
}
export async function saveModelSubscriptions(repo: Repository, raw: unknown, actor: string) {
  if(!Array.isArray(raw)||raw.length>50) throw Error("Expected up to 50 subscriptions");
  const strings=(v:unknown,max:number)=>{if(typeof v!=="string"||v.length>max)throw Error("Invalid subscription text");return v.trim();};
  const integer=(v:unknown)=>{if(v===null)return null;if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0||v>1e12)throw Error("Invalid subscription amount or allowance");return v;};
  const rows:Subscription[]=raw.map(v=>{
    if(!v||typeof v!=="object")throw Error("Invalid subscription");
    const provider=strings(v.provider,80),plan=strings(v.plan,120),currency=strings(v.currency,3).toUpperCase(),renewal=strings(v.renewal,10);
    if(!provider||!plan||!["GBP","USD","EUR"].includes(currency)||!["annual","monthly"].includes(v.cycle)|| (renewal && (!/^\d{4}-\d{2}-\d{2}$/.test(renewal)||!Number.isFinite(Date.parse(renewal))||new Date(renewal).toISOString().slice(0,10)!==renewal)))throw Error("Invalid subscription configuration");
    return {provider,plan,cycle:v.cycle,paidMinor:integer(v.paidMinor),currency,monthlyCredits:integer(v.monthlyCredits),renewal,updatedAt:new Date().toISOString(),updatedBy:actor};
  });
  if(new Set(rows.map(r=>r.provider+"|"+r.plan)).size!==rows.length)throw Error("Duplicate subscription");
  await repo.mutate(NS,db=>{(db as Store).modelSubscriptions=rows;});
}
