const path=require('node:path');
const cli=path.join(process.env.APPDATA,'npm/node_modules/eas-cli');
const apple=require(path.join(cli,'node_modules/@expo/apple-utils'));
const {syncCapabilitiesForEntitlementsAsync}=require(path.join(cli,'build/credentials/ios/appstore/bundleIdCapabilities'));
const {syncCapabilityIdentifiersForEntitlementsAsync}=require(path.join(cli,'build/credentials/ios/appstore/capabilityIdentifiers'));
(async()=>{
const state=await apple.Auth.tryRestoringAuthStateFromUserCredentialsAsync({username:'v_gowda@yahoo.com',teamId:'6WQM3SCMTQ'},{autoResolveProvider:true});
if(!state)throw Error('Apple developer web session needs renewed sign-in to link the App Group.');
const bundle=await apple.BundleId.findAsync(state.context,{identifier:'com.spicestrong.app.share-extension'});
if(!bundle)throw Error('Share Extension bundle identifier was not found.');
const entitlements={'com.apple.security.application-groups':['group.group.com.spicestrong.app']};
await syncCapabilitiesForEntitlementsAsync(bundle,entitlements);
await syncCapabilityIdentifiersForEntitlementsAsync(bundle,entitlements);
console.log('Share Extension App Groups capability and existing shared group linked.');
})().catch(error=>{console.error(error.message);process.exitCode=1;});
