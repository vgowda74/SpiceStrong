import path from 'node:path';import fs from 'node:fs';import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../..');
const modules=path.join(root,'node_modules');
export default {root:here,server:{host:'127.0.0.1',port:5193,strictPort:true,fs:{allow:[root]}},
resolve:{alias:[{find:'@',replacement:root},{find:/^react-native$/,replacement:path.join(modules,'react-native-web')},{find:/^react-dom(.*)$/,replacement:path.join(modules,'react-dom$1')},{find:/^react(\/.*)?$/,replacement:path.join(root,'node_modules/react$1')},{find:/^@react-navigation\/native$/,replacement:path.join(here,'native.tsx')},{find:/^react-native-health-connect$/,replacement:path.join(here,'native.tsx')}]},
plugins:[{name:'mobile-source-renderer',enforce:'pre',
resolveId(id,importer){
if(id.startsWith('\0service:'))return id;
if(/\/(pantryService|fitnessProfileService|dietaryService|recipeNavigationCache|trackerMealCards)(?:\.ts)?$/.test(id))return;
if(importer&&importer.replaceAll('\\','/').includes('/services/')&&id.startsWith('./'))return '\0service:'+path.resolve(path.dirname(importer),id);
if(id==='@react-native-async-storage/async-storage')return path.join(here,'storage.ts');
if(id==='react-native-svg')return path.join(here,'svg.tsx');
if(id.startsWith('@expo/vector-icons'))return path.join(here,'icons.tsx');
if(id==='expo-router'||id==='expo-image'||id==='expo-linear-gradient'||id==='react-native-safe-area-context'||id==='react-native-view-shot'||id.startsWith('expo-')||/\/AuthProvider$/.test(id))return path.join(here,'native.tsx');
if((id.includes('/services/')||id.startsWith('../../services/')||id.startsWith('../services/'))&&importer){const absolute=id.startsWith('@/')?path.join(root,id.slice(2)):path.resolve(path.dirname(importer),id);return '\0service:'+absolute;}
},
load(id){if(!id.startsWith('\0service:'))return;let file=id.slice(9);if(!path.extname(file))file+='.ts';const normalized=file.replaceAll('\\','/');const source=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';const names=new Set([...source.matchAll(/export\s+(?:async\s+)?(?:function|const|class)\s+(\w+)/g)].map(m=>m[1]));
let code=`import imageUrls from '${path.join(here,'recipe-image-map.json').replaceAll('\\','/')}';import {BUILTIN_RECIPES} from '${path.join(root,'src/data/builtInRecipes.ts').replaceAll('\\','/')}';import {previewWorkoutPlan,previewWorkoutSession} from '${path.join(here,'native.tsx').replaceAll('\\','/')}';`;for(const name of names){if(name==='supabase')code+=`export const supabase={auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})})})};`;
else if(normalized.endsWith('/services/workoutPlannerService.ts')){
if(name==='getWorkoutPlans')code+=`export const ${name}=async()=>[previewWorkoutPlan];`;
else if(name==='getWorkoutHistory')code+=`export const ${name}=async()=>[];`;
else if(['getActiveWorkout','getWorkoutSession','startWorkout'].includes(name))code+=`export const ${name}=async()=>previewWorkoutSession;`;
else if(name==='getWorkoutPlan')code+=`export const ${name}=async()=>previewWorkoutPlan;`;
else code+=`export const ${name}=async()=>null;`;
}
else if(normalized.endsWith('/services/workoutCalendarService.ts')&&name==='getScheduledWorkoutVideos')code+=`export const ${name}=async()=>[];`;
else if(normalized.endsWith('/services/dailyStepsService.ts')&&name==='readDailySteps')code+=`export const ${name}=async()=>({status:'ready',count:8340});`;
else if(normalized.endsWith('/services/dailySleepService.ts')&&name==='readDailySleep')code+=`export const ${name}=async()=>({status:'ready',minutes:450});`;
else if(normalized.endsWith('/services/trackerSupplementService.ts')&&name==='getTrackerSupplements')code+=`export const ${name}=async()=>[{id:'vitamin-d3',name:'Vitamin D3',dose:'2,000 IU'},{id:'omega-3',name:'Omega-3',dose:'1,000 mg'},{id:'multivitamin',name:'Multivitamin'}];`;
else if(normalized.endsWith('/services/trackerSupplementService.ts')&&name==='getTrackerSupplementLog')code+=`export const ${name}=async()=>({checkedIds:['vitamin-d3']});`;
else if(name==='accountPreferences')code+="export {default as accountPreferences} from '/storage.ts';";
else if(name==='accountId')code+="export const accountId=async()=>'store-preview';";
else if(name==='watchBuilderImages')code+="export const watchBuilderImages=()=>()=>{};";
else if(name==='listRecords')code+="export const listRecords=async()=>[];";
else if(name==='readRecord')code+="import fixtureStorage from '/storage.ts';export const readRecord=async(owner,kind,id)=>kind==='profile' && id==='fitness' ? JSON.parse(await fixtureStorage.getItem('spicestrong_fitness_profile')) : null;";
else if(name==='trackerDateKey')code+="export const trackerDateKey=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');";
else if(name==='fetchRecipeById')code+=`export const ${name}=async(id)=>BUILTIN_RECIPES.find(recipe=>recipe.id===id)??null;`;
else if(name==='fetchRecipesByProtein')code+=`export const ${name}=async(proteinId)=>({recipes:BUILTIN_RECIPES.filter(r=>imageUrls[r.id]&&(proteinId==='all'||r.proteinId===proteinId)),refresh:Promise.resolve(null)});`;
else if(name==='getRecipeImageUrls'||name==='getCachedRecipeImageUrls')code+=`export const ${name}=async(id)=>({heroUrl:imageUrls[id]||null,stepUrls:{}});`;
else if(name==='isAdmin')code+=`export const ${name}=async()=>false;`;
else if(name==='isAdminDeviceId'||name==='needsRecipeNutrition')code+=`export const ${name}=()=>false;`;
else if(name==='getMealPlanForDate')code+=`export const ${name}=async(date)=>[{id:'sample-lunch',date,slot:'lunch_dinner',recipeId:'spicestrong-pepper-chicken',recipeName:'SpiceStrong Pepper Chicken',proteinName:'Chicken',proteinEmoji:'🍗',servingCount:2,loggedServings:1,consumptionStatus:'consumed'}];`;
else if(name==='SLOT_LABELS')code+=`export const ${name}={breakfast:'Breakfast',lunch_dinner:'Lunch / Dinner',snack_dessert:'Snack / Dessert',others:'Others'};`;
else if(name==='isMealConsumed')code+=`export const ${name}=entry=>entry.consumptionStatus==='consumed';`;
else if(name==='readHealthCalories')code+=`export const ${name}=async()=>({status:'ready',calories:380});`;
else if(name==='healthProvider')code+=`export const ${name}='Health';`;
else if(name==='getDietaryRestrictions')code+=`export const ${name}=async()=>[];`;
else if(name==='getCuratedRecipeCount')code+=`export const ${name}=async()=>225;`;
else code+=`export const ${name}=async()=>null;`;}
return code+'export default {};';},
transform(code,id){
if(id.replaceAll('\\','/').endsWith('/src/prompts/recipeImagePrompts.js'))return {code:code.replace('module.exports = {','export {'),map:null};
if(!id.replaceAll('\\','/').startsWith(root.replaceAll('\\','/'))||id.includes('node_modules')||! /\.[tj]sx?$/.test(id))return;let imports='',n=0;code=code.replace(/require\(['"]([^'"]+\.(?:png|jpg|jpeg|webp|ttf|mp4))['"]\)/g,(_,asset)=>{const key='previewAsset'+n++;imports+=`import ${key} from '${asset}';\n`;return `{uri:${key}}`});return imports?{code:imports+code,map:null}:null;}
}]};
