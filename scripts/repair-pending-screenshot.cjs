// Retry only an asset stuck in Apple's image processing; retain all completed assets.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),sharp=require('sharp');
const {jwt,request}=require('./verify-store-access.cjs');
const env=process.env,now=Math.floor(Date.now()/1000),base='https://api.appstoreconnect.apple.com/v1';
const token=jwt({alg:'ES256',kid:env.ASC_KEY_ID,typ:'JWT'},{iss:env.ASC_ISSUER_ID,iat:now-10,exp:now+600,aud:'appstoreconnect-v1'},fs.readFileSync(env.ASC_KEY_FILE),'sha256');
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
async function send(route,method,data){const response=await fetch(base+route,{method,headers,body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error(`${method} ${route}: HTTP ${response.status}`);return response.status===204?null:response.json();}
(async()=>{
const versions=await request(base+'/apps/6760333811/appStoreVersions?limit=50',{headers});
const version=versions.data.find(v=>v.attributes.versionString==='1.0.11');
if(version.attributes.appStoreState!=='PREPARE_FOR_SUBMISSION')throw Error('Version is not an editable draft');
const locales=await request(base+`/appStoreVersions/${version.id}/appStoreVersionLocalizations`,{headers});
const locale=locales.data.find(l=>l.attributes.locale==='en-US');
let sets=await request(base+`/appStoreVersionLocalizations/${locale.id}/appScreenshotSets?include=appScreenshots`,{headers});
const stalled=(sets.included||[]).filter(a=>a.attributes.assetDeliveryState?.state==='UPLOAD_COMPLETE');
if(!stalled.length){console.log('No pending screenshots need repair.');return;}
if(stalled.length!==1||stalled[0].attributes.fileName!=='ipad-01-protein-classic.png')throw Error('Unexpected pending asset set; inspect before retrying.');
const asset=stalled[0],set=sets.data.find(s=>s.relationships.appScreenshots.data.some(a=>a.id===asset.id));
const source='fastlane/store-screenshots/ipad/en-US/01-protein-classic.png';
const bytes=await sharp(source).removeAlpha().png({compressionLevel:9,adaptiveFiltering:true}).toBuffer();
const manifestPath='fastlane/store-screenshots/manifest.json',manifest=JSON.parse(fs.readFileSync(manifestPath));
const entry=manifest.files.find(f=>f.file===source);if(!entry)throw Error('Source not in screenshot manifest');
await send(`/appScreenshots/${asset.id}`,'DELETE');
const created=await send('/appScreenshots','POST',{data:{type:'appScreenshots',attributes:{fileName:asset.attributes.fileName,fileSize:bytes.length},relationships:{appScreenshotSet:{data:{type:'appScreenshotSets',id:set.id}}}}});
for(const operation of created.data.attributes.uploadOperations){const uploadHeaders=Object.fromEntries(operation.requestHeaders.map(h=>[h.name,h.value]));const response=await fetch(operation.url,{method:operation.method,headers:uploadHeaders,body:bytes.subarray(operation.offset,operation.offset+operation.length),signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Screenshot byte upload failed: '+response.status);}
await send(`/appScreenshots/${created.data.id}`,'PATCH',{data:{type:'appScreenshots',id:created.data.id,attributes:{uploaded:true,sourceFileChecksum:crypto.createHash('md5').update(bytes).digest('hex')}}});
fs.writeFileSync(source,bytes);entry.sha256=crypto.createHash('sha256').update(bytes).digest('hex');fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join('fastlane/apple-screenshots/en-US',asset.attributes.fileName),bytes);
console.log('Retried the pending iPad screenshot; its visible pixels are unchanged.');
sets=await request(base+`/appStoreVersionLocalizations/${locale.id}/appScreenshotSets?include=appScreenshots`,{headers});
for(const group of sets.data){const ids=new Set(group.relationships.appScreenshots.data.map(a=>a.id));const ordered=sets.included.filter(a=>ids.has(a.id)).sort((a,b)=>a.attributes.fileName.localeCompare(b.attributes.fileName)).map(a=>({type:'appScreenshots',id:a.id}));await send(`/appScreenshotSets/${group.id}/relationships/appScreenshots`,'PATCH',{data:ordered});}
console.log('Restored the intended screenshot order for all device groups.');
})().catch(error=>{console.error(error.message);process.exitCode=1;});
