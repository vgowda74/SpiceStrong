const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const base = path.join(process.env.APPDATA, 'npm/node_modules/eas-cli');
const SessionManager = require(path.join(base, 'build/user/SessionManager')).default;
const { createGraphqlClient } = require(path.join(base, 'build/commandUtils/context/contextUtils/createGraphqlClient'));
const { AppStoreConnectApiKeyQuery } = require(path.join(base, 'build/graphql/queries/AppStoreConnectApiKeyQuery'));
const gql = require(path.join(base, 'node_modules/graphql-tag'));
(async () => {
  const manager = new SessionManager();
  const client = createGraphqlClient({accessToken:manager.getAccessToken(),sessionSecret:manager.getSessionSecret()});
  const result = await client.query(gql`query SigningInspection { app { byFullName(fullName: "@vgowda74/SpiceStrong") { iosAppCredentials { appStoreConnectApiKeyForSubmissions { id } } } } }`,{}).toPromise();
  if(result.error) throw result.error;
  const id=result.data.app.byFullName.iosAppCredentials.find(c=>c.appStoreConnectApiKeyForSubmissions).appStoreConnectApiKeyForSubmissions.id;
  const key=await AppStoreConnectApiKeyQuery.getByIdAsync(client,id);
  const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const now=Math.floor(Date.now()/1000);
  const body=enc({alg:'ES256',kid:key.keyIdentifier,typ:'JWT'})+'.'+enc({iss:key.issuerIdentifier,iat:now-20,exp:now+600,aud:'appstoreconnect-v1'});
  const token=body+'.'+crypto.sign('sha256',Buffer.from(body),{key:key.keyP8,dsaEncoding:'ieee-p1363'}).toString('base64url');
  if (process.argv[2] === 'repair-main-profile') {
    const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
    const read=async url=>{const r=await fetch('https://api.appstoreconnect.apple.com/v1/'+url,{headers});if(!r.ok)throw new Error('Apple signing lookup failed: '+r.status);return r.json();};
    const lookup=await client.query(gql`query MainSigningRepair { app { byFullName(fullName:"@vgowda74/SpiceStrong") { iosAppCredentials { appleAppIdentifier { bundleIdentifier } iosAppBuildCredentialsList(filter:{iosDistributionType:AD_HOC}) { provisioningProfile { id developerPortalIdentifier } } } } } }`,{}).toPromise();
    if(lookup.error)throw lookup.error;
    const app=lookup.data.app.byFullName.iosAppCredentials.find(c=>c.appleAppIdentifier.bundleIdentifier==='com.spicestrong.app');
    const stored=app.iosAppBuildCredentialsList[0].provisioningProfile;
    const bundles=await read('bundleIds?filter[identifier]=com.spicestrong.app');
    const bundle=bundles.data.find(b=>b.attributes.identifier==='com.spicestrong.app');
    if(!bundle)throw new Error('Exact app identifier missing');
    const [certificates,devices]=await Promise.all([read('profiles/'+stored.developerPortalIdentifier+'/certificates'),read('profiles/'+stored.developerPortalIdentifier+'/devices')]);
    const response=await fetch('https://api.appstoreconnect.apple.com/v1/profiles',{method:'POST',headers,body:JSON.stringify({data:{type:'profiles',attributes:{name:'SpiceStrong HealthKit AdHoc '+Date.now(),profileType:'IOS_APP_ADHOC'},relationships:{bundleId:{data:{type:'bundleIds',id:bundle.id}},certificates:{data:certificates.data.map(c=>({type:'certificates',id:c.id}))},devices:{data:devices.data.map(d=>({type:'devices',id:d.id}))}}}})});
    const created=await response.json();
    if(!response.ok)throw new Error('Profile creation failed: '+response.status+' '+JSON.stringify(created.errors?.map(e=>e.detail)));
    const profile=created.data;
    const decoded=Buffer.from(profile.attributes.profileContent,'base64').toString('utf8');
    const plist=require(path.join(base,'node_modules/@expo/plist')).default;
    const parsed=plist.parse(decoded.slice(decoded.indexOf('<?xml'),decoded.indexOf('</plist>')+8));
    if(parsed.Entitlements['com.apple.developer.healthkit']!==true || parsed.Entitlements['application-identifier']!=='6WQM3SCMTQ.com.spicestrong.app')throw new Error('Generated profile failed HealthKit validation');
    const mutation=require(path.join(base,'build/credentials/ios/api/graphql/mutations/AppleProvisioningProfileMutation')).AppleProvisioningProfileMutation;
    await mutation.updateAppleProvisioningProfileAsync(client,stored.id,{appleProvisioningProfile:profile.attributes.profileContent,developerPortalIdentifier:profile.id});
    console.log(JSON.stringify({profileId:profile.id,applicationId:parsed.Entitlements['application-identifier'],healthKit:true,updatedEas:true}));
    return;
  }
  if (['capabilities', 'enable-healthkit'].includes(process.argv[2])) {
    const bundles = await (await fetch('https://api.appstoreconnect.apple.com/v1/bundleIds?filter[identifier]=com.spicestrong.app', {headers:{Authorization:'Bearer '+token}})).json();
    const matched = bundles.data.find(item => item.attributes.identifier === 'com.spicestrong.app');
    if (!matched) throw new Error('Exact main app bundle identifier not found');
    const bundleId = matched.id;
    if (process.argv[2] === 'enable-healthkit') {
      const response = await fetch('https://api.appstoreconnect.apple.com/v1/bundleIdCapabilities', {
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({data:{type:'bundleIdCapabilities',attributes:{capabilityType:'HEALTHKIT'},relationships:{bundleId:{data:{type:'bundleIds',id:bundleId}}}}})
      });
      const result=await response.json();
      console.log(JSON.stringify({action:'enable-healthkit',status:response.status,errors:result.errors?.map(e=>({code:e.code,detail:e.detail}))}));
    }
    const caps = await (await fetch('https://api.appstoreconnect.apple.com/v1/bundleIds/'+bundleId+'/bundleIdCapabilities', {headers:{Authorization:'Bearer '+token}})).json();
    console.log(JSON.stringify({bundleId, capabilities:caps.data.map(c=>({id:c.id,...c.attributes}))}));
    return;
  }
  for(const profileId of (process.argv.length > 2 ? process.argv.slice(2) : ['532ZA9TVU4','C3P844VPRC'])) {
    const response=await fetch('https://api.appstoreconnect.apple.com/v1/profiles/'+profileId,{headers:{Authorization:'Bearer '+token}});
    const data=await response.json();
    if(!response.ok) {console.log(JSON.stringify({profileId,status:response.status}));continue;}
    const text=Buffer.from(data.data.attributes.profileContent,'base64').toString('utf8');
    const start=text.indexOf('<?xml');const end=text.indexOf('</plist>',start);
    const plist=require(path.join(base,'node_modules/@expo/plist')).default;
    const parsed=plist.parse(text.slice(start,end+8));
    console.log(JSON.stringify({profileId,name:data.data.attributes.name,applicationId:parsed.Entitlements['application-identifier'],healthKit:parsed.Entitlements['com.apple.developer.healthkit']===true,appGroups:parsed.Entitlements['com.apple.security.application-groups']||[],state:data.data.attributes.profileState}));
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
