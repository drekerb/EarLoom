const base='http://127.0.0.1:11434';
const hex=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
const modelName=value=>typeof value==='string'&&/^[\w./:-]{1,200}$/.test(value)&&!/cloud/i.test(value);
async function request(path,options={}){
 try{
  const result=await fetch(base+path,{redirect:'error',...options});
  if(!result.ok)throw Error('Ollama '+result.status);
  return await result.json();
 }catch{throw Error('本机 Ollama 未运行，或所选模型暂不可用');}
}
export async function localThemeModels(){
 const {models}=await request('/api/tags',{signal:AbortSignal.timeout(1800)});
 return Array.isArray(models)?models.filter(row=>modelName(row.name)&&!row.remote_host&&!row.remote_model).map(row=>row.name).slice(0,48):[];
}
export async function generateFocusTheme({model,title,artist,mood},signal){
 if(!modelName(model)||!(await localThemeModels()).includes(model))throw Error('请选择已下载的本地 Ollama 模型');
 const schema={type:'object',properties:{shadow:{type:'string'},light:{type:'string'},accent:{type:'string'}},required:['shadow','light','accent']};
 const {message}=await request('/api/chat',{
  method:'POST',headers:{'Content-Type':'application/json'},
  signal:AbortSignal.any([signal,AbortSignal.timeout(55000)]),
  body:JSON.stringify({model,stream:false,keep_alive:0,format:schema,options:{num_predict:160},messages:[
   {role:'system',content:'Design a palette for a music visualizer. Return JSON with three distinct hex #RRGGBB colors: shadow (dark), light (mid-tone), accent (bright).'},
   {role:'user',content:JSON.stringify({title:String(title||'').slice(0,200),artist:String(artist||'').slice(0,160),mood:String(mood||'').slice(0,200)})}
  ]})
 });
 let palette;
 try{palette=JSON.parse(message?.content);}catch{}
 if(!palette||!['light','shadow','accent'].every(key=>hex(palette[key])))throw Error('模型没有生成有效的三种颜色，请重试');
 return {palette:[palette.light,palette.shadow,palette.accent]};
}
