
const http=require('node:http'),https=require('node:https'),dns=require('node:dns'),net=require('node:net'),{createWriteStream}=require('node:fs'),fs=require('node:fs/promises'),path=require('node:path'),{pipeline}=require('node:stream/promises'),{Transform}=require('node:stream'),{spawnSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
const {sourceProxy,sourceProxyAgent}=require('./custom-source-proxy.cjs');
const next=new Map(),limited=new Map(),counts=new Map();const pause=ms=>new Promise(r=>setTimeout(r,ms));
function publicIP(ip){if(net.isIPv6(ip))return /^[23][0-9a-f]{3}:/i.test(ip);if(!net.isIPv4(ip))return false;const [a,b]=ip.split('.').map(Number);return a>0&&a!==10&&a!==127&&a!==169&&a<224&&!(a===172&&b>=16&&b<=31)&&!(a===192&&b===168)&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19));}
function address(url){const u=new URL(url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname||/^(localhost|.*\.local)$/i.test(u.hostname))throw Error('PRIVATE_OR_UNSUPPORTED_URL');const host=u.hostname.replace(/^\[|\]$/g,'');if(net.isIP(host)&&!publicIP(host))throw Error('PRIVATE_ADDRESS_BLOCKED');u.hash='';return u;}
function lookup(host,options,callback){dns.lookup(host,{all:true},(err,list)=>{if(err)return callback(err);const allowed=list.filter(r=>publicIP(r.address));if(!allowed.length)return callback(Error('PRIVATE_DNS_BLOCKED'));if(options?.all)callback(null,allowed);else callback(null,allowed[0].address,allowed[0].family);});}
async function request(url,options={},signal,redirects=0,media=false,maxBytes=3*1024*1024){const u=address(url);if((limited.get(u.hostname)||0)>Date.now())throw Error('HOST_RATE_LIMITED_NO_RETRY');const before=counts.get(u.hostname),count=before?.until>Date.now()?before.count:0;if(count>100)throw Error('HOST_REQUEST_BUDGET');counts.set(u.hostname,{count:count+1,until:before?.until>Date.now()?before.until:Date.now()+60000});const wait=Math.max(0,(next.get(u.hostname)||0)-Date.now());next.set(u.hostname,Date.now()+wait+1200);if(wait)await pause(wait);if(signal?.aborted)throw Error('ABORTED');
 let body=options.body;if(options.form){body=new URLSearchParams(options.form).toString();options.headers={...options.headers,'Content-Type':'application/x-www-form-urlencoded'};}if(body&&typeof body!=='string'&&!Buffer.isBuffer(body)){body=JSON.stringify(body);options.headers={...options.headers,'Content-Type':'application/json'};}
 const headers={'User-Agent':'Mozilla/5.0'};for(const[k,v]of Object.entries(options.headers||{}))if(!['host','connection','content-length','transfer-encoding'].includes(k.toLowerCase())&&typeof v==='string'&&!/[\r\n]/.test(v))headers[k]=v;if(body)headers['Content-Length']=Buffer.byteLength(body);const method=String(options.method||'GET').toUpperCase();if(!['GET','POST','HEAD','PUT','DELETE','OPTIONS'].includes(method))throw Error('UNSUPPORTED_METHOD');
 const proxy=await sourceProxy(u,signal);
 let agent;
 if(proxy){
  // Keep the public-address check effective when the request uses CONNECT.
  const host=u.hostname.replace(/^\[|\]$/g,'');
  const ip=net.isIP(host)?host:await new Promise((resolve,reject)=>lookup(host,{all:true},(error,addresses)=>error?reject(error):resolve((addresses.find(r=>r.family===4)||addresses[0]).address)));
  agent=sourceProxyAgent(u,proxy,ip,signal);
 }
 if(typeof options.onRoute==='function')options.onRoute(u,proxy?'proxy':'direct');
 const response=await new Promise((resolve,reject)=>{const req=(u.protocol==='https:'?https:http).request(u,{method,headers,lookup,signal,agent:agent||false,timeout:12000},resolve);req.once('timeout',()=>req.destroy(Error('HTTP_TIMEOUT')));req.once('error',reject);req.end(body||undefined);});
 if(response.statusCode===429){limited.set(u.hostname,Date.now()+300000);response.resume();throw Error('HTTP_429_NO_RETRY');}if([301,302,303,307,308].includes(response.statusCode)&&response.headers.location){response.resume();if(redirects>=4)throw Error('REDIRECT_LIMIT');return request(new URL(response.headers.location,u).href,{...options,method:response.statusCode===303?'GET':method},signal,redirects+1,media,maxBytes);}
 if(media)return response;const chunks=[];let size=0;for await(const chunk of response){size+=chunk.length;if(size>maxBytes){response.destroy();throw Error('API_RESPONSE_TOO_LARGE');}chunks.push(chunk);}const bytes=Buffer.concat(chunks);let decoded=bytes;
 if(response.headers['content-encoding']){
  const zlib=require('node:zlib'),encoding=response.headers['content-encoding'];
  const decompress={gzip:zlib.gunzipSync,br:zlib.brotliDecompressSync,deflate:zlib.inflateSync}[encoding];
  if(decompress)decoded=decompress(bytes,{maxOutputLength:maxBytes});
 }
 let text;
 if(decoded[0]===255&&decoded[1]===254)text=new TextDecoder('utf-16le').decode(decoded);
 else if(decoded[0]===254&&decoded[1]===255)text=new TextDecoder('utf-16be').decode(decoded);
 else text=decoded.toString('utf8');
 return{url:u.href,statusCode:response.statusCode,statusMessage:response.statusMessage,headers:response.headers,text,bodyBase64:options.binary?bytes.toString('base64'):undefined};}
module.exports={request,limited};
