import {Sparkles,Music2,Star,Moon,Heart,Sun,Cloud,Flower,Flame,Orbit,AudioLines,Disc3,Leaf,Feather,Waves,Diamond,Hexagon,Triangle,Mic,Headphones,Store,Umbrella,CloudRain} from 'lucide-react';
const icons={Sparkles,Music2,Star,Moon,Heart,Sun,Cloud,Flower,Flame,Orbit,AudioLines,Disc3,Leaf,Feather,Waves,Diamond,Hexagon,Triangle,Mic,Headphones,Store,Umbrella,CloudRain};
export const resolveLucideIcon=name=>icons[name]||null;
export function resolveLucideIconNode(name) {
 const icon=resolveLucideIcon(name) as {render?: (props: object, ref: null) => any} | null;
 const props=icon?.render?.({},null)?.props;
 const node=props?.iconNode ?? props?.icon?.node;
 return Array.isArray(node) ? node : null;
}
export const getLucideIconStatus=name=>icons[name]?'ready':'missing';
export const loadLucideIcons=async()=>{};
export const subscribeLucideIcons=()=>()=>{};
export const getLucideIconsSnapshot=()=>0;
export const getLucideIconRevision=()=>0;
export const hasLucideIcon=async(name)=>Boolean(icons[name]);
export const resolveLucideIconNames=(names)=>names.filter(name=>Boolean(icons[name]));
