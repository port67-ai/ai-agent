"use client";
import { useEffect, useState } from "react";
import { api } from "./workspace-api";
type Status={configured:boolean;connected:boolean;verified?:boolean;tools?:string[];url?:string};
export default function ArtlistConnection(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{void api<Status>("artlist").then(setStatus).catch(()=>setStatus(null));},[]);
 async function run(action:string){
  setBusy(true);setError("");
  try{const r=await api<Status>("artlist",{action});if(action==="connect"&&r.url){window.location.assign(r.url);return;}setStatus(r);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 if(!status)return null;
 return <section className="f-panel"><h3>Artlist MCP</h3><p className="f-small">{!status.configured?"Configure the Artlist MCP URL and public HTTPS origin in Render.":status.verified?"Authenticated MCP tool discovery successful.":status.connected?"Account authorised — test connection.":"Authentication required."} Paid generation is not enabled.</p>
 <div className="w-actions"><button className="f-button" disabled={busy||!status.configured} onClick={()=>void run("connect")}>{status.connected?"Reconnect Artlist":"Connect Artlist"}</button><button className="f-button secondary" disabled={busy||!status.connected} onClick={()=>void run("test")}>Test connection</button><button className="f-button secondary" disabled={busy||!status.connected} onClick={()=>void run("disconnect")}>Remove local connection</button></div>
 {status.tools&&<p role="status">{status.tools.length} tools returned. No generation credits spent.</p>}{error&&<p role="alert">{error}</p>}</section>;
}
