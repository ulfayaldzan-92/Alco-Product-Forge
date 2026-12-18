import type { EditorialBrandKit, EditorialVisualStyle } from '../types';

export const EDITORIAL_PRESETS: Record<string, EditorialBrandKit> = {
  sage: {accent:'#315b4b',accentSoft:'#e7f0e9',paper:'#faf7f0',style:'editorial'},
  warm: {accent:'#744c2e',accentSoft:'#f6ede0',paper:'#faf7f0',style:'editorial'},
  navy: {accent:'#253e64',accentSoft:'#e8eef5',paper:'#f8f9fc',style:'editorial'},
};
export const VISUAL_STYLES: Record<EditorialVisualStyle,string> = {
  editorial:'Sophisticated editorial illustration, soft light and natural textures',
  realistic:'Natural realistic editorial photography, authentic people and soft light',
  minimal:'Minimal clean editorial illustration, restrained composition and shapes',
  playful:'Warm playful editorial illustration, gentle shapes and expressive characters',
};
const hex = /^#[0-9a-f]{6}$/i;
export function rgb(c:string) {
  return {r:parseInt(c.slice(1,3),16),g:parseInt(c.slice(3,5),16),b:parseInt(c.slice(5,7),16)};
}
function luminance(c:string) {
  const {r,g,b}=rgb(c);
  const [a,d,e]=[r,g,b].map(x=>{const q=x/255;return q<=0.04045?q/12.92:((q+0.055)/1.055)**2.4;});
  return .2126*a+.7152*d+.0722*e;
}
function ratio(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function validEditorialKit(k:unknown): k is EditorialBrandKit {
  if (!k || typeof k!=='object') return false;
  const v=k as EditorialBrandKit;
  return [v.accent,v.accentSoft,v.paper].every(x=>typeof x==='string'&&hex.test(x)) &&
    Object.prototype.hasOwnProperty.call(VISUAL_STYLES,v.style) &&
    (v.direction===undefined || typeof v.direction==='string'&&v.direction.length<=300) &&
    [v.accentSoft,v.paper,'#ffffff'].every(bg=>ratio(v.accent,bg)>=4.5&&ratio('#272e2a',bg)>=4.5&&ratio('#48534d',bg)>=4.5);
}
export function resolveEditorialKit(brandName:string, k?:EditorialBrandKit):EditorialBrandKit {
  const fallback=EDITORIAL_PRESETS[/bunda[\s.-]*pintar/i.test(brandName||'')?'sage':'warm'];
  return validEditorialKit(k)?{accent:k.accent.toLowerCase(),accentSoft:k.accentSoft.toLowerCase(),paper:k.paper.toLowerCase(),style:k.style,direction:k.direction?.trim()||undefined}:{...fallback};
}
export function editorialKitKey(brandName:string,k?:EditorialBrandKit){return JSON.stringify(resolveEditorialKit(brandName,k));}
export function editorialVisualPrompt(brandName:string,k?:EditorialBrandKit){
  const p=resolveEditorialKit(brandName,k);
  const name=p.accent==='#315b4b'?'muted sage green and forest green':p.accent==='#744c2e'?'warm ivory and earthy brown':'coordinated brand colors';
  return VISUAL_STYLES[p.style]+'. Palette: '+name+', primary '+p.accent+', soft '+p.accentSoft+', paper '+p.paper+'.'+(p.direction?' Visual direction (style only): '+JSON.stringify(p.direction):'');
}
