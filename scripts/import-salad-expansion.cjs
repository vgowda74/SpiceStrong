// Explicit reviewed batch only. Default is read-only; --apply publishes inserts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {coachingAdmin}=require('./lib/workoutCoachingAdmin.cjs');
const {generateRecipeFingerprint}=require('./lib/recipeFingerprint');
const dir=path.resolve(__dirname,'../output/recipe-expansion-2026-12-04');
const sql=v=>"'"+String(v).replace(/'/g,"''")+"'";
const proteins={chicken:['Chicken','🍗'],fish:['Fish','🐟'],prawns:['Prawns','🦐'],pork:['Pork','🥩'],eggs:['Eggs','🥚'],tofu:['Tofu','🧊'],soy:['Soy','🫘'],beans:['Beans','🫘'],milk:['Milk','🥛']};
async function main(){
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
 const ready=manifest.rows.map(e=>JSON.parse(fs.readFileSync(path.join(dir,e.key+'.json')))).filter(r=>r.instructionsReviewed&&r.imagesReviewed&&r.duplicateCheck.semanticReviewed);
 const admin=await coachingAdmin();
 const {data:catalog,error}=await admin.client.from('recipes').select('id,name,fingerprint,ingredients,steps').limit(10000);
 if(error)throw Error('Fresh duplicate check failed');
 const pending=[];
 for(const r of ready){
  if(catalog.some(c=>c.id===r.id))continue;
  const fingerprint=generateRecipeFingerprint(r);
  if(catalog.some(c=>c.name.toLowerCase()===r.title.toLowerCase()||c.fingerprint===fingerprint||generateRecipeFingerprint(c)===fingerprint))throw Error('Duplicate found: '+r.title);
  if(r.ingredients.length!==r.doubledIngredients.length||r.ingredients.some((i,n)=>parseFloat(r.doubledIngredients[n].quantity)!==parseFloat(i.quantity)*2))throw Error('Serving tier mismatch');
  if(![r.perServing.calories,r.perServing.proteinG,r.perServing.carbsG,r.perServing.fatG].every(n=>Number.isFinite(n)&&n>=0)||r.proteinGramsPer100Calories<6.5)throw Error('Nutrition incomplete');
  const key=manifest.rows.find(e=>e.id===r.id).key;
  const imageManifest=JSON.parse(fs.readFileSync(path.join(dir,'images',key,'manifest-v2.json')));
  if(!imageManifest.reviewed||imageManifest.rows.length!==r.steps.length+1||!Array.from({length:r.steps.length},(_,i)=>i).every(i=>imageManifest.rows.some(row=>row.index===i)))throw Error('Image review incomplete');
  const images=[];
  for(const image of imageManifest.rows){
   if(crypto.createHash('sha256').update(fs.readFileSync(image.localFile)).digest('hex')!==image.sha256)throw Error('Reviewed image changed');
   const response=await fetch(image.publicUrl,{method:'HEAD',signal:AbortSignal.timeout(20000)});
   if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Public image unavailable');
   images.push({recipe_id:r.id,image_type:image.index<0?'hero':'step',step_index:image.index<0?null:image.index,storage_url:image.publicUrl});
  }
  const protein=proteins[r.protein];if(!protein)throw Error('Unknown protein category');
  const ingredients={'2-3 servings':r.ingredients.map(({name,quantity})=>({name,quantity})),'4-6 servings':r.doubledIngredients.map(({name,quantity})=>({name,quantity})),_servingBasis:{ingredients:r.portions,nutrition:r.portions}};
  if(r.mealPrep)ingredients._mealPrep={portions:5,coldServing:false,storage:r.storage,reheating:r.steps.at(-1).description,nutritionEstimate:r.perServing};
  const row={id:r.id,name:r.title,protein_id:r.protein,protein_name:protein[0],protein_emoji:protein[1],description:r.description,chef_tip:r.mealPrep?'Freeze later portions promptly; this is not five days of refrigerator storage.':'Keep leafy greens and dressing separate until serving for the best texture.',meal_type:'lunch_dinner',ingredients,steps:r.steps,gradient:['#355A48','#77966A'],nutrition:r.perServing,time_minutes:r.estimatedMinutes,difficulty:'Easy',source:'curated',is_active:true,is_published:true,is_pro:false,status:'ready',cuisine_type:r.cuisine,storage_tags:r.mealPrep?['Meal prep ready','Make ahead','Freezer friendly']:['Salad','Serve chilled'],tags:['high-protein',r.mealPrep?'meal-prep':'salad'],calories:Math.round(r.perServing.calories),protein_g:r.perServing.proteinG,carbs_g:r.perServing.carbsG,fat_g:r.perServing.fatG,...(r.perServing.fiberG===undefined?{}:{fiber_g:r.perServing.fiberG}),serving_size:r.mealPrep?'1 of 5 containers':'1 of 2.5 portions',recipe_source:'SpiceStrong original; ingredient-based nutrition estimate; not kitchen tested',fingerprint,allergen_tags:r.allergens};
  pending.push({r,row,images});
 }
 console.log(JSON.stringify({reviewed:ready.length,missing:pending.length,applying:process.argv.includes('--apply')}));
 if(!process.argv.includes('--apply'))return;
 if(pending.length){
  const statements=['BEGIN;'];
  for(const {row,images} of pending){const keys=Object.keys(row);statements.push(`INSERT INTO public.recipes (${keys.join(',')}) SELECT ${keys.map(k=>'r.'+k).join(',')} FROM jsonb_populate_record(NULL::public.recipes,${sql(JSON.stringify(row))}::jsonb) r;`);statements.push(`INSERT INTO public.recipe_images(recipe_id,image_type,step_index,storage_url) SELECT r.recipe_id,r.image_type,r.step_index,r.storage_url FROM jsonb_populate_recordset(NULL::public.recipe_images,${sql(JSON.stringify(images))}::jsonb) r;`);}
  statements.push('COMMIT;');await admin.query(statements.join('\n'));
 }
 const {data:verified,error:verifyError}=await admin.client.from('recipes').select('id,is_published,is_active,recipe_images(image_type,step_index)').in('id',ready.map(r=>r.id));
 if(verifyError||verified.length!==ready.length||verified.some(r=>!r.is_active||!r.is_published))throw Error('Publication verification incomplete');
 for(const row of verified){const r=ready.find(r=>r.id===row.id);if(row.recipe_images.length!==r.steps.length+1)throw Error('Published image count mismatch');r.publicationReady=true;r.status='published';fs.writeFileSync(path.join(dir,manifest.rows.find(e=>e.id===r.id).key+'.json'),JSON.stringify(r,null,2));}
 for(const e of manifest.rows){if(verified.some(r=>r.id===e.id)){e.status='published';e.publicationReady=true;}}
 manifest.published=manifest.rows.filter(r=>r.status==='published').length;manifest.validated=ready.length;
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
 fs.writeFileSync(path.join(dir,'publication-result.json'),JSON.stringify({verifiedAt:new Date().toISOString(),newlyPublished:pending.length,published:verified.map(r=>r.id)},null,2));
 console.log(JSON.stringify({newlyPublished:pending.length,totalVerified:verified.length}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
