import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const MCP_URL = "https://mcp.artlist.io/mcp";
export const RESOURCE = "https://mcp.artlist.io/";
export const AUTH = "https://auth.artlist.io";
export function artlistConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.ARTLIST_MCP_URL !== MCP_URL || !env.PORT67_PUBLIC_ORIGIN || !env.PORT67_SESSION_SECRET || env.PORT67_SESSION_SECRET.length < 32) throw Error("Artlist requires ARTLIST_MCP_URL, HTTPS PORT67_PUBLIC_ORIGIN and a stable PORT67_SESSION_SECRET");
  const origin = new URL(env.PORT67_PUBLIC_ORIGIN);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw Error("Artlist requires a public HTTPS origin");
  return { origin: origin.origin, clientId: origin.origin + "/.well-known/artlist-client.json", redirectUri: origin.origin + "/artlist/callback", secret: env.PORT67_SESSION_SECRET };
}
export function metadata(c: ReturnType<typeof artlistConfig>) {
  return { client_id: c.clientId, client_name: "Port67.ai", client_uri: c.origin, redirect_uris: [c.redirectUri], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };
}
export function begin(c: ReturnType<typeof artlistConfig>) {
  const state = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url");
  const url = new URL(AUTH + "/authorize");
  url.search = new URLSearchParams({ client_id: c.clientId, redirect_uri: c.redirectUri, response_type: "code", scope: "openid offline_access", resource: RESOURCE, audience: RESOURCE, state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
  return { state, verifier, url: url.toString() };
}
const key = (secret: string) => createHash("sha256").update("port67-artlist-v1:" + secret).digest();
export function seal(value: unknown, secret: string, binding: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  cipher.setAAD(Buffer.from(binding));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(x => x.toString("base64url")).join(".");
}
export function unseal<T>(value: string, secret: string, binding: string): T {
  const parts = value.split(".");
  if (parts.length !== 3) throw Error("Invalid encrypted Artlist record");
  const [iv, tag, bytes] = parts.map(x => Buffer.from(x, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(secret), iv);
  decipher.setAAD(Buffer.from(binding)); decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(bytes), decipher.final()]).toString("utf8")) as T;
}
export type Tokens = { access: string; refresh?: string; expires: number };
export async function exchange(c: ReturnType<typeof artlistConfig>, fields: Record<string,string>, fetcher: typeof fetch = fetch): Promise<Tokens> {
  const r = await fetcher(AUTH + "/oauth/token", { method: "POST", redirect: "error", cache: "no-store", headers: {"content-type":"application/x-www-form-urlencoded"}, body: new URLSearchParams({...fields, client_id:c.clientId}), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error("Artlist token exchange rejected (HTTP " + r.status + ")");
  const d = await r.json();
  if (typeof d.access_token !== "string" || !d.access_token || String(d.token_type).toLowerCase() !== "bearer" || !Number.isFinite(d.expires_in) || d.expires_in <= 0) throw Error("Invalid Artlist token response");
  return { access:d.access_token, ...(typeof d.refresh_token === "string" && d.refresh_token ? {refresh:d.refresh_token} : {}), expires:Date.now()+d.expires_in*1000 };
}
