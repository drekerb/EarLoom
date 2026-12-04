const http=require('node:http');
const https=require('node:https');
const tls=require('node:tls');
const net=require('node:net');

async function sourceProxy(url,signal){
 const resolve=globalThis.minelinkResolveSourceProxy;
 if(!resolve)return null;
 signal?.throwIfAborted();
 const routes=(await resolve(url.href)).split(';').map(route=>route.trim()).filter(Boolean);
 signal?.throwIfAborted();
 const route=routes[0];
 if(!route||route==='DIRECT')return null;
 const match=/^(PROXY|HTTPS?)\s+(\S+)$/i.exec(route);
 if(!match)throw Error('PROXY_UNSUPPORTED');
 const proxy=new URL((match[1].toUpperCase()==='HTTPS'?'https:':'http:')+'//'+match[2]);
 if(!proxy.hostname||proxy.username||proxy.password||proxy.pathname!=='/'||proxy.search||proxy.hash)throw Error('PROXY_UNSUPPORTED');
 return proxy;
}

function sourceProxyAgent(url,proxy,ip,signal){
 const secure=url.protocol==='https:';
 const hostname=url.hostname.replace(/^\[|\]$/g,'');
 const destination=(net.isIPv6(ip)?'['+ip+']':ip)+':'+(url.port||(secure?443:80));
 const agent=secure?new https.Agent():new http.Agent();
 agent.createConnection=(_options,callback)=>{
  const client=proxy.protocol==='https:'?https:http;
  const connecting=client.request(proxy,{
   method:'CONNECT',path:destination,headers:{Host:destination},agent:false,signal,timeout:12000,
  });
  connecting.once('timeout',()=>connecting.destroy(Error('HTTP_TIMEOUT')));
  connecting.once('error',callback);
  connecting.once('connect',(response,socket,head)=>{
   connecting.removeListener('error',callback);
   if(response.statusCode!==200){
    socket.destroy();
    callback(Error('PROXY_HTTP_'+response.statusCode));
    return;
   }
   if(head.length)socket.unshift(head);
   if(!secure){callback(null,socket);return;}
   const encrypted=tls.connect({socket,servername:net.isIP(hostname)?undefined:hostname,checkServerIdentity:(_host,certificate)=>tls.checkServerIdentity(hostname,certificate)});
   const abort=()=>encrypted.destroy(signal.reason);
   const timer=setTimeout(()=>encrypted.destroy(Error('HTTP_TIMEOUT')),12000);
   const finish=(error)=>{
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
    encrypted.removeListener('error',finish);
    callback(error,error?undefined:encrypted);
   };
   encrypted.once('error',finish);
   encrypted.once('secureConnect',()=>finish(null));
   signal?.addEventListener('abort',abort,{once:true});
   if(signal?.aborted)abort();
  });
  connecting.end();
 };
 return agent;
}

module.exports={sourceProxy,sourceProxyAgent};
