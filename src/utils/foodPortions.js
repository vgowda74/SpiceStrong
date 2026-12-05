// Pure provider normalization shared by mobile logging and executable data tests.
const FIELDS = { calories: 'ENERC_KCAL', proteinG: 'PROCNT', carbsG: 'CHOCDF', fatG: 'FAT', fiberG: 'FIBTG', sugarG: 'SUGAR', sodiumMg: 'NA', saturatedFatG: 'FASAT', cholesterolMg: 'CHOLE', calciumMg: 'CA', ironMg: 'FE', transFatG: 'FATRN', addedSugarG: 'SUGAR.added' };
const OFF = { calories:'energy-kcal',proteinG:'proteins',carbsG:'carbohydrates',fatG:'fat',fiberG:'fiber',sugarG:'sugars',sodiumMg:'sodium',saturatedFatG:'saturated-fat',cholesterolMg:'cholesterol',calciumMg:'calcium',ironMg:'iron',transFatG:'trans-fat',addedSugarG:'added-sugars' };
const MASS = { g:1,gram:1,grams:1,kg:1000,kilogram:1000,oz:28.349523125,ounce:28.349523125,ounces:28.349523125,lb:453.59237,pound:453.59237 };
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
const positive = value => number(value) !== undefined && value > 0;
const text = value => typeof value === 'string' ? value.trim() : '';
function servingFromText(value) {
 const match=text(value).match(/(?:^|[\s(])(\d+(?:\.\d+)?)\s*(kg|grams?|g|ounces?|oz|lb|ml|millilit(?:er|re)s?)\b/i);
 if(!match||!positive(Number(match[1])))return;
 const unit=match[2].toLowerCase();return {amount:Number(match[1])*(MASS[unit]||1),unit:unit.startsWith('ml')||unit.startsWith('millilit')?'ml':'g'};
}
function normalizeEdamam(hint) {
 const food=hint?.food;if(!food||!text(food.foodId)||!text(food.label))return null;
 const nutrients={};for(const [key,code] of Object.entries(FIELDS)){const n=number(food.nutrients?.[code]);if(n!==undefined)nutrients[key]=n;}
 const measures=[];
 for(const measure of hint.measures||[])if(text(measure.label)&&positive(measure.weight))measures.push({id:measure.uri||measure.label,label:measure.label,amount:measure.weight,unit:'g'});
 let serving;
 for(const entry of food.servingSizes||[]){
  if(!positive(entry.quantity))continue;
  const matching=measures.find(m=>m.id===entry.uri);
  const label=text(entry.label).toLowerCase();
  const perUnit=matching?.amount||MASS[label];
  if(perUnit){serving={id:'serving',label:`${entry.quantity} ${entry.label||matching?.label||'serving'}`,amount:entry.quantity*perUnit,unit:'g'};break;}
 }
 if(serving)measures.unshift(serving);
 const uniqueMeasures=[...new Map(measures.map(measure=>[measure.id,measure])).values()];
 return {id:food.foodId,name:food.label,brand:text(food.brand),source:'edamam',basis:{amount:100,unit:'g'},nutrients,measures:uniqueMeasures,defaultMeasure:serving?.id,ingredients:text(food.foodContentsLabel),allergens:[],attribution:'Edamam'};
}
function normalizeOpenFoodFacts(product) {
 if(!product||!text(product.product_name||product.generic_name))return null;
 const n=product.nutriments||{},nutrients={};
 // OFF's standardized _100g fields also represent 100 ml for liquid products.
 // Only offer a volume basis when the product explicitly identifies ml.
 const servingUnit=text(product.serving_quantity_unit).toLowerCase();
 const liquid=servingUnit==='ml'||text(product.nutrition_data_per).toLowerCase()==='100ml'||servingFromText(product.serving_size)?.unit==='ml';
 const unit=liquid?'ml':'g';
 for(const [key,field] of Object.entries(OFF)){
  let value=number(n[field+'_100g']);
  if(key==='calories'&&value===undefined){const kj=number(n.energy_100g);if(kj!==undefined)value=kj/4.184;}
  if(value!==undefined)nutrients[key]=value*(key.endsWith('Mg')?1000:1);
 }
 let serving=servingFromText(product.serving_size);
 // A volume label cannot be converted into mass without a product-specific weight.
 if(serving?.unit!==unit)serving=undefined;
 const declared=Number(product.serving_quantity);
 if(!serving&&positive(declared)&&servingUnit===unit)serving={amount:declared,unit};
 const measures=serving?[{id:'serving',label:text(product.serving_size)||'Label serving',...serving}]:[];
 return {id:text(product.code)||text(product._id)||text(product.product_name),name:text(product.product_name||product.generic_name),brand:text(product.brands),source:'open_food_facts',basis:{amount:100,unit},nutrients,measures,defaultMeasure:measures[0]?.id,ingredients:text(product.ingredients_text),allergens:Array.isArray(product.allergens_tags)?product.allergens_tags.map(v=>String(v).replace(/^\w\w:/,'')):[],attribution:'Open Food Facts contributors (ODbL)'};
}
function normalizeLabelPhoto(label, knownKeys) {
 const measured=servingFromText(label.servingSize),nutrients={};
 for(const key of Object.keys(FIELDS)){const n=number(label[key]);if(n!==undefined&&(!knownKeys||knownKeys.includes(key)))nutrients[key]=n;}
 return {id:'label-photo',name:label.productName,brand:'',source:'label_photo',basis:measured||{amount:1,unit:'serving'},nutrients,measures:[{id:'serving',label:label.servingSize||'Label serving',...(measured||{amount:1,unit:'serving'})}],defaultMeasure:'serving',ingredients:(label.ingredients||[]).join(', '),allergens:label.allergens||[],attribution:'Nutrition label photo · check extracted values'};
}
function scaleFood(food, amount, unit) {
 if(!positive(amount))throw Error('Enter an amount greater than zero.');
 let quantity=amount;
 if(unit==='oz'){if(food.basis.unit!=='g')throw Error('A weight is not available for this food.');quantity*=28.349523125;}
 else if(unit!==food.basis.unit)throw Error('This unit needs a confirmed food-specific conversion.');
 if(!positive(food.basis.amount))throw Error('Nutrition basis is unavailable.');
 const factor=quantity/food.basis.amount,result={};
 for(const [key,value] of Object.entries(food.nutrients)){if(number(value)!==undefined){const scaled=value*factor;if(!Number.isFinite(scaled))throw Error('Amount is too large.');const rounded=Math.round(scaled*100)/100;if(!Number.isFinite(rounded))throw Error('Amount is too large.');result[key]=rounded;}}
 return result;
}
function completeMacros(nutrients){return ['calories','proteinG','carbsG','fatG'].every(k=>number(nutrients[k])!==undefined);}
function preparationWarning(query, name) {
 const wanted=query.toLowerCase(),actual=name.toLowerCase();
 if(/\b(raw|uncooked|dry|dried)\b/.test(wanted)&&/\b(cooked|boiled|steamed|roasted|fried)\b/.test(actual))return 'Preparation differs: this result is cooked.';
 if(/\b(cooked|boiled|steamed)\b/.test(wanted)&&/\b(raw|uncooked|dry|dried)\b/.test(actual))return 'Preparation differs: this result is raw or dry.';
 if(/\bdrained\b/.test(wanted)&&!/\bdrained\b/.test(actual))return 'Drained weight is not confirmed for this match.';
 return '';
}
module.exports={normalizeEdamam,normalizeOpenFoodFacts,normalizeLabelPhoto,scaleFood,completeMacros,preparationWarning,servingFromText};
