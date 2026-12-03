// Draft evidence only. Never approves nutrition totals or publishes recipes.
require('dotenv').config({quiet:true});
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../output/recipe-review-2026-12-01');
const file=path.join(dir,'primary-food-identity-evidence.json');
const saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{source:'Edamam Food Database parser',publicationReady:false,rows:[]};
const queries={chicken:'chicken breast skinless boneless raw',fish:'cod raw',lamb:'lamb leg lean meat raw',goat:'goat raw',pork:'pork tenderloin raw',beef:'beef sirloin lean raw',prawns:'shrimp raw',eggs:'egg whole raw',paneer:'low fat paneer',tofu:'tofu extra firm',soy:'textured vegetable protein dry',beans:'lentils cooked',milk:'Greek yogurt plain nonfat',whey:'whey protein powder chocolate'};
async function main(){
 const app_id=process.env.EDAMAM_FOOD_APP_ID||process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_ID;
 const app_key=process.env.EDAMAM_FOOD_APP_KEY||process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_KEY;
 if(!app_id||!app_key)throw Error('Food Database credentials unavailable');
 for(const [protein,query]of Object.entries(queries)){
  if(saved.rows.some(r=>r.protein===protein&&r.httpStatus===200))continue;
  await new Promise(r=>setTimeout(r,2200));
  const response=await fetch('https://api.edamam.com/api/food-database/v2/parser?'+new URLSearchParams({app_id,app_key,ingr:query,nutritionType:'cooking'}),{signal:AbortSignal.timeout(25000)});
  if(!response.ok){saved.lastError={protein,httpStatus:response.status};fs.writeFileSync(file,JSON.stringify(saved,null,2));console.log('Food identity lookup stopped at HTTP '+response.status);return;}
  const data=await response.json(),seen=new Set();
  const candidates=[...(data.parsed||[]),...(data.hints||[])].flatMap(x=>{const f=x.food;if(!f||seen.has(f.foodId))return[];seen.add(f.foodId);return[{foodId:f.foodId,label:f.label,knownAs:f.knownAs,category:f.category,nutrientsPer100g:f.nutrients}]}).slice(0,6);
  saved.rows=saved.rows.filter(r=>r.protein!==protein);
  saved.rows.push({protein,query,checkedAt:new Date().toISOString(),httpStatus:200,candidates,identityApproved:false,note:'Candidate identity, fat level, preparation state and recipe quantity basis require review. Not a nutrition certification.'});
  fs.writeFileSync(file,JSON.stringify(saved,null,2));console.log(JSON.stringify({protein,candidates:candidates.map(c=>c.label)}));
 }
}
main().catch(()=>{console.error('Food identity lookup failed; cached evidence retained.');process.exitCode=1});
