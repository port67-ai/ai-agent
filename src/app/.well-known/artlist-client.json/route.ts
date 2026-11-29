import { artlistConfig, metadata } from "@/lib/factory/artlist-oauth";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export function GET() {
  try { return Response.json(metadata(artlistConfig()), {headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}}); }
  catch { return Response.json({error:"Artlist not configured"}, {status:503}); }
}
