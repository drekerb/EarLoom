(()=>{

window.__audit={inited:null,handlers:{},requests:[],errors:[]};window.__callbacks=new Map();let requestID=0;
window.__bridge=(url,options={})=>new Promise((resolve,reject)=>{const id=++requestID;__callbacks.set(id,{resolve,reject});auditHttp(JSON.stringify({id,url,options}));});
window.__returnHTTP=(id,error,response)=>{const job=__callbacks.get(id);if(!job)return;__callbacks.delete(id);error?job.reject(Error(error)):job.resolve(response);};
window.addEventListener('error',e=>{__audit.errors.push(String(e.message).slice(0,180));e.preventDefault()});window.addEventListener('unhandledrejection',e=>{__audit.errors.push(String(e.reason?.message||e.reason).slice(0,180));e.preventDefault()});
const request=(url,options,callback)=>{if(typeof options==='function'){callback=options;options={};}options||={};const handle={abort(){}};__bridge(url,options).then(r=>{let body=r.text;try{body=JSON.parse(body)}catch{}if(options.binary)body=AuditUtilities.Buffer.from(r.bodyBase64||'','base64');callback?.(null,{statusCode:r.statusCode,statusMessage:r.statusMessage,headers:r.headers,body},body);},e=>callback?.(e,null,null));return handle;};
window.Buffer=AuditUtilities.Buffer;window.env={getUserVariables:()=>({})};window.lx={env:'desktop',version:'2.10.0',currentScriptInfo:window.__scriptInfo,EVENT_NAMES:{request:'request',inited:'inited',updateAlert:'updateAlert',openDevTools:'openDevTools'},on:(name,handler)=>{__audit.handlers[name]=handler;},send:(name,value)=>{if(name==='inited')__audit.inited=value;return Promise.resolve();},request,utils:AuditUtilities.lxUtils};window.module={exports:{}};window.exports=module.exports;window.require=name=>{if(AuditUtilities.modules[name])return AuditUtilities.modules[name];throw Error('UNSUPPORTED_DEPENDENCY:'+name)};
window.fetch=async(url,options={})=>{const r=await __bridge(String(url),options);return new Response(r.text,{status:r.statusCode,headers:r.headers})};

})();