import { createHash } from "node:crypto";
import type { Principal, Database } from "./model";
import type { Repository } from "./repository";
import { artlistConfig, begin, exchange, seal, unseal, type Tokens } from "./artlist-oauth";
const workspace = "factory-artlist";
type Pending = { state: string; verifier: string; expires: number };
type RecordData = { pending?: string; tokens?: string };
type Store = Database & { artlistConnections?: Record<string,RecordData> };
const subjectKey = (a: Principal) => createHash("sha256").update(a.subject).digest("hex");
const records = (db: Database) => ((db as Store).artlistConnections ||= {});
const json = (d: unknown, status=200) => Response.json(d,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
export async function handleArtlist(request: Request, a: Principal, data: Record<string,unknown>, repo: Repository, fetcher: typeof fetch=fetch) {
  if (!a.admin || a.role !== "operator" || a.demo || a.identity !== "firebase") return json({error:"Owner admin access required"},403);
  let c: ReturnType<typeof artlistConfig>;
  try { c=artlistConfig(); } catch { return json({configured:false,connected:false}); }
  const id=subjectKey(a), binding=id+":artlist";
  const read=async()=>records(await repo.read(workspace))[id] || {};
  if (request.method==="GET") return json({configured:true,connected:!!(await read()).tokens});
  if (data.action==="connect") {
    const p=begin(c);
    await repo.mutate(workspace,db=>{const row=records(db)[id] ||= {}; row.pending=seal({state:p.state,verifier:p.verifier,expires:Date.now()+600000},c.secret,binding+":pending");});
    return json({url:p.url});
  }
  if (data.action==="disconnect") {
    await repo.mutate(workspace,db=>{delete records(db)[id];});
    return json({configured:true,connected:false});
  }
  if (data.action==="complete") {
    if (typeof data.state!=="string" || typeof data.code!=="string" || data.code.length>8192 || data.state.length>128) return json({error:"Invalid callback"},400);
    const pending=await repo.mutate(workspace,db=>{
      const row=records(db)[id];
      if (!row?.pending) throw Error("No pending Artlist connection");
      const p=unseal<Pending>(row.pending,c.secret,binding+":pending");
      if (p.expires<Date.now() || p.state!==data.state) throw Error("Invalid or expired Artlist state");
      delete row.pending;
      return p;
    });
    const tokens=await exchange(c,{grant_type:"authorization_code",code:data.code,code_verifier:pending.verifier,redirect_uri:c.redirectUri},fetcher);
    await repo.mutate(workspace,db=>{const row=records(db)[id]; if(!row || row.pending) throw Error("Artlist connection changed"); row.tokens=seal(tokens,c.secret,binding+":tokens");});
    return json({configured:true,connected:true});
  }
  if (data.action==="test") {
    const row=await read();
    if (!row.tokens) return json({error:"Connect Artlist first"},409);
    let tokens=unseal<Tokens>(row.tokens,c.secret,binding+":tokens");
    if (tokens.expires<Date.now()+60000) {
      if (!tokens.refresh) return json({error:"Reconnect Artlist to renew access"},409);
      // Claim the current encrypted record before refreshing to avoid concurrent refresh-token rotation.
      const claim=seal({...tokens,expires:0},c.secret,binding+":tokens");
      await repo.mutate(workspace,db=>{const current=records(db)[id]; if(current?.tokens!==row.tokens || !current || (current as RecordData & {refreshing?:boolean}).refreshing) throw Error("Artlist connection busy; try again"); current.tokens=claim; (current as RecordData & {refreshing?:boolean}).refreshing=true;});
      try {
        const next=await exchange(c,{grant_type:"refresh_token",refresh_token:tokens.refresh},fetcher);
        tokens={...next,refresh:next.refresh||tokens.refresh};
        await repo.mutate(workspace,db=>{const current=records(db)[id] as (RecordData & {refreshing?:boolean})|undefined; if(current?.tokens!==claim) throw Error("Artlist connection changed"); current.tokens=seal(tokens,c.secret,binding+":tokens"); delete current.refreshing;});
      } catch {
        await repo.mutate(workspace,db=>{const current=records(db)[id]; if(current?.tokens===claim) delete records(db)[id];});
        return json({error:"Artlist renewal failed; reconnect the account"},409);
      }
    }
    // Read-only MCP handshake. Never forwards tokens to arbitrary hosts or calls paid tools.
    const headers: Record<string,string>={authorization:"Bearer "+tokens.access,"content-type":"application/json",accept:"application/json, text/event-stream"};
    async function rpc(method:string,params:object,id?:number) {
      const r=await fetcher("https://mcp.artlist.io/mcp",{method:"POST",headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000),body:JSON.stringify({jsonrpc:"2.0",...(id===undefined?{}:{id}),method,params})});
      if(!r.ok) throw Error("Artlist MCP rejected "+method+" (HTTP "+r.status+")");
      const session=r.headers.get("mcp-session-id"); if(session) headers["mcp-session-id"]=session;
      if(id===undefined) return;
      const raw=await r.text();
      const lines=r.headers.get("content-type")?.includes("text/event-stream")?raw.split("\n").filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trim()):[raw];
      for(const line of lines){try{const d=JSON.parse(line); if(d.id===id && d.result) return d.result;}catch{/* skip non-JSON events */}}
      throw Error("Artlist MCP did not return a valid result");
    }
    const init=await rpc("initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"Port67.ai",version:"1.0.0"}},1);
    if(typeof init?.protocolVersion!=="string") throw Error("Missing MCP protocol version");
    headers["mcp-protocol-version"]=init.protocolVersion;
    await rpc("notifications/initialized",{});
    const list=await rpc("tools/list",{},2);
    if(!Array.isArray(list?.tools)) throw Error("Invalid MCP tool list");
    return json({configured:true,connected:true,verified:true,tools:list.tools.map((t:{name?:unknown})=>t.name).filter((n:unknown)=>typeof n==="string")});
  }
  return json({error:"Unknown Artlist action"},400);
}
