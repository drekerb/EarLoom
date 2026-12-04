const net=require('node:net');
const crypto=require('node:crypto');
const os=require('node:os');
// One endpoint per Windows user, independent of executable, test port or library.
const identity=crypto.createHash('sha256').update(os.userInfo().username+'@'+os.homedir()).digest('hex').slice(0,24);
const endpoint=process.platform==='win32'?'\\\\.\\pipe\\MineLink.Singleton.'+identity:require('node:path').join(os.tmpdir(),'minelink-singleton-'+identity+'.sock');
function claimInstance(onShow,address=endpoint){
 return new Promise((resolve,reject)=>{
  const server=net.createServer(socket=>{socket.setEncoding('utf8');socket.once('data',data=>{if(data.trim()==='show'){onShow();socket.end('ok');}else socket.end();});socket.on('error',()=>{});socket.setTimeout(1500,()=>socket.destroy());});
  server.once('error',error=>{
   if(error.code!=='EADDRINUSE')return reject(error);
   const client=net.createConnection(address);let done=false;
   const finish=error=>{if(done)return;done=true;client.destroy();if(error)reject(error);else resolve(null);};
   client.setEncoding('utf8');client.once('connect',()=>client.write('show'));client.once('data',value=>value==='ok'?finish():finish(new Error('Invalid singleton reply')));client.once('error',finish);client.setTimeout(2000,()=>finish(new Error('MineLink is still closing; try again shortly.')));
  });
  server.listen(address,()=>resolve(server));
 });
}
module.exports={claimInstance};
