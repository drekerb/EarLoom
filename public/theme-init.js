(() => {
 const builtins=[
  ['forest','深色','#96aee8','#111318'],['ink','夜墨','#c1cbfa','#10141f'],
  ['sand','暖砂','#ecd6ae','#211e17'],['light','纯白','#2c6db6','#ffffff'],
  ['mist','雾蓝','#2b638a','#eaf1f7'],['mint','薄荷','#266b55','#e8f3ee'],
  ['rose','玫瑰','#f0b2c8','#20151b'],['plum','暮紫','#d6baff','#181423'],
  ['nocturne','夜航','#e4b863','#0b1322'],['glacier','冰川','#9adef3','#091b25'],
  ['coral','珊瑚','#aa3f42','#f8efed'],['olive','橄榄','#c8d49a','#191d14'],
  ['indigo','靛蓝','#a7b7ff','#11152d'],['apricot','奶杏','#985730','#f7efe3'],
  // UI palettes from https://www.ysdaima.com/palettes/ui/
  ['neon','霓蓝','#38bdf8','#0f172a','#c084fc'],
  ['wealth','紫金','#fbbf24','#1e1b4b','#312e81'],
  ['air','晴空','#0284c7','#e0f2fe','#bae6fd'],
  ['paper','书页','#8d7b68','#faF3e0','#f1dec9'],
 ];
 const ids=new Set(builtins.map(([id])=>id));
 const hex=/^#[0-9a-f]{6}$/i;
 const key='minelink-theme-presets';
 const root=document.documentElement;
 let data={custom:[],hidden:[]},saved;
 try{
  const value=JSON.parse(localStorage.getItem(key)||'{}')||{};
  if(Array.isArray(value.hidden))data.hidden=value.hidden.filter(id=>ids.has(id));
  if(Array.isArray(value.custom))data.custom=value.custom.filter(item=>Array.isArray(item)&&/^custom-[0-9a-f-]{36}$/.test(item[0])&&typeof item[1]==='string'&&item[1].trim()&&item[1].length<=24&&item.slice(2,5).length===3&&item.slice(2,5).every(color=>hex.test(color))).map(item=>item.slice(0,5));
  saved=localStorage.getItem('minelink-home-style');
  root.dataset.hideInterfaceNotes=String(localStorage.getItem('minelink-show-interface-notes')==='false');
 }catch{}
 const list=()=>{
  const visible=builtins.filter(([id])=>!data.hidden.includes(id)).concat(data.custom);
  return visible.length?visible:[builtins[0]];
 };
 function luminance(color){
  const channels=color.slice(1).match(/../g).map(byte=>Number.parseInt(byte,16)/255);
  const [r,g,b]=channels.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 }
 function palette(id){
  const themes=list();
  const systemPalette=['forest','light'].includes(id)?builtins.find(item=>item[0]===id):undefined;
  return themes.find(item=>item[0]===id)||systemPalette||themes[0];
 }
 function use(id){
  const [key,,accent,bg,glow]=palette(id);
  root.dataset.theme=key;
  if(glow){
   const light=luminance(bg)>.179;
   root.dataset.customPalette=light?'light':'dark';
   root.style.setProperty('--preset-accent',accent);
   root.style.setProperty('--preset-bg',bg);
   root.style.setProperty('--preset-glow',glow);
   root.style.setProperty('--preset-text',light?'#000000':'#ffffff');
   root.style.setProperty('--preset-ink',luminance(accent)>.179?'#000000':'#ffffff');
  }else delete root.dataset.customPalette;
  return key;
 }
 function write(next){
  localStorage.setItem(key,JSON.stringify(next));
  data=next;
 }
 globalThis.minelinkThemes={
  list,palette,use,
  save({id,name,accent,bg,glow}){
   name=name.trim();
   if(!name||name.length>24||![accent,bg,glow].every(color=>hex.test(color)))throw Error('请输入主题名称和有效颜色');
   const previous=data.custom.find(item=>item[0]===id);
   const entry=[previous?.[0]||'custom-'+crypto.randomUUID(),name,accent,bg,glow];
   write({...data,custom:previous?data.custom.map(item=>item===previous?entry:item):[...data.custom,entry]});
   return entry[0];
  },
  remove(id){
   if(list().length<=1)throw Error('请至少保留一个主题');
   write({custom:data.custom.filter(item=>item[0]!==id),hidden:ids.has(id)?[...new Set([...data.hidden,id])]:data.hidden});
  },
  restore(){write({...data,hidden:[]});},
  hasHidden(){return data.hidden.length>0;},
 };
 use(saved);
})();