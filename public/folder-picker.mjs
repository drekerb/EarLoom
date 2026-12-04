const supported=/\.(mp3|flac|m4a|mp4|aac|ogg|opus|wav|ape|wma|cue|lrc|jpg|jpeg|png|webp)$/i;
export async function collectFolder(root,{limit=10000}={}){
  const files=[];let scanned=0;
  async function walk(directory,prefix){
    for await(const handle of directory.values()){
      if(++scanned>limit)throw new Error('文件夹项目超过 10000 个，请分批选择子文件夹');
      const relativePath=prefix+handle.name;
      if(handle.kind==='directory')await walk(handle,relativePath+'/');
      else if(handle.kind==='file'&&supported.test(handle.name)){
        const file=await handle.getFile();Object.defineProperty(file,'relativePath',{value:relativePath,configurable:true});files.push(file);
      }
    }
  }
  await walk(root,root.name+'/');return files;
}
export async function chooseFolder({picker,fallback,onSelected,onScan=()=>{}}){
  if(typeof picker!=='function'){fallback();return;}
  let directory;
  try{directory=await picker({id:'minelink-music-folder',mode:'read',startIn:'music'});}
  catch(e){if(e.name==='AbortError')return;throw new Error('无法选择文件夹：'+e.message);}
  onScan();await onSelected(await collectFolder(directory));
}
