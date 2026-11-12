const query=new URLSearchParams(location.search);
const values:Record<string,string>={spicestrong_theme:query.get('theme')||'classic'};
export default {getItem:async(key:string)=>values[key]||null,setItem:async(k:string,v:string)=>{values[k]=v},removeItem:async()=>{},multiGet:async(keys:string[])=>keys.map(k=>[k,values[k]||null]),multiSet:async()=>{}};
