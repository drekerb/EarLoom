import {metadata,picture} from './artwork-decoder.mjs';

try{
 const [file,mode]=process.argv.slice(2);
 console.log(JSON.stringify(await (mode==='image'?picture(file):metadata(file,{art:mode!=='tags'}))));
}catch(error){
 process.stderr.write('Metadata processing failed: '+error.message);
 process.exitCode=1;
}
