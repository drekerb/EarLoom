// Classify transport failures without exposing signed URLs, headers or credentials.
export function onlineNetworkError(error, operation='音源连接') {
 if(error?.status)return error;
 const code=error?.cause?.code||error?.code;
 let detail;
 if(error?.name==='TimeoutError'||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(code))detail='连接超时';
 else if(['ENOTFOUND','EAI_AGAIN','ENODATA'].includes(code))detail='域名解析失败';
 else if(['ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH','UND_ERR_SOCKET'].includes(code))detail='连接中断或不可达';
 else if(typeof code==='string'&&/CERT|TLS/.test(code))detail='安全连接失败';
 else if(error?.message==='fetch failed')detail='无法连接';
 if(!detail)return error;
 return Object.assign(new Error(operation+'：'+detail+'，请检查当前网络后重试',{cause:error}),{status:502});
}
