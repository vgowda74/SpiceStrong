// Reissue only the Share Extension profile after its App Group is linked.
// Private key and provisioning contents stay in memory and are never printed.
const fs=require('node:fs'),path=require('node:path');
const {jwt,request}=require('../scripts/verify-store-access.cjs');
const cli=path.join(process.env.APPDATA,'npm/node_modules/eas-cli');
const {createGraphqlClient}=require(path.join(cli,'build/commandUtils/context/contextUtils/createGraphqlClient'));
const api=require(path.join(cli,'build/credentials/ios/api/GraphqlClient'));
const {AppStoreConnectApiKeyQuery}=require(path.join(cli,'build/graphql/queries/AppStoreConnectApiKeyQuery'));
const gql=require(path.join(cli,'node_modules/graphql-tag'));
function profileXml(content){const binary=Buffer.from(content,'base64').toString('utf8');const start=binary.indexOf('<?xml'),end=binary.indexOf('</plist>');if(start<0||end<0)throw Error('Profile XML was not found');return binary.slice(start,end+8);}
(async()=>{
const client=createGraphqlClient({accessToken:process.env.EXPO_TOKEN});
const response=await client.query(gql`query SigningAccount { app { byFullName(fullName: "@vgowda74/SpiceStrong") { id ownerAccount { id name } iosAppCredentials { appStoreConnectApiKeyForSubmissions { id } } } } }`,{}).toPromise();
if(response.error)throw response.error;
const app=response.data.app.byFullName;
const lookup={account:app.ownerAccount,projectName:'SpiceStrong',bundleIdentifier:'com.spicestrong.app.share-extension'};
const current=await api.getProvisioningProfileAsync(client,lookup,'APP_STORE');
if(!current)throw Error('Share Extension provisioning profile was not found in EAS');
if(profileXml(current.provisioningProfile).includes('<string>group.group.com.spicestrong.app</string>')){console.log('Current Share Extension profile already contains the required App Group.');return;}
const keyId=app.iosAppCredentials.find(c=>c.appStoreConnectApiKeyForSubmissions)?.appStoreConnectApiKeyForSubmissions.id;
if(!keyId)throw Error('Existing EAS signing API key was not found');
const key=await AppStoreConnectApiKeyQuery.getByIdAsync(client,keyId),now=Math.floor(Date.now()/1000);
const token=jwt({alg:'ES256',kid:key.keyIdentifier,typ:'JWT'},{iss:key.issuerIdentifier,iat:now-10,exp:now+600,aud:'appstoreconnect-v1'},key.keyP8,'sha256');
const base='https://api.appstoreconnect.apple.com/v1',headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
const original=await request(base+`/profiles/${current.developerPortalIdentifier}?include=bundleId,certificates`,{headers});
if(process.argv.includes('--inspect')){
const bundle=original.included?.find(item=>item.type==='bundleIds');
const caps=await request(base+`/bundleIds/${original.data.relationships.bundleId.data.id}/bundleIdCapabilities`,{headers});
console.log(JSON.stringify({bundleIdentifier:bundle?.attributes.identifier,capabilities:caps.data.map(c=>c.attributes.capabilityType)}));return;
}
const created=await request(base+'/profiles',{method:'POST',headers,body:JSON.stringify({data:{type:'profiles',attributes:{name:'SpiceStrong Share Extension AppStore '+new Date().toISOString(),profileType:'IOS_APP_STORE'},relationships:{bundleId:{data:original.data.relationships.bundleId.data},certificates:{data:original.data.relationships.certificates.data}}}})});
const content=created.data.attributes.profileContent;
if(!profileXml(content).includes('<string>group.group.com.spicestrong.app</string>')){
const xml=profileXml(content),groupArray=xml.match(/<key>com\.apple\.security\.application-groups<\/key>\s*<array>([\s\S]*?)<\/array>/);
const actualGroups=groupArray?[...groupArray[1].matchAll(/<string>([^<]+)<\/string>/g)].map(m=>m[1]):[];
console.log(JSON.stringify({profileId:created.data.id,actualAppGroups:actualGroups}));
throw Error('The regenerated profile still lacks the expected shared App Group; no paid build was queued.');
}
await api.updateProvisioningProfileAsync(client,current.id,{developerPortalIdentifier:created.data.id,appleProvisioningProfile:content});
console.log('Share Extension profile refreshed in EAS and verified to include group.group.com.spicestrong.app.');
})().catch(error=>{console.error(error.message?.startsWith('[GraphQL]')?'EAS rejected the profile attachment; profile contents have been omitted.':error.message);process.exitCode=1;});
