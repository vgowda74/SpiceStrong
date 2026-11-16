// Render the current React Native screens with offline recipe fixtures.
// These are code-rendered UI previews, not device/simulator captures.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const renderer=path.join(root,'_internal/store-renderer');
const sibling=path.resolve(root,'../SpiceChef/_internal');
const {chromium}=require(require.resolve('playwright',{paths:[renderer,path.join(sibling,'screenshot-renderer')]}));
const scenes=[['01-discover','protein','performance'],['02-recipes','recipes','performance'],['03-recipe-details','recipe','performance'],['04-guided-cooking','cook','performance'],['05-ingredients','checklist','performance'],['06-meal-tracker','mealplan','performance'],['07-spicebuilder','builder','performance'],['08-fitness-targets','fitness','performance'],['09-pantry','pantry','performance'],['10-groceries','grocery','performance']];
const devices=[{name:'iphone',width:430,height:932,scale:3},{name:'iphone-medium',width:402,height:874,scale:3},{name:'ipad',width:1024,height:1366,scale:2},{name:'android',width:432,height:960,scale:2.5}].filter(d=>!process.argv[2]||d.name===process.argv[2]);
(async()=>{
const {createServer}=await import(pathToFileURL(require.resolve('vite',{paths:[renderer,path.join(sibling,'website-publish')]})));
const server=await createServer({configFile:path.join(root,'_internal/store-renderer/vite.config.mjs')});let browser;
const manifestPath=path.join(root,'fastlane/store-screenshots/manifest.json');
const manifest=process.argv[2]&&fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath)):{source:'Current SpiceStrong React Native components rendered with React Native Web',sample_data:true,files:[]};
manifest.files=manifest.files.filter(f=>!devices.some(d=>d.name===f.device));
try{await server.listen();browser=await chromium.launch({channel:'chrome',headless:true});
for(const device of devices)for(const [name,scene,theme]of scenes){
const screen=device.name==='android'&&scene==='protein'?'home':scene;
if(device.name==='android'&&['checklist','fitness'].includes(screen))continue;
const page=await browser.newPage({viewport:{width:device.width,height:device.height},deviceScaleFactor:device.scale});const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.goto(`http://127.0.0.1:5193/?screen=${screen}&theme=${theme}`);
await page.waitForFunction(()=>window.previewReady===true,{timeout:30000});
await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(1600);
if(screen==='fitness'){
  for(let step=0;step<7;step++)await page.getByText('Continue',{exact:true}).last().click();
  await page.getByText('Calculate My Targets',{exact:true}).click();
  await page.getByText('Save & Done',{exact:true}).waitFor();
}
// React Native Web does not implement native Text.adjustsFontSizeToFit.
await page.evaluate(()=>{for(const el of document.querySelectorAll('div')){if(el.textContent?.startsWith("What's Your ")&&el.children.length===1&&el.scrollWidth>el.clientWidth){let size=parseFloat(getComputedStyle(el).fontSize);while(el.scrollWidth>el.clientWidth&&size>20){size-=0.5;el.style.fontSize=size+'px';}}}});
if(errors.length)throw Error(name+': '+errors.join('; '));
if(await page.getByText(/Recipe not found|recipe could not be opened|could not load recipe|recipe is unavailable/i).count())throw Error(name+': recipe fixture missing');
const directory=path.join(root,'fastlane/store-screenshots',device.name,'en-US');fs.mkdirSync(directory,{recursive:true});
const file=path.join(directory,name+'.png');await sharp(await page.screenshot()).removeAlpha().png().toFile(file);
const meta=await sharp(file).metadata();manifest.files.push({file:path.relative(root,file).replaceAll('\\','/'),device:device.name,screen,theme,width:meta.width,height:meta.height,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});
console.log(`Rendered ${device.name} ${name} ${meta.width}x${meta.height}`);await page.close();}
fs.writeFileSync(path.join(root,'fastlane/store-screenshots/manifest.json'),JSON.stringify(manifest,null,2)+'\n');
}finally{if(browser)await browser.close();await server.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
