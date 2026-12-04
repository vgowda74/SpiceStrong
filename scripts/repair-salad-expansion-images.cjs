const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {fal}=require('@fal-ai/client');const {coachingAdmin}=require('./lib/workoutCoachingAdmin.cjs');
const dir=path.resolve(__dirname,'../output/recipe-expansion-2026-12-04');
const fixes=[
 ['chicken-yogurt-romaine-salad',0,'A cook slicing romaine lettuce into bite-size pieces on a clean cutting board. Only romaine leaves, knife, hands and board visible. No bell pepper, cooked chicken, salad assembly or finished dish.'],
 ['salmon-lentil-beet-salad',0,'A cook dicing ready-cooked peeled beetroot on a clean cutting board. Only dark-purple cooked beetroot cubes, knife, hands and board. No bell pepper, salmon, salad or dressing.'],
 ['tuna-white-bean-parsley-salad',3,'A cook gently mixing FLAKED CANNED LIGHT TUNA in a bowl with cooked white beans, chopped cucumber, diced tomato, finely diced onion, chopped parsley and lemon-olive-oil dressing. Tuna consists of small pale beige flakes throughout the beans. No whole tuna steak, no raw fish, no large slab of fish, no lettuce, no chickpeas.'],
 ['egg-lentil-mustard-salad',3,'A cook mixing small square pieces of fully set plain omelet with cooked brown lentils, baby spinach, diced tomatoes, parsley and yogurt-mustard-lemon dressing in a bowl. The egg is an omelet cut into squares, NOT hard-boiled eggs. No whole eggs, egg halves, raw eggs, cheese or avocado.'],
 ['egg-lentil-mustard-salad',4,'A closed clear food container on a refrigerator shelf filled with cooked brown lentils, baby spinach, diced tomatoes and small yellow square pieces of fully set omelet. No whole eggs, hard-boiled eggs, raw eggs, cheese, avocado or tofu.'],
 ['egg-cottage-cucumber-salad',3,'A cook gently folding small square pieces of fully set egg omelet, crumbled white cottage cheese, diced cucumber, diced tomato, romaine lettuce and parsley in a clean salad bowl. Light lemon dressing. No whole eggs, boiled egg halves, runny egg, avocado or tofu.'],
 ['egg-cottage-cucumber-salad',4,'A closed clear food container on a refrigerator shelf filled with small square pieces of cooked egg omelet, crumbled white cottage cheese, chopped cucumber, diced tomato and romaine lettuce. No whole eggs, hard-boiled egg halves, raw eggs, avocado, lentils or tofu.'],
 ['cumin-tofu-cucumber-edamame-salad',1,'A small clean saucepan with boiling water and individual shelled edamame beans. All beans are OUT OF THEIR PODS: loose, plump, oval, pale green soybeans. No pods, no pea pods, no peas, no green beans, no tofu or other vegetables. Show only cooking shelled edamame.'],
 ['prawn-soba-edamame-salad',4,'A cook mixing grey-brown soba noodles, cooked pink prawns, loose shelled green edamame beans, finely shredded pale-green cabbage and grated orange carrot in a clean bowl. Thin soy-ginger dressing and sesame seeds. Only these foods. No tomatoes, cherry tomatoes, bell peppers, fruit, peas or green pods.'],
 ['meal-prep-tofu-peanut-vegetables',2,'Close view of a small clean saucepan with a thin peanut-lime sauce being stirred with a spoon: chopped roasted peanuts, soy sauce, lime juice, minced ginger, minced garlic and water. Nearby on a plain plate are steamed broccoli and individual shelled edamame beans. No rice, grains, quinoa, noodles, pasta, peanut butter jar or whole edamame pods.'],
 ['meal-prep-tofu-peanut-vegetables',3,'A cook dividing roasted golden firm tofu cubes, orange sweet potato cubes, steamed broccoli and loose shelled edamame beans into five equal shallow clear meal-prep containers with peanut-lime sauce. ONLY tofu, sweet potato, broccoli, shelled edamame and chopped peanuts. Absolutely no rice, quinoa, grains, pasta, noodles, meat or peas.'],
 ['meal-prep-tofu-peanut-vegetables',5,'One shallow microwave-safe clear food container filled with cooked firm tofu cubes, orange sweet potato cubes, broccoli florets and individual shelled edamame beans, coated lightly in chopped-peanut lime sauce. A cook checks the center with a clean food thermometer after reheating; a loose lid rests beside it. No rice, grains, noodles, pasta, meat, whole edamame pods or extra foods.'],
];
async function main(){
 fal.config({credentials:fs.readFileSync(path.join(os.homedir(),'.codex/private/spicestrong-fal-key.txt'),'utf8').trim()});const admin=await coachingAdmin();
 for(const [key,index,prompt] of fixes){
  const folder=path.join(dir,'images',key),journal=path.join(folder,'manifest-v2.json');
  const images=JSON.parse(fs.readFileSync(journal,'utf8'));
  if(images.rows.find(r=>r.index===index)?.repairVersion===1)continue;
  const result=await fal.subscribe('fal-ai/nano-banana-2',{input:{prompt:prompt+' Real documentary food photography, soft neutral daylight from the left, home kitchen wooden worktop. One cooking action, natural proportions. No text or collage.',aspect_ratio:'1:1',resolution:'1K',output_format:'jpeg'}});
  const download=await fetch(result.data.images[0].url);if(!download.ok)throw Error('Repair download failed');
  const bytes=Buffer.from(await download.arrayBuffer()),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  const file=path.join(folder,`step-${index}-repair-${sha256.slice(0,12)}.jpg`);fs.writeFileSync(file,bytes);
  const storagePath=`spicestrong-${key}/review-20261204/repair-${index}-${sha256.slice(0,12)}.jpg`;
  const {error}=await admin.client.storage.from('recipe-images').upload(storagePath,bytes,{contentType:'image/jpeg',upsert:false});if(error&&!/already exists/.test(error.message))throw Error('Repair upload failed');
  const {data}=admin.client.storage.from('recipe-images').getPublicUrl(storagePath);
  images.rows=images.rows.filter(r=>r.index!==index).concat({index,kind:`step-${index}`,localFile:file,publicUrl:data.publicUrl,sha256,repairVersion:1,publicReadVerified:false}).sort((a,b)=>a.index-b.index);
  images.reviewed=false;fs.writeFileSync(journal,JSON.stringify(images,null,2));console.log(JSON.stringify({recipe:key,repairedStep:index}));
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
