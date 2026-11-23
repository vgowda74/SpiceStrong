// Ported from SpiceChef social recipe import pipeline; keep source-evidence protections intact.
import { facebookRecipeCaption } from './facebookCaption.ts';
export type Evidence = {text:string;sources:string[];warnings:string[];image_url?:string;video_url?:string};
const MAX=24000;
const SOURCE_BUDGET_MS=35000;
function sourceSignal(deadline:number,maximumMs:number):AbortSignal {
 const remaining=deadline-Date.now();
 if(remaining<=0)throw new Error('Reading this recipe source took too long.');
 return AbortSignal.timeout(Math.max(1,Math.min(maximumMs,remaining)));
}
async function sourcePause(ms:number,deadline:number,pause:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))) {
 if(deadline-Date.now()<=ms)throw new Error('Reading this recipe source took too long.');
 await pause(ms);
 if(Date.now()>=deadline)throw new Error('Reading this recipe source took too long.');
}
export function publicUrl(raw:string):URL {
 const u=new URL(raw);const h=u.hostname.toLowerCase();
 if(u.protocol!=='https:' || u.username || u.password || (u.port && u.port!=='443') || !h.includes('.') || /(^|\.)(localhost|local|internal|test)$/.test(h) || /^[\d.]+$/.test(h) || h.includes(':')) throw new Error('Use a public HTTPS recipe link.');
 return u;
}
/** Canonical watch URLs avoid short-link redirects and discard tracking parameters. */
export function youtubeWatchUrl(raw:string):string {
 const u=publicUrl(raw);let id:string|null=null;
 if(u.hostname==='youtu.be')id=u.pathname.split('/')[1];
 else if(u.hostname==='youtube.com'||u.hostname.endsWith('.youtube.com'))id=u.pathname==='/watch'?u.searchParams.get('v'):/^\/(shorts|embed|live)\//.test(u.pathname)?u.pathname.split('/')[2]:null;
 return id&&/^[a-zA-Z0-9_-]{11}$/.test(id)?'https://www.youtube.com/watch?v='+id:u.toString();
}
/** YouTube meta descriptions are truncated; the player contains the full text. */
export function youtubeDescription(html:string):string {
 const match=html.match(/"shortDescription"\s*:\s*("(?:[^"\\]|\\.)*")/);
 if(!match)return '';
 try{const value=JSON.parse(match[1]);return typeof value==='string'?value.trim().slice(0,MAX):''}catch{return ''}
}
/** Share links may stay on a share/login page while metadata identifies the reel. */
export function facebookVideoUrl(raw:string,page?:{url:string;html:string}):string {
 const original=publicUrl(raw);
 if(!/(^|\.)(facebook\.com|fb\.watch)$/.test(original.hostname))return original.toString();
 const candidates=[page?.url];
 for(const tag of page?.html.match(/<(?:meta|link)\b[^>]*>/gi)||[]){
  if(!/(?:property|name)=["']og:url["']|rel=["']canonical["']/i.test(tag))continue;
  candidates.push(tag.match(/(?:content|href)=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&'));
 }
 candidates.push(raw);
 for(const candidate of candidates){
  try{
   const u=publicUrl(candidate||'');if(!/(^|\.)facebook\.com$/.test(u.hostname))continue;
   const id=u.pathname.match(/\/reel\/(\d+)(?:\/|$)/)?.[1]
    ||u.pathname.match(/\/videos\/(?:[^/]+\/)?(\d+)(?:\/|$)/)?.[1]
    ||(/^\/(?:watch\/?|video\.php)$/.test(u.pathname)?u.searchParams.get('v'):null);
   if(id&&/^\d+$/.test(id))return 'https://www.facebook.com/reel/'+id+'/';
  }catch{}
 }
 return original.toString();
}
export async function publicHost(host:string,deadline=Date.now()+3000) {
 let timer:ReturnType<typeof setTimeout>|undefined;
 let records:PromiseSettledResult<string[]>[];
 const remaining=deadline-Date.now();
 if(remaining<=0)throw new Error('Recipe website lookup timed out.');
 try{records=await Promise.race([Promise.allSettled([Deno.resolveDns(host,'A'),Deno.resolveDns(host,'AAAA')]),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Recipe website lookup timed out.')),Math.min(3000,remaining));})]);}finally{clearTimeout(timer);}
 const addresses=records.flatMap(r=>r.status==='fulfilled'?r.value:[]);
 if(!addresses.length || addresses.some(ip=>/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|198\.(18|19)\.|22[4-9]\.|2[3-5]\d\.)/.test(ip) || /^(::|fc|fd|fe[89ab])/i.test(ip)))throw new Error('Use a public recipe website.');
}
async function readPublic(raw:string,deadline=Date.now()+SOURCE_BUDGET_MS):Promise<{html:string;url:string}> {
 let u=publicUrl(raw);
 for(let n=0;n<4;n++) {
  await publicHost(u.hostname,deadline);
  const r=await fetch(u,{redirect:'manual',signal:sourceSignal(deadline,8000),headers:{'user-agent':'Mozilla/5.0 SpiceChef/1.0','accept':'text/html,application/json,text/plain'}});
  if([301,302,303,307,308].includes(r.status)){await r.body?.cancel();u=publicUrl(new URL(r.headers.get('location')||'',u).toString());continue;}
  if(!r.ok){await r.body?.cancel();throw new Error('Source unavailable');}
  const reader=r.body?.getReader();if(!reader)throw new Error('Empty source');let html='';let bytes=0;const decoder=new TextDecoder();
  try {while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>1500000)break;html+=decoder.decode(value,{stream:true});}}finally{await reader.cancel();}
  return {html,url:u.toString()};
 }
 throw new Error('Too many redirects');
}
export function recipeStructuredText(html:string):string {
 const recipes:unknown[]=[];
 function visit(v:any){if(!v || typeof v!=='object')return;if(Array.isArray(v)){v.forEach(visit);return;}if([v['@type']].flat().includes('Recipe'))recipes.push(v);if(v['@graph'])visit(v['@graph']);if(v.mainEntity)visit(v.mainEntity);}
 for(const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{visit(JSON.parse(m[1]));}catch{}}
 return recipes.length?JSON.stringify(recipes).slice(0,MAX):'';
}
/** Supadata may briefly rate-limit sequential metadata/transcript requests. */
export async function providerJson(url:string,key:string,pause:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms)),deadline=Date.now()+12000):Promise<{status:number;ok:boolean;data:any}> {
 for(let attempt=0;attempt<3;attempt++){
  let response:Response;
  try{
   response=await fetch(url,{headers:{'x-api-key':key},signal:sourceSignal(deadline,8000)});
  }catch(e){
   if(attempt===2||Date.now()>=deadline)throw e;
   await sourcePause(1200*(attempt+1),deadline,pause);
   continue;
  }
  if((response.status===429||response.status>=500)&&attempt<2){
   await response.body?.cancel();
   const seconds=Number(response.headers.get('retry-after'));
   await sourcePause(Math.min(3000,Math.max(1200,Number.isFinite(seconds)?seconds*1000:0))*(attempt+1),deadline,pause);
   continue;
  }
  const data=await response.json();
  return {status:response.status,ok:response.ok,data};
 }
 throw new Error('Video provider unavailable');
}
function providerFailure(status:number){return status===429?'Video provider rate limit reached. Retry shortly.':status===401||status===403?'Video provider access or credit limit prevented retrieval. Check Supadata key and credits.':'Video provider temporarily unavailable.';}
export async function videoMetadata(raw:string,key:string,deadline=Date.now()+12000):Promise<{description:string;image_url?:string}> {
 const response=await providerJson('https://api.supadata.ai/v1/metadata?'+new URLSearchParams({url:raw}),key,undefined,Math.min(deadline,Date.now()+12000));
 if(!response.ok)throw new Error('Video description unavailable. '+providerFailure(response.status));const data=response.data;
 const description=[data.title,data.description].filter(s=>typeof s==='string'&&s.trim()).join('\n');
 if(!description.trim())throw new Error('Video description unavailable');
 const thumbnail=data.thumbnail||data.media?.thumbnailUrl;
 let image_url:string|undefined;try{if(typeof thumbnail==='string')image_url=publicUrl(thumbnail).toString()}catch{}
 return {description:description.trim().slice(0,MAX),image_url};
}
export async function transcript(raw:string,key:string,deadline=Date.now()+15000):Promise<string> {
 deadline=Math.min(deadline,Date.now()+15000);
 const base='https://api.supadata.ai/v1/transcript';
 let r=await providerJson(`${base}?${new URLSearchParams({url:raw,text:'true',mode:'auto'})}`,key,undefined,deadline);
 let data=r.data;
 if(r.status===202 && typeof data.jobId==='string') {
  const id=encodeURIComponent(data.jobId);
  for(let n=0;n<6;n++){await sourcePause(1500,deadline);r=await providerJson(`${base}/${id}`,key,undefined,deadline);data=r.data;if(data.status==='completed')break;if(data.status==='failed')throw new Error('Transcript unavailable');}
 }
 if(!r.ok)throw new Error('Transcript unavailable. '+providerFailure(r.status));
 const content=typeof data.content==='string'?data.content:Array.isArray(data.content)?data.content.map((c:any)=>c.text||'').join(' '):'';
 if(!content.trim())throw new Error('Transcript unavailable');return content.slice(0,MAX);
}
export async function collectEvidence(raw:string,extract:(html:string)=>string,embed:(url:string,signal?:AbortSignal)=>Promise<string>,key?:string):Promise<Evidence> {
 const deadline=Date.now()+SOURCE_BUDGET_MS;
 const u=publicUrl(youtubeWatchUrl(raw));const evidence:Evidence={text:'',sources:[],warnings:[]};
 const isSocial=/(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|fb\.watch)$/.test(u.hostname);
 const page=await readPublic(u.toString(),deadline).catch(()=>null);
 if(isSocial)evidence.video_url=facebookVideoUrl(u.toString(),page||undefined);
 // Facebook's visible page often omits the ingredients. Read only the story
 // belonging to this Reel, before the generic HTML parser removes scripts.
 const facebookCaption=page?facebookRecipeCaption(u.toString(),page):'';
 if(facebookCaption){evidence.text='Facebook Reel caption:\n'+facebookCaption+'\n';evidence.sources.push('Facebook Reel caption');}
 let caption='';
 try{caption=await embed(u.toString(),sourceSignal(deadline,8000));}catch{}
 if(caption){evidence.text+=caption+'\n';evidence.sources.push('Post title/caption');}
 let hasVideoDescription=false;
 if(page){const videoDescription=/(^|\.)youtube\.com$/.test(u.hostname)?youtubeDescription(page.html):'';
 if(videoDescription){hasVideoDescription=true;evidence.text+='Full video description:\n'+videoDescription+'\n';evidence.sources.push('YouTube full description');}
 // Once the exact Reel caption is known, generic page text/links may belong to
 // recommended posts. Keep those out of this recipe's evidence.
 const pageText=facebookCaption?'':extract(page.html);
 const structured=facebookCaption?'':recipeStructuredText(page.html);
 if(structured||pageText){evidence.text+=(structured?'Recipe structured data:\n'+structured:pageText)+'\n';evidence.sources.push(structured?'Recipe website structured data':'Public page text/caption');}
 const image=page.html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];if(image){try{evidence.image_url=publicUrl(image.replace(/&amp;/g,'&')).toString();}catch{}}
 // Only follow links explicitly identified as recipes, not arbitrary navigation.
 const links=facebookCaption?[]:[...page.html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].filter(m=>/recipe|ingredients|full instructions/i.test(m[2])).map(m=>m[1]);
 const plainLinks=[...(facebookCaption+' '+caption+' '+videoDescription+' '+pageText).matchAll(/https:\/\/[^\s<>"']+/g)].map(m=>m[0]).filter(s=>/recipe|cook|food/i.test(s));
 const targets=[...new Set([...links,...plainLinks].map(s=>{try{return publicUrl(new URL(s.replace(/&amp;/g,'&'),page.url).toString()).toString();}catch{return '';}}))].filter(s=>s && s!==page.url && !/(youtube|instagram|tiktok|facebook)\.com/.test(new URL(s).hostname)).slice(0,2);
 const linked=await Promise.all(targets.map(async target=>{try{const p=await readPublic(target,deadline);const schema=recipeStructuredText(p.html);return {text:schema||extract(p.html),url:p.url};}catch{return null;}}));
 for(const p of linked)if(p){evidence.text+='\nLinked recipe website ('+p.url+'):\n'+p.text.slice(0,12000);evidence.sources.push('Linked recipe website');}
 }
 // A target-matched caption is sent straight to extraction. If it is incomplete,
 // the handler still requests actual video analysis; do not pre-emptively wait
 // for metadata and generated audio for every readable Facebook recipe.
 if(!hasVideoDescription && !facebookCaption && isSocial){
  if(key){try{const metadata=await videoMetadata(evidence.video_url||u.toString(),key,deadline);evidence.text='Video post metadata:\n'+metadata.description+'\n'+evidence.text;evidence.sources.push('Video description service');if(metadata.image_url)evidence.image_url=metadata.image_url;}catch(e){evidence.warnings.push('The full video description could not be read. Paste its ingredient list and directions.'+(e instanceof Error?' '+e.message:''));}}
  else evidence.warnings.push('The full video description is unavailable from this server. Paste the recipe description to continue.');
 }
 if(isSocial&&!facebookCaption){if(key){try{evidence.text+='\nVideo transcript:\n'+await transcript(evidence.video_url||u.toString(),key,deadline);evidence.sources.push('Video transcript');}catch(e){evidence.warnings.push('Video audio could not be read. Add the caption or a screenshot if details are missing.'+(e instanceof Error?' '+e.message:''));}}else evidence.warnings.push('Video audio is unavailable for this import. Add the caption or a screenshot if details are missing.');}
 evidence.text=evidence.text.slice(0,48000);if(!evidence.sources.length)evidence.warnings.push('The post could not be read. Paste its recipe caption or upload a screenshot.');
 return evidence;
}
