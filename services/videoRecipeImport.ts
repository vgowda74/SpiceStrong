// Ported from SpiceChef: polls actual video analysis without inventing a recipe.
type Evidence={text:string;sources:string[];warnings:string[];image_url?:string;video_url?:string};
/** Keep the browser responsive while the provider reads the actual video. */
export async function finishVideoRecipeImport(result:any,options:{
 poll:(token:string)=>Promise<any>;
 resume:(input:{evidence:Evidence;video_analysis_attempted:true})=>Promise<any>;
 progress:(message:string)=>void;
 lastResort?:boolean;
 wait?:(ms:number)=>Promise<void>;
 now?:()=>number;
}):Promise<any>{
 const token=result?.video_analysis?.token;
 if(!token)return result;
 options.progress('Reading the video’s ingredients and cooking steps. This can take a few minutes.');
 const wait=options.wait||((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
 const now=options.now||Date.now;
 const deadline=now()+180000;
 const timeoutMessage='This video is taking longer than expected. Please try again later or use a recipe page with the full ingredients and directions.';
 const deadlineError=new Error(timeoutMessage);
 // A slow status request must not extend the total polling window. A late
 // response is ignored; this function never starts another provider job.
 const beforeDeadline=async<T>(work:()=>Promise<T>):Promise<T>=>{
  const remaining=deadline-now();
  if(remaining<=0)throw deadlineError;
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(deadlineError),remaining);});
   const value=await Promise.race([work(),timeout]);
   if(now()>=deadline)throw deadlineError;
   return value;
  }finally{if(timer!==undefined)clearTimeout(timer);}
 };
 const fallback=(warning:string)=>{
  if(!options.lastResort)throw new Error(warning);
  options.progress('Preparing an AI approximation from the available recipe details');
  const prior=result.evidence||{text:'',sources:[],warnings:[]};
  return options.resume({evidence:{...prior,warnings:[...(prior.warnings||[]),warning]},video_analysis_attempted:true});
 };
 let failures=0;
 while(now()<deadline){
  try{await beforeDeadline(()=>wait(Math.min(3000,Math.max(0,deadline-now()))));}
  catch(error){if(error===deadlineError)return fallback(timeoutMessage);throw error;}
  let status:any;
  try{status=await beforeDeadline(()=>options.poll(token));failures=0;}
  catch(error){if(error===deadlineError)return fallback(timeoutMessage);if(++failures>=3)return fallback(error instanceof Error?error.message:'Video analysis is unavailable.');continue;}
  if(status.pending)continue;
  if(!status.text)return fallback(status.warning||'The video could not be read. Paste its recipe caption or upload ingredient screenshots.');
  const prior=result.evidence||{text:'',sources:[],warnings:[]};
  const evidence:Evidence={...prior,text:('Video observations (read from the actual video; unknown values are not measurements):\n'+status.text+'\n\n'+prior.text).slice(0,48000),sources:[...new Set<string>([...(prior.sources||[]),'Video visual/audio analysis'])],warnings:(prior.warnings||[]).filter((w:string)=>!w.includes('Video audio could not be read')&&!w.includes('full video description could not be read'))};
  options.progress('Preparing your recipe from the video details');
  return options.resume({evidence,video_analysis_attempted:true});
 }
 return fallback(timeoutMessage);
}
