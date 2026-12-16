import { applySkill } from './skills';
import { youtubeVideoUrl } from "./public-video";
export type Provider = 'openai' | 'anthropic' | 'deepseek' | 'gemini';
export type ProviderStage = 'research' | 'synthesis';
type Env = Record<string,string|undefined>;
export type ProviderSelection = {provider:Provider;model:string;key:string};
export const keyNames = {openai:'PORT67_OPENAI_API_KEY',anthropic:'PORT67_ANTHROPIC_API_KEY',deepseek:'PORT67_DEEPSEEK_API_KEY',gemini:'PORT67_GEMINI_API_KEY'};
export function providerSelection(stage:ProviderStage,env:Env=process.env):ProviderSelection {
 const provider=env[`PORT67_${stage.toUpperCase()}_PROVIDER`] || 'openai';
 if(!Object.hasOwn(keyNames,provider)) throw new Error('Unsupported AI provider');
 if(stage==='research' && provider!=='openai' && provider!=='gemini') throw new Error('Research requires a grounded web search provider (openai or gemini)');
 const model=env[`PORT67_${stage.toUpperCase()}_MODEL`] || (stage==='synthesis' && provider===(env.PORT67_RESEARCH_PROVIDER || 'openai') ? env.PORT67_RESEARCH_MODEL : undefined);
 const key=env[keyNames[provider as Provider]];
 if(!model || !/^[a-zA-Z0-9._:/-]{1,180}$/.test(model) || !key?.trim()) throw new Error(`AI ${stage} provider requires a model and API key`);
 return {provider:provider as Provider,model,key};
}
export function providerConfigured(stage:ProviderStage,env:Env=process.env){try{providerSelection(stage,env);return true}catch{return false}}
export function safeProviderConfiguration(env:Env=process.env){return (['research','synthesis'] as const).map(stage=>({stage,provider:env[`PORT67_${stage.toUpperCase()}_PROVIDER`] || 'openai',model:env[`PORT67_${stage.toUpperCase()}_MODEL`] || '',configured:providerConfigured(stage,env)}))}
type ProviderData = {
 output?: {type?:string;content?: {type?:string;text?:string;annotations?: {type?:string;url?:string;title?:string}[]}[]}[];
 candidates?: {content?:{parts?:{text?:string}[]};groundingMetadata?:{groundingChunks?:{web?:{uri?:string;title?:string}}[];webSearchQueries?:string[]}}[];
};
export type ProviderResult={text:string;usage:Record<string,number>;rawUsage?:unknown;providerRequestId?:string;data?:ProviderData;error?:string;provider:Provider;model:string}; // Provider JSON is inspected defensively at the boundary.
// Provider error text is kept so a failure can be diagnosed, with anything that looks like a credential removed.
const redact = (v: unknown) => String(v ?? '').replace(/(sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+\S+|key=\S+)/g, '[redacted]').replace(/\s+/g, ' ').trim().slice(0, 220);
const detail = (d: { error?: { message?: unknown; status?: unknown } | string; message?: unknown } | undefined) => redact(typeof d?.error === 'string' ? d.error : d?.error?.message ?? d?.error?.status ?? d?.message);
// A provider that is briefly overloaded (429, 500, 502, 503, 504) is retried twice with a short wait. A failed call returns no output and costs nothing.
export type Effort='low'|'medium'|'high'|'xhigh';
const TRANSIENT=/^AI provider returned (429|500|502|503|504)\b/;
export async function invokeProvider(s:ProviderSelection,request0:{instructions:string;input:string;schema?:unknown;name?:string;research?:boolean;videoUrl?:string;image?:{mime:string;base64:string};images?:{mime:string;base64:string}[];maxOutputTokens?:number;reasoningEffort?:Effort;timeoutMs?:number}):Promise<ProviderResult>{

 // CHG-0163: some OpenAI models (for example gpt-5.5-pro) refuse the reasoning effort an agent asks for. Use the nearest level the model supports.
 const effortKey=(effort:string)=>`${s.provider}:${s.model}:${effort}`;
 let request:typeof request0=request0;
 const known=request0.reasoningEffort&&s.provider==='openai'?effortFixes.get(effortKey(request0.reasoningEffort)):undefined;
 if(known)request={...request0,reasoningEffort:known};
 let result=await invokeOnce(s,request);
 const fix=request.reasoningEffort&&s.provider==='openai'?nearestSupportedEffort(result.error,request.reasoningEffort):undefined;
 if(fix&&fix!==request.reasoningEffort){effortFixes.set(effortKey(request0.reasoningEffort!),fix);request={...request0,reasoningEffort:fix};result=await invokeOnce(s,request);}
 for(const wait of (process.env.PORT67_PROVIDER_RETRY_MS||'3000,8000').split(',').map(Number).filter(n=>Number.isFinite(n)&&n>=0).slice(0,3)){
  if(!result.error||!TRANSIENT.test(result.error)||process.env.PORT67_PROVIDER_RETRY==='off')break;
  await new Promise(r=>setTimeout(r,wait));
  result=await invokeOnce(s,request);
 }
 return result;
}
const EFFORT_ORDER=['none','minimal','low','medium','high','xhigh'];
/** Remembered per model for this server process, so the refused first call happens at most once. */
const effortFixes=new Map<string,Effort>();
/** When OpenAI says the requested effort is not supported, the lowest supported level at or above it, else the highest supported one. */
export function nearestSupportedEffort(error:string|undefined,wanted:string):Effort|undefined{
 if(!error)return undefined;
 const m=/Unsupported value: '(\w+)' is not supported with the '[^']+' model\. Supported values are: ([^;]*)/i.exec(error);
 if(!m||m[1]!==wanted)return undefined;
 const supported=(m[2].match(/'(\w+)'/g)||[]).map(x=>x.slice(1,-1)).filter(x=>EFFORT_ORDER.includes(x)).sort((a,b)=>EFFORT_ORDER.indexOf(a)-EFFORT_ORDER.indexOf(b));
 if(!supported.length)return undefined;
 return (supported.find(x=>EFFORT_ORDER.indexOf(x)>=EFFORT_ORDER.indexOf(wanted))||supported[supported.length-1]) as Effort;
}
async function invokeOnce(s:ProviderSelection,request0:{instructions:string;input:string;schema?:unknown;name?:string;research?:boolean;videoUrl?:string;image?:{mime:string;base64:string};images?:{mime:string;base64:string}[];maxOutputTokens?:number;reasoningEffort?:Effort;timeoutMs?:number}):Promise<ProviderResult>{
 const request={...request0,instructions:applySkill(request0.instructions)};
 // CHG-0146: one image (style reference) or several (project assets for the script and sheets), in the order given.
 const pics=[...(request.image?[request.image]:[]),...(request.images||[])];
 if(pics.length && s.provider === 'deepseek') throw new Error('Choose an image-capable provider');
 if(request.videoUrl && s.provider !== 'gemini') throw new Error('Direct video requires Gemini');
 if(request.videoUrl) youtubeVideoUrl(request.videoUrl);
 const {provider,model,key}=s;const headers:Record<string,string>={'content-type':'application/json'};let url:string;let body:Record<string,unknown>;
 if(request.research && provider!=='openai' && provider!=='gemini') throw new Error('Research requires grounded web search');
 if(provider==='openai') {url='https://api.openai.com/v1/responses';headers.authorization=`Bearer ${key}`;body={model,store:false,max_output_tokens:request.maxOutputTokens ?? (request.research || request.videoUrl?5000:3000),...(request.reasoningEffort?{reasoning:{effort:request.reasoningEffort}}:{}),instructions:request.instructions,input:pics.length?[{role:'user',content:[{type:'input_text',text:request.input},...pics.map(i=>({type:'input_image',image_url:'data:'+i.mime+';base64,'+i.base64}))]}]:request.input,...(request.research?{tools:[{type:'web_search',search_context_size:'low'}],include:['web_search_call.action.sources']}:{}),...(request.schema?{text:{format:{type:'json_schema',name:request.name,strict:true,schema:request.schema}}}:{})};}
 else if(provider==='anthropic'){url='https://api.anthropic.com/v1/messages';headers['x-api-key']=key;headers['anthropic-version']='2023-06-01';body={model,max_tokens:request.maxOutputTokens ?? 3000,system:request.instructions,messages:[{role:'user',content:pics.length?[{type:'text',text:request.input},...pics.map(i=>({type:'image',source:{type:'base64',media_type:i.mime,data:i.base64}}))]:request.input}],...(request.schema?{output_config:{format:{type:'json_schema',schema:request.schema}}}:{})};}
 else if(provider==='deepseek'){url='https://api.deepseek.com/chat/completions';headers.authorization=`Bearer ${key}`;body={model,max_tokens:request.maxOutputTokens ?? 3000,messages:[{role:'system',content:request.instructions+(request.schema?' Return a JSON object matching this schema: '+JSON.stringify(request.schema):'')},{role:'user',content:request.input}],...(request.schema?{response_format:{type:'json_object'}}:{})};}
 else{url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;headers['x-goog-api-key']=key;body={systemInstruction:{parts:[{text:request.instructions}]},contents:[{role:'user',parts:[...(request.videoUrl?[{fileData:{fileUri:youtubeVideoUrl(request.videoUrl),mimeType:'video/mp4'},videoMetadata:{startOffset:'0s',endOffset:'120s',fps:2}}]:[]),...pics.map(i=>({inlineData:{mimeType:i.mime,data:i.base64}})),{text:request.input}]}],generationConfig:{maxOutputTokens:request.maxOutputTokens ?? (request.research || request.videoUrl?5000:3000),...(request.schema?{responseMimeType:'application/json',responseJsonSchema:request.schema}:{})},...(request.research?{tools:[{google_search:{}}]}:{})};}
 const result:ProviderResult={provider,model,text:'',usage:{}};
 try{
 const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(request.timeoutMs ?? (request.research || request.videoUrl?100000:60000))});
 // eslint-disable-next-line @typescript-eslint/no-explicit-any
 let data:any={};try{data=await response.json();}catch{if(response.ok)throw new Error('the response was not JSON');}result.providerRequestId=typeof data.id==='string'?data.id:typeof data.responseId==='string'?data.responseId:response.headers.get('x-request-id') || undefined;
 const u=data.usage || data.usageMetadata;result.rawUsage=u;
 if(u && typeof u==='object'){
 const put=(k:string,v:unknown)=>{if(typeof v==='number' && Number.isFinite(v) && v>=0)result.usage[k]=v};
 put('input_tokens',u.input_tokens ?? u.prompt_tokens ?? u.promptTokenCount);put('output_tokens',u.output_tokens ?? u.completion_tokens ?? (typeof u.candidatesTokenCount==='number' ? u.candidatesTokenCount+(typeof u.thoughtsTokenCount==='number' ? u.thoughtsTokenCount : 0) : undefined));put('reasoning_output_tokens',u.thoughtsTokenCount);put('cache_creation_input_tokens',u.cache_creation_input_tokens);put('cached_input_tokens',u.input_tokens_details?.cached_tokens ?? u.cache_read_input_tokens ?? u.prompt_cache_hit_tokens ?? u.cachedContentTokenCount);
 if(provider==='anthropic' && typeof u.input_tokens==='number')result.usage.input_tokens=u.input_tokens+(u.cache_read_input_tokens || 0)+(u.cache_creation_input_tokens || 0);

 }
 if(Array.isArray(data.output))result.usage.tool_calls=data.output.filter((x:{type?:string})=>x.type==='web_search_call').length;
 if(data.candidates?.[0]?.groundingMetadata?.webSearchQueries)result.usage.tool_calls=data.candidates[0].groundingMetadata.webSearchQueries.length;
 if(request.research && result.usage.tool_calls===undefined)result.usage.tool_usage_unknown=1;
 if(!response.ok){const why=detail(data);result.error=`AI provider returned ${response.status}${why?': '+why:''}; no output accepted`;return result;}
 result.data=data;
 result.text=provider==='openai'?(data.output || []).flatMap((x:{content?:unknown[]})=>x.content || []).filter((x:{type?:string})=>x.type==='output_text').map((x:{text?:string})=>x.text || '').join(''):provider==='anthropic'?(data.content || []).filter((x:{type?:string})=>x.type==='text').map((x:{text?:string})=>x.text || '').join(''):provider==='deepseek'?data.choices?.[0]?.message?.content || '':(data.candidates?.[0]?.content?.parts || []).map((x:{text?:string})=>x.text || '').join('');
 }catch(e){const timedOut=e instanceof Error&&(e.name==='TimeoutError'||e.name==='AbortError');result.error=timedOut?`AI provider timed out after ${Math.round((request.timeoutMs ?? (request.research || request.videoUrl?100000:60000))/1000)} seconds; usage unknown unless reported`:`AI provider request failed${/^[A-Z_]{3,30}$/.test(String((e as {cause?:{code?:unknown}})?.cause?.code))?' ('+(e as {cause:{code:string}}).cause.code+')':''}; usage unknown unless reported`;}
 return result;
}
export { redact as redactProviderText, detail as providerErrorDetail };
