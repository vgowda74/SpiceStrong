const fs=require('node:fs'),path=require('node:path');
const {coachingAdmin}=require('./lib/workoutCoachingAdmin.cjs');
const dir=path.resolve(__dirname,'../output/recipe-expansion-2026-12-04');
(async()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))),admin=await coachingAdmin();
 const {data:rows,error}=await admin.client.from('recipes').select('id,name,is_active,is_published,ingredients,steps,nutrition,recipe_images(image_type,step_index,storage_url)').in('id',manifest.rows.map(r=>r.id));
 if(error||rows.length!==24)throw Error('Expected all 24 published records');
 const urls=[];
 for(const row of rows){
  const key=manifest.rows.find(r=>r.id===row.id).key,draft=JSON.parse(fs.readFileSync(path.join(dir,key+'.json')));
  const images=JSON.parse(fs.readFileSync(path.join(dir,'images',key,'manifest-v2.json')));
  if(!row.is_active||!row.is_published||row.name!==draft.title||!images.reviewed)throw Error('Publication or review mismatch');
  if(JSON.stringify(row.steps)!==JSON.stringify(draft.steps))throw Error('Stored directions differ from review');
  for(const field of ['calories','proteinG','carbsG','fatG'])if(row.nutrition[field]!==draft.perServing[field])throw Error('Nutrition mismatch');
  if(row.ingredients._servingBasis.ingredients!==draft.portions||row.ingredients._servingBasis.nutrition!==draft.portions)throw Error('Portion denominator mismatch');
  if(draft.mealPrep&&row.ingredients._mealPrep?.portions!==5)throw Error('Meal-prep container mismatch');
  if(row.recipe_images.length!==draft.steps.length+1)throw Error('Image count mismatch');
  for(const image of images.rows){
   if(!row.recipe_images.some(r=>r.image_type===(image.index<0?'hero':'step')&&r.step_index===(image.index<0?null:image.index)&&r.storage_url===image.publicUrl))throw Error('Published image differs from reviewed image');
   urls.push(image.publicUrl);
  }
 }
 for(let i=0;i<urls.length;i+=8)await Promise.all(urls.slice(i,i+8).map(async url=>{
  const response=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(20000)});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Published image is not readable');
 }));
 const result={verifiedAt:new Date().toISOString(),published:true,salads:20,mealPrep:4,recipes:24,images:urls.length,publicImageChecks:'passed',directionsAndPortions:'matched reviewed drafts',nutrition:'ingredient-based estimates; not kitchen tested'};
 fs.writeFileSync(path.join(dir,'final-publication-verification.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));
})().catch(e=>{console.error(e.message);process.exitCode=1});
