"use client";
import { useState } from "react";
import { api } from "@/components/factory/workspace-api";
export default function ArtlistCallback(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function complete(){
  setBusy(true);setMessage("");
  const q=new URLSearchParams(window.location.search);
  if(q.has("error")||!q.get("code")||!q.get("state")){setMessage("Artlist did not authorise this connection. Return to AI agents and reconnect.");setBusy(false);return;}
  try{const r=await api<{connected?:boolean}>("artlist",{action:"complete",code:q.get("code"),state:q.get("state")});if(!r.connected)throw Error("Connection not configured");window.history.replaceState(null,"","/artlist/callback");setMessage("Artlist authorised. Return to AI agents and press Test connection.");}
  catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 return <main style={{maxWidth:560,margin:"64px auto",padding:24}}><h1>Connect Artlist</h1><p>Complete the connection using your signed-in Port67.ai owner account.</p><button disabled={busy} onClick={()=>void complete()}>Complete connection</button><p role="status">{message}</p><a href="/workspace">Return to workspace</a></main>;
}
