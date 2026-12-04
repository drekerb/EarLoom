// Use explicit cache types only. Never clear cookies, localStorage or user files.
async function clearApplicationCache(session){
 const before=await session.getCacheSize();
 await session.clearCache();
 await session.clearCodeCaches({urls:[]});
 await session.clearStorageData({storages:['cachestorage','shadercache']});
 const after=await session.getCacheSize();
 return {ok:true,clearedHTTPBytes:Math.max(0,before-after)};
}
module.exports={clearApplicationCache};
