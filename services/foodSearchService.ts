import { normalizeEdamam, normalizeOpenFoodFacts, preparationWarning, scaleFood, completeMacros, type FoodMatch, type FoodUnit } from '@/src/utils/foodPortions';
import { assertAccount } from './accountData';
import { addToMealPlan, type MealSlot } from './mealPlanService';
import { sanitizeMicronutrients } from '@/src/utils/micronutrients';

type SearchResult = { foods: FoodMatch[]; notice: string };
const cache = new Map<string,{ until:number; result:SearchResult }>();
const APP_ID = process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_ID;
const APP_KEY = process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_KEY;
const fields='code,product_name,generic_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,nutriments,ingredients_text,allergens_tags';
async function json(url:string, signal?:AbortSignal) {
  const controller=new AbortController();
  const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)controller.abort();
  const timer=setTimeout(abort,15000);
  try {
    const response=await fetch(url,{signal:controller.signal,headers:{Accept:'application/json',...(url.includes('openfoodfacts.org')?{'User-Agent':'SpiceStrong/1.0 (nutrition search; spicestrong.support@gmail.com)'}:{})}});
    if(!response.ok)throw Error(response.status===429?'Food database is busy. Please try again shortly.':'Food database is temporarily unavailable.');
    return await response.json();
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function edamamUrl(query:string, barcode=false) {
  if(!APP_ID||!APP_KEY)throw Error('Food database search is not configured.');
  return `https://api.edamam.com/api/food-database/v2/parser?app_id=${encodeURIComponent(APP_ID)}&app_key=${encodeURIComponent(APP_KEY)}&${barcode?'upc':'ingr'}=${encodeURIComponent(query)}&nutrition-type=logging`;
}
export async function searchFoods(query:string, signal?:AbortSignal):Promise<SearchResult> {
  const clean=query.trim().replace(/\s+/g,' ').slice(0,120);
  if(clean.length<2)return {foods:[],notice:'Enter at least two characters.'};
  const key=clean.toLocaleLowerCase(),saved=cache.get(key);
  if(saved&&saved.until>Date.now())return saved.result;
  const requests=await Promise.allSettled([
    (async()=>{const data=await json(edamamUrl(clean),signal);return (data.hints||[]).map(normalizeEdamam).filter(Boolean) as FoodMatch[];})(),
    (async()=>{const data=await json(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(clean)}&search_simple=1&action=process&json=1&page_size=12&fields=${fields}`,signal);return (data.products||[]).map(normalizeOpenFoodFacts).filter(Boolean) as FoodMatch[];})(),
  ]);
  if(signal?.aborted)throw Error('Search cancelled.');
  const foods=[...new Map(requests.flatMap(r=>r.status==='fulfilled'?r.value:[]).map(food=>[`${food.source}:${food.id}`,food])).values()];
  if(requests.every(r=>r.status==='rejected'))throw Error('Food search is unavailable. Try again or scan the nutrition label.');
  const tokens=key.split(' ');
  const score=(food:FoodMatch)=>tokens.filter(word=>`${food.name} ${food.brand}`.toLocaleLowerCase().includes(word)).length*5+(completeMacros(food.nutrients)?2:0)-(preparationWarning(clean,food.name)?20:0);
  foods.sort((a,b)=>score(b)-score(a));
  const result={foods:foods.slice(0,35),notice:requests.some(r=>r.status==='rejected')?'Some food sources are unavailable. These are the matches currently available.':''};
  // Short, bounded in-memory caching only; no indefinite provider-data storage.
  if(!result.notice){cache.set(key,{until:Date.now()+120000,result});while(cache.size>20)cache.delete(cache.keys().next().value!);}
  return result;
}
export async function lookupBarcodeFood(barcode:string,signal?:AbortSignal):Promise<FoodMatch|null> {
  if(!/^\d{8,14}$/.test(barcode))throw Error('This is not a supported food barcode.');
  let partial:FoodMatch|null=null;
  try {const data=await json(edamamUrl(barcode,true),signal);for(const hint of data.hints||[]){const food=normalizeEdamam(hint);if(food&&completeMacros(food.nutrients))return food;if(food)partial=food;}}catch {if(signal?.aborted)throw Error('Lookup cancelled.');}
  try {
    const data=await json(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`,signal);
    const food=data.status===1?normalizeOpenFoodFacts(data.product):null;
    return food||partial;
  } catch(error) {if(signal?.aborted || !partial)throw error;return partial;}
}
export async function logDatabaseFood(input:{food:FoodMatch;amount:number;unit:FoodUnit|'oz';date:string;slot:MealSlot;consumed:boolean;owner:string}) {
  await assertAccount(input.owner);
  const nutrients=scaleFood(input.food,input.amount,input.unit);
  if(!completeMacros(nutrients))throw Error('Calories and all three macros are required. Scan the label or enter the missing values manually.');
  const sourceName=input.food.source==='edamam'?'Edamam database estimate':input.food.source==='open_food_facts'?'Open Food Facts database values':'Nutrition label photo estimate';
  const snapshot={...nutrients,micronutrients:sanitizeMicronutrients(nutrients),source:'food_database',foodSource:input.food.source,foodId:input.food.id,
    foodName:input.food.name,brand:input.food.brand,amount:input.amount,unit:input.unit,nutritionBasis:input.food.basis,
    description:`${input.amount} ${input.unit} · ${sourceName}`,photoUri:'',photoUris:[]};
  const result=await addToMealPlan(input.date,input.slot,{id:`quick_food_${Date.now()}_${Math.random().toString(36).slice(2)}`,name:input.food.name,
    proteinName:input.food.brand||'Food',proteinEmoji:'🍽️',mealType:input.slot,consumptionStatus:input.consumed?'consumed':'planned'},
    {owner:input.owner,nutritionSnapshot:JSON.stringify(snapshot)});
  if(!result.success)throw Error(result.error||'Could not save food.');
  await assertAccount(input.owner);
  return result;
}
