// Ported from SpiceChef: conservative matching and compatible-unit merging.
/** Conservative ingredient matching: preparation is ignored; food forms and colours are retained. */
export function groceryNameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase()
    .replace(/\b(chillies|chillis|chilies|chilli|chilly|chilis)\b/g, 'chili')
    .replace(/\b(finely|roughly|freshly|thinly|coarsely|diced|chopped|crushed|slit|sliced|minced|peeled|grated|washed|trimmed|deseeded|seeded|cubed|julienned|shredded|optional)\b/g, ' ')
    .replace(/\b(onions|tomatoes|potatoes|eggs|carrots|cloves|peppers|chilies)\b/g, word => ({onions:'onion',tomatoes:'tomato',potatoes:'potato',eggs:'egg',carrots:'carrot',cloves:'clove',peppers:'pepper',chilies:'chili'}[word]!))
    .replace(/[(),]/g,' ').replace(/\s+/g,' ').trim();
}
const units: Record<string,[string,number,string]> = {};
for (const [aliases, dimension, factor, label] of [
  ['g gram grams','mass',1,'g'],['kg kilogram kilograms','mass',1000,'kg'],
  ['mg milligram milligrams','mass',0.001,'mg'],['oz ounce ounces','mass',28.349523125,'oz'],['lb lbs pound pounds','mass',453.59237,'lb'],
  ['ml milliliter milliliters millilitre millilitres','volume',1,'ml'],['l liter liters litre litres','volume',1000,'l'],
  ['tsp teaspoon teaspoons','volume',4.92892159375,'tsp'],['tbsp tablespoon tablespoons','volume',14.78676478125,'tbsp'],['cup cups','volume',236.5882365,'cup'],
  ['piece pieces whole','count',1,''],['small','small',1,'small'],['medium','medium',1,'medium'],['large','large',1,'large'],['clove cloves','clove',1,'cloves'],['can cans','can',1,'cans'],['bunch bunches','bunch',1,'bunches'],
] as [string,string,number,string][]) for(const alias of aliases.split(' ')) units[alias]=[dimension,factor,label];
function quantity(raw:string) {
 const text=raw.trim().replace(/\u00bd/g,' 1/2').replace(/\u00bc/g,' 1/4').replace(/\u00be/g,' 3/4').replace(/\u2153/g,' 1/3').replace(/\u2154/g,' 2/3').trim();
 const m=text.match(/^(\d+\/\d+|\d+(?:\.\d+)?(?:\s+\d+\/\d+)?)\s*([a-z]*)$/i);
 if(!m)return null;
 const number=m[1].split(/\s+/).reduce((sum,x)=>{const p=x.split('/').map(Number);return sum+(p.length===2?p[0]/p[1]:p[0]);},0);
 const unit=m[2].toLowerCase(), spec=unit?units[unit]:['count',1,''] as [string,number,string];
 return Number.isFinite(number)&&spec?{number,spec}:null;
}
export function addGroceryAmounts(a:string,b:string):string {
 if(!a.trim())return b;if(!b.trim())return a;
 const parts: {text:string;parsed:ReturnType<typeof quantity>}[]=[];
 for(const text of [...a.split(' + '),...b.split(' + ')]){
  const parsed=quantity(text);
  const match=parsed?parts.find(p=>p.parsed?.spec[0]===parsed.spec[0]):undefined;
  if(match?.parsed && parsed){
   match.parsed.number+=parsed.number*parsed.spec[1]/match.parsed.spec[1];
   match.text=[String(Number(match.parsed.number.toFixed(4))),match.parsed.spec[2]].filter(Boolean).join(' ');
  }else parts.push({text,parsed});
 }
 // Preserve incompatible units and descriptive amounts rather than guessing a conversion.
 return parts.map(p=>p.text).join(' + ');
}
export function appendUniqueGroceries<T extends {name:string;amount?:string;checked?:boolean}>(existing:T[],incoming:T[]):T[]{
 const result:T[]=[];
 for(const item of [...existing,...incoming]){
  const key=groceryNameKey(item.name);
  const index=result.findIndex(other=>groceryNameKey(other.name)===key);
  if(index<0||!key)result.push({...item});
  else result[index]={...result[index],amount:addGroceryAmounts(result[index].amount||'',item.amount||''),checked:!!result[index].checked&&!!item.checked};
 }
 return result;
}
