// Review sheets only; source images and their publication manifests are untouched.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
const dir=path.resolve(__dirname,'../output/recipe-expansion-2026-12-04');
(async()=>{for(const entry of JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))).rows){
 const folder=path.join(dir,'images',entry.key),file=path.join(folder,'manifest-v2.json');if(!fs.existsSync(file))continue;
 const images=JSON.parse(fs.readFileSync(file)),recipe=JSON.parse(fs.readFileSync(path.join(dir,entry.key+'.json')));
 if(images.rows.length!==recipe.steps.length+1)continue;
 await sharp({create:{width:960,height:Math.ceil(images.rows.length/3)*210,channels:3,background:'#fff'}})
 .composite(await Promise.all(images.rows.map(async(row,i)=>({input:await sharp(row.localFile).resize(320,210,{fit:'contain',background:'#eee'}).toBuffer(),left:i%3*320,top:Math.floor(i/3)*210}))))
 .jpeg().toFile(path.join(folder,'review-v2.jpg'));
 console.log(JSON.stringify({key:entry.key,reviewed:images.reviewed,published:recipe.status==='published'}));
}})().catch(e=>{console.error(e.message);process.exitCode=1});
