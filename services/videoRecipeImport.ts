// Ported from SpiceChef: polls actual video analysis without inventing a recipe.
type Evidence={text:string;sources:string[];warnings:string[];image_url?:string;video_url?:string};
/** Keep the browser responsive while the provider reads the actual video. */
export async function finishVideoRecipeImport(result:any,options:{
 poll:(token:string)=>Promise<any>;
 resume:(input:{evidence:Evidence;video_analysis_attempted:true})=>Promise<any>;
 progress:(message:string)=>void;
 lastResort?:boolean;
 wait?:(ms:number)=>Promise<void>;
}):Promise<any>{
 const token=result?.video_analysis?.token;
 if(!token)return result;
 options.progress('Reading the video’s ingredients and cooking steps. This can take a few minutes.');
 const wait=options.wait||((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
 const fallback=(warning:string)=>{
  if(!options.lastResort)throw new Error(warning);
  options.progress('Preparing an AI approximation from the available recipe details');
  const prior=result.evidence||{text:'',sources:[],warnings:[]};
  return options.resume({evidence:{...prior,warnings:[...(prior.warnings||[]),warning]},video_analysis_attempted:true});
 };
 let failures=0;
 for(let n=0;n<180;n++){
  await wait(3000);
  let status:any;
  try{status=await options.poll(token);failures=0;}catch(error){if(++failures>=3)return fallback(error instanceof Error?error.message:'Video analysis is unavailable.');continue;}
  if(status.pending)continue;
  if(!status.text)return fallback(status.warning||'The video could not be read. Paste its recipe caption or upload ingredient screenshots.');
  const prior=result.evidence||{text:'',sources:[],warnings:[]};
  const evidence:Evidence={...prior,text:('Video observations (read from the actual video; unknown values are not measurements):\n'+status.text+'\n\n'+prior.text).slice(0,48000),sources:[...new Set<string>([...(prior.sources||[]),'Video visual/audio analysis'])],warnings:(prior.warnings||[]).filter((w:string)=>!w.includes('Video audio could not be read')&&!w.includes('full video description could not be read'))};
  options.progress('Preparing your recipe from the video details');
  return options.resume({evidence,video_analysis_attempted:true});
 }
 return fallback('This video is taking longer than expected. Please try again later or paste its recipe caption.');
}
