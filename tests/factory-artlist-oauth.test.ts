import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { artlistConfig, metadata, begin, seal, unseal, exchange, MCP_URL } from "../src/lib/factory/artlist-oauth";
async function main(){
 const env: NodeJS.ProcessEnv={NODE_ENV:"test",ARTLIST_MCP_URL:MCP_URL,PORT67_PUBLIC_ORIGIN:"https://example.com",PORT67_SESSION_SECRET:"x".repeat(48)};
 const c=artlistConfig(env), m=metadata(c);
 assert.equal(m.client_id,"https://example.com/.well-known/artlist-client.json");
 assert.deepEqual(m.redirect_uris,["https://example.com/artlist/callback"]);
 assert.equal(m.token_endpoint_auth_method,"none");
 assert.throws(()=>artlistConfig({...env,PORT67_PUBLIC_ORIGIN:"http://example.com"}));
 assert.throws(()=>artlistConfig({...env,ARTLIST_MCP_URL:"https://evil.example"}));
 assert.throws(()=>artlistConfig({...env,PORT67_SESSION_SECRET:""}));
 const p=begin(c), q=new URL(p.url).searchParams;
 assert.equal(q.get("code_challenge"),createHash("sha256").update(p.verifier).digest("base64url"));
 assert.equal(q.get("code_challenge_method"),"S256");
 assert.equal(q.get("state"),p.state);
 assert.notEqual(begin(c).state,p.state);
 const encrypted=seal({access:"secret-token"},c.secret,"owner:tokens");
 assert(!encrypted.includes("secret-token"));
 assert.deepEqual(unseal(encrypted,c.secret,"owner:tokens"),{access:"secret-token"});
 assert.throws(()=>unseal(encrypted,c.secret,"other:tokens"));
 assert.throws(()=>unseal(encrypted,"wrong-secret","owner:tokens"));
 const mock:typeof fetch=async (url,opts)=>{
   assert.equal(url,"https://auth.artlist.io/oauth/token");
   assert.equal(opts?.redirect,"error");
   assert.equal((opts?.body as URLSearchParams).get("client_id"),c.clientId);
   return Response.json({access_token:"test",refresh_token:"refresh",token_type:"Bearer",expires_in:3600});
 };
 const t=await exchange(c,{grant_type:"authorization_code",code:"example"},mock);
 assert.equal(t.access,"test");assert.equal(t.refresh,"refresh");assert(t.expires>Date.now());
 await assert.rejects(()=>exchange(c,{},async()=>new Response("",{status:401})),/401/);
 await assert.rejects(()=>exchange(c,{},async()=>Response.json({access_token:"test",expires_in:0})),/Invalid/);
 console.log("Artlist OAuth tests passed");
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
