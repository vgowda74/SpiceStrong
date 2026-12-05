import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useAppTheme} from '@/src/theme/AppTheme';
import {Typography} from '@/src/theme/typography';
import {cardDepth} from '@/src/theme/cardDepth';
import {useAuth} from '@/src/auth/AuthProvider';
import {searchFoods,logDatabaseFood} from '@/services/foodSearchService';
import {SLOT_LABELS,type MealSlot} from '@/services/mealPlanService';
import {completeMacros,preparationWarning,scaleFood,type FoodMatch} from '@/src/utils/foodPortions';

export function FoodSearchModal({visible,onClose,onSaved,date,initialSlot='others',initialFood,initialQuery=''}: {
 visible:boolean;onClose:()=>void;onSaved?:()=>void;date:string;initialSlot?:MealSlot;initialFood?:FoodMatch|null;initialQuery?:string;
}) {
 const {theme,cardStyle}=useAppTheme(),light=theme==='performance',owner=useAuth().session?.user.id;
 const ink=light?'#172334':'#F8F1E8',muted=light?'#526175':'#D8C8B8',surface=light?'#FFFFFF':'#1D1814',accent=light?'#1664D9':'#8F3A1F';
 const [query,setQuery]=useState(''),[results,setResults]=useState<FoodMatch[]>([]),[selected,setSelected]=useState<FoodMatch|null>(null);
 const [amount,setAmount]=useState('100'),[measureId,setMeasureId]=useState('g'),[slot,setSlot]=useState<MealSlot>(initialSlot);
 const [notice,setNotice]=useState(''),[error,setError]=useState(''),[searching,setSearching]=useState(false),[saving,setSaving]=useState(false),[consumed,setConsumed]=useState(true);
 const active=useRef(false),generation=useRef(0),controller=useRef<AbortController|null>(null),saveLock=useRef(false);
 const choose=(food:FoodMatch)=>{setSelected(food);const measure=food.measures.find(m=>m.id===food.defaultMeasure);
  setMeasureId(measure?.id||food.basis.unit);setAmount(measure?'1':String(food.basis.amount));setError('');};
 useEffect(()=>{
  active.current=visible;generation.current++;controller.current?.abort();saveLock.current=false;
  setSaving(false);setSearching(false);setError('');setNotice('');setResults([]);setQuery(initialQuery);setSlot(initialSlot);
  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  setConsumed(date<=today);setSelected(null);if(visible&&initialFood)choose(initialFood);
  return ()=>{active.current=false;generation.current++;controller.current?.abort();};
 },[visible,date,initialSlot,initialFood,initialQuery,owner]);
 const close=()=>{if(!saveLock.current){controller.current?.abort();onClose();}};
 const search=async(searchQuery=query)=>{
  if(searchQuery.trim().length<2){setError('Enter at least two characters.');return;}
  const request=++generation.current;controller.current?.abort();controller.current=new AbortController();setSearching(true);setError('');setNotice('');setResults([]);
  try{const response=await searchFoods(searchQuery,controller.current.signal);if(active.current&&generation.current===request){setResults(response.foods);setNotice(response.notice||(!response.foods.length?'No matching foods. Try the brand or scan the nutrition label.':''));}}
  catch(e){if(active.current&&generation.current===request)setError((e as Error).message);}
  finally{if(active.current&&generation.current===request)setSearching(false);}
 };
 useEffect(()=>{if(visible&&!initialFood&&initialQuery.trim().length>=2)void search(initialQuery);},[visible,date,initialSlot,initialFood,initialQuery,owner]);
 const measures=selected?[{id:selected.basis.unit,label:selected.basis.unit,amount:1,unit:selected.basis.unit},
  ...(selected.basis.unit==='g'?[{id:'oz',label:'oz',amount:1,unit:'oz' as const}]:[]),
  ...selected.measures.filter(m=>m.id!==selected.basis.unit&&m.id!=='oz')]:[];
 const measure=measures.find(m=>m.id===measureId);
 let nutrients:ReturnType<typeof scaleFood>={},portionError='';
 const amountText=amount.trim().replace(',','.');
 if(selected){try{if(!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(amountText))throw Error('Enter a positive amount, such as 150 or 0.5.');if(!measure)throw Error('Choose a serving unit.');nutrients=scaleFood(selected,Number(amountText)*measure.amount,measure.unit);}catch(e){portionError=(e as Error).message;}}
 const save=async()=>{
  if(!selected||!measure||!owner||saveLock.current||portionError||!completeMacros(nutrients))return;
  const request=generation.current;saveLock.current=true;setSaving(true);setError('');
  try{await logDatabaseFood({food:selected,amount:Number(amountText)*measure.amount,unit:measure.unit,date,slot,consumed,owner});
   if(active.current&&generation.current===request){onSaved?.();onClose();}}
  catch(e){if(active.current&&generation.current===request)setError((e as Error).message);}
  finally{saveLock.current=false;if(active.current&&generation.current===request)setSaving(false);}
 };
 const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.button,{backgroundColor:accent,opacity:disabled?0.45:1}]}><Text style={{fontFamily:Typography.fontFamily,color:'#FFFFFF',fontWeight:'700'}}>{label}</Text></Pressable>;
 return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
  <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS==='ios'?'padding':undefined}>
   <View style={[s.sheet,{backgroundColor:surface}]}>
    <View style={s.header}><Text accessibilityRole="header" style={[s.title,{color:ink}]}>{selected?'Food & amount':'Search foods'}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Close food search" disabled={saving} onPress={close} style={s.close}><Ionicons name="close" size={24} color={ink}/></Pressable></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12,paddingBottom:28}}>
    {!selected?<>
     <Text style={{color:muted}}>Search a food, brand or dish. Include “raw”, “cooked” or “drained” when relevant.</Text>
     <TextInput accessibilityLabel="Food, brand or dish" value={query} onChangeText={setQuery} maxLength={120} placeholder="e.g. cooked rice or Greek yogurt" placeholderTextColor={muted} returnKeyType="search" onSubmitEditing={()=>void search()} style={[s.input,{color:ink,borderColor:muted}]}/>
     {button(searching?'Searching…':'Search',()=>void search(),searching)}
     {searching&&<ActivityIndicator color={accent} accessibilityLabel="Searching food databases"/>}
     {results.map(food=><Pressable key={`${food.source}:${food.id}`} accessibilityRole="button" onPress={()=>choose(food)} style={[s.result,cardDepth(theme,cardStyle)]}>
      <Text style={{fontFamily:Typography.fontFamily,color:ink,fontSize:17,fontWeight:'700'}}>{food.name}</Text>
      {!!food.brand&&<Text style={{color:muted}}>{food.brand}</Text>}
      <Text style={{color:muted}}>{food.nutrients.calories===undefined?'Calories unknown':`${Math.round(food.nutrients.calories)} kcal`} · per {food.basis.amount} {food.basis.unit}</Text>
      <Text style={{color:muted}}>{food.attribution}</Text>
      {!!preparationWarning(query,food.name)&&<Text style={{color:light?'#92400E':'#F6BF75'}}>{preparationWarning(query,food.name)}</Text>}
     </Pressable>)}
    </>:<>
     <Text style={[s.title,{color:ink}]}>{selected.name}</Text>
     {!!selected.brand&&<Text style={{color:muted}}>{selected.brand}</Text>}
     <Text style={{color:muted}}>{selected.attribution}</Text>
     <Text style={{color:muted}}>Nutrition basis: {selected.basis.amount} {selected.basis.unit}. Confirm the food and its preparation match what you ate.</Text>
     {!!preparationWarning(query,selected.name)&&<Text style={{color:light?'#92400E':'#F6BF75'}}>{preparationWarning(query,selected.name)}</Text>}
     <Text style={{color:ink,fontWeight:'700'}}>How much?</Text>
     <TextInput accessibilityLabel="Amount eaten" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} maxLength={10} editable={!saving} style={[s.input,{color:ink,borderColor:muted}]}/>
     <View accessibilityRole="radiogroup" accessibilityLabel="Serving unit" style={s.choices}>{measures.map(m=><Pressable key={m.id} accessibilityRole="radio" accessibilityState={{checked:m.id===measureId}} disabled={saving} onPress={()=>{setMeasureId(m.id);setAmount('1');}} style={[s.choice,{borderColor:accent,backgroundColor:m.id===measureId?accent:'transparent'}]}><Text style={{color:m.id===measureId?'#FFFFFF':ink}}>{m.label}{m.id!==selected.basis.unit&&m.id!=='oz'?` (${Number(m.amount.toFixed(2))} ${m.unit})`:''}</Text></Pressable>)}</View>
     {selected.basis.unit==='serving'&&<Text style={{color:muted}}>Serving weight is unavailable. Use a fraction or multiple of this label serving; grams cannot be inferred.</Text>}
     {!!portionError&&<Text style={{color:light?'#B42332':'#FFADAD'}}>{portionError}</Text>}
     {([['calories','Calories','kcal'],['proteinG','Protein','g'],['carbsG','Carbohydrates','g'],['fatG','Fat','g'],['fiberG','Fiber','g'],['sugarG','Sugar','g'],['sodiumMg','Sodium','mg'],['saturatedFatG','Saturated fat','g'],['cholesterolMg','Cholesterol','mg'],['calciumMg','Calcium','mg'],['ironMg','Iron','mg']] as const).map(([key,label,unit])=><View key={key} style={s.nutrient}><Text style={{color:ink}}>{label}</Text><Text style={{color:ink}}>{portionError||nutrients[key]===undefined?'Unknown':`${Number(nutrients[key]!.toFixed(2))} ${unit}`}</Text></View>)}
     {!completeMacros(nutrients)&&<Text style={{color:muted}}>Nutrition is incomplete. Scan the nutrition label or use manual Quick Add to supply the missing values.</Text>}
     <Text style={{color:muted}}>Add to {date}</Text>
     <View accessibilityRole="radiogroup" accessibilityLabel="Meal category" style={s.choices}>{(['breakfast','lunch','dinner','others'] as MealSlot[]).map(value=><Pressable key={value} disabled={saving} accessibilityRole="radio" accessibilityState={{checked:slot===value}} onPress={()=>setSlot(value)} style={[s.choice,{borderColor:accent,backgroundColor:slot===value?accent:'transparent'}]}><Text style={{color:slot===value?'#FFFFFF':ink}}>{SLOT_LABELS[value]}</Text></Pressable>)}</View>
     <View style={s.nutrient}><Text style={{color:ink}}>Already eaten</Text><Switch accessibilityLabel="Already eaten" disabled={saving} value={consumed} onValueChange={setConsumed}/></View>
     {button(saving?'Saving…':consumed?'Log food':'Add planned food',save,saving||!!portionError||!completeMacros(nutrients)||!owner)}
     {button('Choose a different food',()=>{setSelected(null);setResults([]);},saving)}
    </>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:muted}}>{notice}</Text>}
    {!!error&&<Text accessibilityRole="alert" style={{color:light?'#B42332':'#FFADAD'}}>{error}</Text>}
    <Text style={{color:muted,fontSize:12}}>Database and photo values are estimates. Check packaged foods against their label. Missing nutrients are shown as unknown.</Text>
    </ScrollView>
   </View>
  </KeyboardAvoidingView>
 </Modal>;
}
const s=StyleSheet.create({backdrop:{flex:1,backgroundColor:'rgba(0,0,0,0.5)',justifyContent:'flex-end'},sheet:{maxHeight:'92%',padding:20,borderTopLeftRadius:22,borderTopRightRadius:22},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:12},title:{fontFamily:Typography.fontFamily,fontSize:21,fontWeight:'700',flexShrink:1},close:{width:44,height:44,alignItems:'center',justifyContent:'center'},input:{fontFamily:Typography.fontFamily,borderWidth:1,borderRadius:8,minHeight:48,paddingHorizontal:12,fontSize:17},button:{minHeight:48,borderRadius:8,alignItems:'center',justifyContent:'center',paddingHorizontal:12},result:{padding:14,gap:5,marginBottom:4},choices:{flexDirection:'row',flexWrap:'wrap',gap:8},choice:{minHeight:44,paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderRadius:8,justifyContent:'center'},nutrient:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,minHeight:30}});
