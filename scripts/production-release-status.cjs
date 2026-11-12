const fs=require('node:fs'),path=require('node:path');
const {jwt,request}=require('./verify-store-access.cjs');
const env=process.env;
(async()=>{
const now=Math.floor(Date.now()/1000);
const token=jwt({alg:'ES256',kid:env.ASC_KEY_ID,typ:'JWT'},{iss:env.ASC_ISSUER_ID,iat:now-10,exp:now+600,aud:'appstoreconnect-v1'},fs.readFileSync(env.ASC_KEY_FILE),'sha256');
const headers={Authorization:`Bearer ${token}`};
const base='https://api.appstoreconnect.apple.com/v1';
const versions=await request(base+'/apps/6760333811/appStoreVersions?limit=50',{headers});
const version=versions.data.find(v=>v.attributes.versionString==='1.0.11');
if(version){
console.log(JSON.stringify({appleVersion:version.attributes.versionString,id:version.id,state:version.attributes.appStoreState,releaseType:version.attributes.releaseType}));
const locales=await request(base+`/appStoreVersions/${version.id}/appStoreVersionLocalizations`,{headers});
for(const locale of locales.data){const sets=await request(base+`/appStoreVersionLocalizations/${locale.id}/appScreenshotSets?include=appScreenshots`,{headers});console.log(JSON.stringify({locale:locale.attributes.locale,sets:sets.data.map(set=>({display:set.attributes.screenshotDisplayType,count:set.relationships.appScreenshots.data.length})),assetsNotReady:(sets.included||[]).filter(asset=>asset.attributes.assetDeliveryState?.state!=='COMPLETE').map(asset=>({file:asset.attributes.fileName,state:asset.attributes.assetDeliveryState?.state,errors:asset.attributes.assetDeliveryState?.errors}))}));}
try{const review=await request(base+`/appStoreVersions/${version.id}/appStoreReviewDetail`,{headers});console.log(JSON.stringify({reviewContactPresent:!!(review.data.attributes.contactEmail&&review.data.attributes.contactPhone),demoAccountRequired:review.data.attributes.demoAccountRequired,demoAccountProvided:!!review.data.attributes.demoAccountName}));}catch(error){console.log('Review details: '+error.message);}
}
const stateFile='output/production-release-builds.json';
if(fs.existsSync(stateFile)){
const cli=path.join(env.APPDATA,'npm/node_modules/eas-cli');
const {createGraphqlClient}=require(path.join(cli,'build/commandUtils/context/contextUtils/createGraphqlClient'));
const {BuildQuery}=require(path.join(cli,'build/graphql/queries/BuildQuery'));
const client=createGraphqlClient({accessToken:env.EXPO_TOKEN});
for(const [platform,saved]of Object.entries(JSON.parse(fs.readFileSync(stateFile)))){
const build=await BuildQuery.withSubmissionsByIdAsync(client,saved.id,{useCache:false});
console.log(JSON.stringify({platform,id:build.id,status:build.status,version:build.appVersion,number:build.appBuildVersion,error:build.error,submissions:build.submissions?.map(s=>({id:s.id,status:s.status}))}));
if(build.logFiles?.length){try{const response=await fetch(build.logFiles[build.logFiles.length-1]);const logs=await response.text();const phases=[...logs.matchAll(/"phase"\s*:\s*"([A-Z_]+)"/g)].map(m=>m[1]);console.log(platform+' phases: '+[...new Set(phases)].slice(-4).join(', '));if(process.argv.includes('--logs')){const messages=logs.split('\n').flatMap(line=>{try{return [JSON.parse(line).msg||''];}catch{return []}}).filter(m=>/^> Task |^BUILD |^FAILURE|^error:|^e: |^Execution failed/.test(m));console.log(messages.slice(-6).join('\n'));}}catch{}}
}
}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
