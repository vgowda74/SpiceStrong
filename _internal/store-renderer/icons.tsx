import React from 'react';import {Text} from 'react-native';
import glyphs from '../../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
function Ionicons({name,size=20,color,style}:any){return <Text style={[{fontFamily:'Ionicons',fontSize:size,color,lineHeight:size+3},style]}>{String.fromCodePoint((glyphs as any)[name]||glyphs['ellipse-outline'])}</Text>}
(Ionicons as any).glyphMap=glyphs;
export {Ionicons};export default Ionicons;
