import React from 'react';
export default function Svg({children,...props}:any){return <svg {...props}>{children}</svg>}
export function Circle({rotation,origin,...props}:any){const center=String(origin||'0,0').replace(',',' ');return <circle {...props} transform={rotation?`rotate(${rotation} ${center})`:undefined}/>}
