const query=new URLSearchParams(location.search);
const values:Record<string,string>={spicestrong_theme:query.get('theme')||'classic'};
const pantry=[['Chicken breast','500 g','PROTEIN'],['Greek yogurt','500 g','DAIRY'],['Spinach','200 g','VEGETABLE'],['Brown rice','1 kg','GRAIN'],['Tomato','4 medium','VEGETABLE'],['Cumin','1 jar','SPICE']].map(([name,quantity,category])=>({name,quantity,category,addedAt:Date.now(),checked:false}));
const grocery=[['Salmon','400 g'],['Eggs','12'],['Broccoli','1 head'],['Bell pepper','2'],['Lemon','3'],['Olive oil','1 bottle']].map(([name,quantity])=>({name,quantity,checked:false,source:'manual'}));
values.spicestrong_inventory_v2=JSON.stringify({pantry,grocery});
values.spicestrong_fitness_profile=JSON.stringify({goal:'muscle_gain',gender:'male',age:32,heightCm:180,weightKg:78,activityLevel:'moderately_active',updatedAt:Date.now()});
export default {getItem:async(key:string)=>values[key]||null,setItem:async(k:string,v:string)=>{values[k]=v},removeItem:async()=>{},multiGet:async(keys:string[])=>keys.map(k=>[k,values[k]||null]),multiSet:async()=>{}};
