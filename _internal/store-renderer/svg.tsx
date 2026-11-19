import React from 'react';
export default function Svg({children,...props}:any){return <svg {...props}>{children}</svg>}
export function Circle({rotation,origin,...props}:any){const center=String(origin||'0,0').replace(',',' ');return <circle {...props} transform={rotation?`rotate(${rotation} ${center})`:undefined}/>}

// The browser's SVG elements implement the same path and clipping attributes.
export const ClipPath = 'clipPath';
export const Defs = 'defs';
export const Ellipse = 'ellipse';
export const G = 'g';
export const Line = 'line';
export const LinearGradient = 'linearGradient';
export const Path = 'path';
export const Polyline = 'polyline';
export const Rect = 'rect';
export const Stop = 'stop';
