const catalog=globalThis.minelinkThemes;
const clampPosition=(position,count)=>Math.max(0,Math.min(count-1,position));
const buttons=track=>[...track.querySelectorAll('[data-home-style]')];
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let themeDrag=null,lastTaskbarTheme='';
const scrubProperties=["--scrub-bg","--scrub-accent","--scrub-glow"];
const mix=(from,to,weight)=>"color-mix(in oklab, "+from+" "+weight+"%, "+to+")";

export function applyTheme(value,{preview=false}={}){
 let stored;try{stored=localStorage.getItem('minelink-home-style');}catch{}
 const root=document.documentElement,previous=root.dataset.theme,theme=catalog.use(value||stored);
 const palette=catalog.palette(theme);
 if(palette){
  const [, ,accent,background]=palette,signature=accent+background;
  if(signature!==lastTaskbarTheme){lastTaskbarTheme=signature;window.minelinkBridge?.postMessage({type:'taskbar-theme',accent,background});}
 }
 const main=document.querySelector('main');if(main)main.dataset.homeStyle=theme;
 if(value&&!preview)try{localStorage.setItem('minelink-home-style',theme);}catch{}
 for(const track of document.querySelectorAll('[data-theme-track]')){
  const choices=buttons(track),index=choices.findIndex(button=>button.dataset.homeStyle===theme);
  if(!track.style.getPropertyValue('--theme-count')){
   track.style.setProperty('--theme-count',choices.length);
   for(const button of choices)button.style.setProperty('--swatch',button.dataset.swatch);
  }
  choices.forEach((button,position)=>{const pressed=String(index===position);if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);});
  if(!preview&&choices[index])showThemeButton(choices[index],track);
 }
 if(previous!==theme)window.dispatchEvent(new Event('minelink-theme'));
 return theme;
}

function showThemeButton(button,track){
 const viewport=track.parentElement,rect=button.getBoundingClientRect(),visible=viewport.getBoundingClientRect();
 if(rect.left<visible.left)viewport.scrollLeft+=rect.left-visible.left;
 else if(rect.right>visible.right)viewport.scrollLeft+=rect.right-visible.right;
}

export function themeChoices(){
 const current=document.documentElement.dataset.theme,choices=catalog.list();
 const swatches=choices.map(([id,name,color])=>`<button type="button" data-home-style="${id}" data-swatch="${color}" aria-pressed="${id===current}" aria-label="${escape(name)}" title="${escape(name)}"><span>${escape(name)}</span></button>`).join('');
 return `<div class="home-style-choices" data-theme-choices><div class="theme-track" data-theme-track role="group" aria-label="界面主题">${swatches}<div class="theme-flow" aria-hidden="true" hidden><i></i><span></span></div></div></div>`;
}

export function themeEditor(){
 const choices=catalog.list(),active=document.documentElement.dataset.theme;
 const [id,name,accent,bg,glow=accent]=choices.find(([id])=>id===active)||choices[0];
 return `<form class="theme-editor" data-theme-editor>
 <label>编辑主题<select name="preset" aria-label="编辑主题">${choices.map(([id,name])=>`<option value="${id}" ${id===active?'selected':''}>${escape(name)}</option>`).join('')}</select></label>
 <label>名称<input name="name" value="${escape(name)}" required maxlength="24" autocomplete="off"></label>
 <div class="theme-editor-colors"><label>背景<input name="bg" type="color" value="${bg}"></label><label>强调色<input name="accent" type="color" value="${accent}"></label><label>背景光<input name="glow" type="color" value="${glow}"></label></div>
 <div class="theme-editor-actions"><button class="secondary" type="submit">保存为新主题</button>
 <button class="secondary" type="submit" value="update" ${id.startsWith('custom-')?'':'hidden'}>保存修改</button>
 <button class="secondary danger" type="button" data-theme-remove ${choices.length<=1?'disabled':''}>移除主题</button>
 <button class="secondary" type="button" data-theme-restore ${catalog.hasHidden()?'':'hidden'}>恢复内置主题</button></div>
 <p role="status" data-theme-status></p></form>`;
}
function rebuildThemes(editor,message,active){
 for(const bar of document.querySelectorAll('[data-theme-choices]'))bar.outerHTML=themeChoices();
 applyTheme(active);
 editor.outerHTML=themeEditor();
 const current=document.querySelector('[data-theme-editor]');
 current.querySelector('[data-theme-status]').textContent=message;
 current.elements.name.focus({preventScroll:true});
}
document.addEventListener('submit',event=>{
 const editor=event.target.closest('[data-theme-editor]');if(!editor)return;
 event.preventDefault();
 const fields=editor.elements;
 try{
  const id=catalog.save({id:event.submitter?.value==='update'?fields.preset.value:null,name:fields.name.value,
   bg:fields.bg.value,accent:fields.accent.value,glow:fields.glow.value});
  rebuildThemes(editor,'主题已保存',id);
 }catch(error){editor.querySelector('[data-theme-status]').textContent=error.message;}
});
document.addEventListener('change',event=>{
 if(!event.target.matches('[data-theme-editor] select[name="preset"]'))return;
 const editor=event.target.form;
 const [id,name,accent,bg,glow=accent]=catalog.list().find(item=>item[0]===event.target.value);
 editor.elements.name.value=name;
 editor.elements.bg.value=bg;editor.elements.accent.value=accent;editor.elements.glow.value=glow;
 editor.querySelector('[value=update]').hidden=!id.startsWith('custom-');
 applyTheme(id);
});
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-theme-remove],[data-theme-restore]');if(!button)return;
 const editor=button.closest('[data-theme-editor]');
 try{
  const restore=button.hasAttribute('data-theme-restore');
  if(restore)catalog.restore();else catalog.remove(editor.elements.preset.value);
  rebuildThemes(editor,restore?'已恢复内置主题':'主题已移除',document.documentElement.dataset.theme);
 }catch(error){editor.querySelector('[data-theme-status]').textContent=error.message;}
});
export function animateFavorite(button,selected){
 if(!button?.getClientRects().length||document.hidden||document.documentElement.dataset.activity==='lowest'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const heart=button.querySelector('svg')||button;
 heart.getAnimations().forEach(animation=>{if(animation.id==='favorite-feedback')animation.cancel();});
 const animation=heart.animate([{opacity:.6,scale:selected ? .88 : 1.07,fillOpacity:selected ? 0 : 1},{opacity:1,scale:1,fillOpacity:1}],{duration:180,easing:'ease-out'});
 animation.id='favorite-feedback';
}
function flowGeometry(drag,x){
 const {track,choices,flow}=drag;
 const {left,width}=track.getBoundingClientRect();
 const cell=width/choices.length;
 const center=Math.max(cell/2,Math.min(width-cell/2,x-left));
 const delta=center-(drag.center??center);
 drag.tail=Math.max(-cell*.65,Math.min(cell*.65,(drag.tail||0)*.55+delta*.9));
 drag.center=center;
 flow.style.left=(center-cell/2)+'px';
 flow.style.width=(cell-4)+'px';
 flow.style.setProperty('--flow-stretch',String(1+Math.abs(drag.tail)/cell));
 flow.style.setProperty('--flow-height',String(1-Math.abs(drag.tail)/cell*.18));
 flow.style.setProperty('--flow-origin',drag.tail<0?'left':'right');
}
function finishFlow(drag,target){
 const {track,flow}=drag;
 if(flow.hidden)return;
 const origin=flow.offsetLeft;
 const left=target?.offsetLeft??origin;
 track.dataset.themeSettling='';
 flow.style.left=left+'px';
 const easing='linear(0, .32 19%, .8 44%, 1.045 66%, 1.014 82%, 1)';
 const motion=flow.animate([
  {translate:(origin-left)+'px',scale:flow.style.getPropertyValue('--flow-stretch')+' '+flow.style.getPropertyValue('--flow-height'),opacity:1,offset:0},
  {scale:'1.06 .97',opacity:.9,offset:.52},
  {translate:'0px',scale:'1 1',opacity:0,offset:1},
 ],{duration:360,easing});
 const icon=flow.querySelector('i').animate([{scale:1},{scale:.7,offset:.38},{scale:1.13,offset:.72},{scale:1}],{duration:300});
 flow.querySelector('span').animate([{opacity:1},{opacity:0}],{duration:325});
 motion.finished.catch(()=>{}).finally(()=>{
  if(drag.track.hasAttribute('data-dragging'))return;
  icon.cancel();flow.hidden=true;delete track.dataset.themeSettling;
 });
}
function moveThemeDrag(clientX){
 const drag=themeDrag;
 if(!drag)return;
 const {track,choices}=drag;
 if(!track.isConnected){endThemeDrag(true);return;}
 const {left,width}=track.getBoundingClientRect();
 if(!width)return;
 const position=clampPosition((clientX-left)/width*choices.length-.5,choices.length),index=Math.round(position);
 if(drag.moved&&drag.position!==position){
  drag.position=position;
  track.dataset.themeSliding='';
  if(drag.animate){drag.flow.hidden=false;flowGeometry(drag,clientX);}
  const start=Math.floor(position),end=Math.ceil(position),weight=+(100-(position-start)*100).toFixed(1);
  const a=drag.palettes[start],b=drag.palettes[end],root=document.documentElement;
  root.dataset.themeScrub=["low","lowest"].includes(root.dataset.visualQuality)?"low":"active";
  root.style.setProperty("--scrub-bg",mix(a[3],b[3],weight));
  root.style.setProperty("--scrub-accent",mix(a[2],b[2],weight));
  root.style.setProperty("--scrub-glow",mix(a[4]||a[2],b[4]||b[2],weight));
 }
 if(drag.index===index)return;
 choices[drag.index]?.removeAttribute('data-theme-preview');
 drag.index=index;
 choices[index].setAttribute('data-theme-preview','');
 drag.flow.style.setProperty('--swatch',choices[index].dataset.swatch);
 drag.flow.querySelector('span').textContent=choices[index].textContent;
}
function scrollThemeDrag(){
 const drag=themeDrag;
 if(!drag)return;
 const viewport=drag.track.parentElement,{left,right}=viewport.getBoundingClientRect(),x=drag.x;
 moveThemeDrag(x);
 if(!themeDrag)return;
 const speed=x<left+18?-8:x>right-18?8:0;
 if(!speed)return;
 const before=viewport.scrollLeft;
 viewport.scrollLeft+=speed;
 if(before!==viewport.scrollLeft){
  moveThemeDrag(x);
  if(themeDrag)drag.frame=requestAnimationFrame(scrollThemeDrag);
 }
}
function endThemeDrag(cancelled){
 if(!themeDrag)return;
 const drag=themeDrag,{track,index,pointer,choices,frame}=drag;themeDrag=null;
 cancelAnimationFrame(frame);
 const root=document.documentElement;
 delete root.dataset.themeScrub;
 scrubProperties.forEach(property=>root.style.removeProperty(property));
 track.removeAttribute('data-dragging');
 delete track.dataset.themeSliding;
 track.style.removeProperty('--theme-drag-position');
 if(track.hasPointerCapture(pointer))track.releasePointerCapture(pointer);
 choices[index]?.removeAttribute('data-theme-preview');
 const target=cancelled?choices.find(button=>button.getAttribute('aria-pressed')==='true'):choices[index];
 if(!cancelled&&target)applyTheme(target.dataset.homeStyle);
 finishFlow(drag,target);
}
document.addEventListener('pointerdown',event=>{
 const track=event.target.closest('[data-theme-track]');
 if(!track||themeDrag||!event.isPrimary||event.button!==0)return;
 const choices=buttons(track);
 const palettesById=new Map(catalog.list().map(palette=>[palette[0],palette]));
 const palettes=choices.map(button=>palettesById.get(button.dataset.homeStyle));
 if(!palettes.length||palettes.some(palette=>!palette))return;
 const flow=track.querySelector('.theme-flow');
 for(const item of [flow,...flow.children])for(const effect of item.getAnimations())effect.cancel();
 flow.hidden=true;delete track.dataset.themeSettling;
 themeDrag={track,choices,palettes,flow,pointer:event.pointerId,index:-1,startX:event.clientX,
  animate:document.documentElement.dataset.visualQuality!=='lowest'&&!matchMedia('(prefers-reduced-motion: reduce)').matches};
 flowGeometry(themeDrag,event.clientX);
 track.setPointerCapture(event.pointerId);
 track.setAttribute('data-dragging','');
 moveThemeDrag(event.clientX);
});
document.addEventListener('pointermove',event=>{
 const drag=themeDrag;if(drag?.pointer!==event.pointerId)return;
 drag.x=event.clientX;
 if(Math.abs(drag.x-drag.startX)>3)drag.moved=true;
 cancelAnimationFrame(drag.frame);
 drag.frame=requestAnimationFrame(scrollThemeDrag);
});
document.addEventListener('pointerup',event=>{if(themeDrag?.pointer===event.pointerId){moveThemeDrag(event.clientX);endThemeDrag(false);}});
for(const type of ['pointercancel','lostpointercapture'])document.addEventListener(type,event=>{if(themeDrag?.pointer===event.pointerId)endThemeDrag(true);});
window.addEventListener('blur',()=>endThemeDrag(true));
document.addEventListener('click',event=>{const button=event.target.closest('[data-theme-track] [data-home-style]');if(button)applyTheme(button.dataset.homeStyle);});
document.addEventListener('keydown',event=>{
 const button=event.target.closest('[data-theme-track] [data-home-style]');
 if(!button)return;
 const choices=buttons(button.parentElement);
 const direction={ArrowLeft:-1,ArrowRight:1,Home:-choices.length,End:choices.length}[event.key];
 if(!direction)return;
 event.preventDefault();
 const next=choices[clampPosition(choices.indexOf(button)+direction,choices.length)];
 next.focus({preventScroll:true});
 applyTheme(next.dataset.homeStyle);
});
const controls=new WeakMap();let opened;
function close(){if(!opened)return;opened.panel.remove();opened.button.setAttribute('aria-expanded','false');opened=null;}
function decorate(select){let control=controls.get(select);if(control){control.sync();return;}if(select.multiple||select.size>1)return;select.classList.add('theme-native-select');select.tabIndex=-1;select.setAttribute('aria-hidden','true');const button=document.createElement('button');button.type='button';button.className='rounded-select';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('aria-label',select.getAttribute('aria-label')||select.closest('label')?.textContent.trim().slice(0,40)||'选择选项');select.after(button);
 const caption=document.createElement('span');caption.className='select-caption';const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg');arrow.setAttribute('viewBox','0 0 16 16');arrow.setAttribute('aria-hidden','true');arrow.classList.add('select-chevron');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','m4 6 4 4 4-4');arrow.append(path);button.append(caption,arrow);
 const sync=()=>{const text=select.selectedOptions[0]?.textContent||'请选择';if(caption.textContent!==text)caption.textContent=text;button.disabled=select.disabled;};sync();controls.set(select,{sync});select.addEventListener('change',sync);
 const show=()=>{if(opened?.button===button){close();return;}close();const panel=document.createElement('div');panel.className='rounded-options';panel.setAttribute('role','listbox');for(const option of select.options){const choice=document.createElement('button');choice.type='button';choice.textContent=option.textContent;choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(option.selected));choice.disabled=option.disabled;choice.onclick=()=>{select.value=option.value;sync();close();select.dispatchEvent(new Event('change',{bubbles:true}));button.focus();};panel.append(choice);}if(select.options.length>24){const filter=document.createElement('input');filter.type='search';filter.placeholder='搜索字体或选项';filter.setAttribute('aria-label','搜索选项');filter.style.cssText='width:100%;box-sizing:border-box;padding:10px;position:sticky;top:0';filter.addEventListener('input',()=>{const query=filter.value.toLocaleLowerCase();for(const item of panel.querySelectorAll('[role=option]'))item.hidden=!item.textContent.toLocaleLowerCase().includes(query);});panel.prepend(filter);}const parent=button.closest('dialog[open]')||document.body;parent.append(panel);const rect=button.getBoundingClientRect();panel.style.minWidth=Math.min(360,Math.max(180,rect.width))+'px';panel.style.left=Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,rect.left))+'px';panel.style.top=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,rect.bottom+8))+'px';button.setAttribute('aria-expanded','true');opened={panel,button};panel.addEventListener('keydown',event=>{const buttons=[...panel.querySelectorAll('button:not(:disabled):not([hidden])')],index=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus();}if(event.key==='Escape'){event.preventDefault();close();button.focus();}});};button.onclick=show;button.onkeydown=event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();show();opened?.panel.querySelector('[aria-selected=true]:not(:disabled),button:not(:disabled)')?.focus();}};
}
function scan(){document.querySelectorAll('select').forEach(decorate);if(opened&&!opened.button.isConnected)close();}
function observeSelects(){scan();new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(node.nodeType!==1)continue;if(node.matches('select'))decorate(node);else node.querySelectorAll('select').forEach(decorate);}if(opened&&!opened.button.isConnected)close();}).observe(document.body,{childList:true,subtree:true});}
if(document.body)observeSelects();else document.addEventListener('DOMContentLoaded',observeSelects);
document.addEventListener('minelink-selects',scan);document.addEventListener('pointerdown',event=>{if(opened&&!opened.panel.contains(event.target)&&!opened.button.contains(event.target))close();});document.addEventListener('scroll',event=>{if(opened&&!opened.panel.contains(event.target))close();},true);window.addEventListener('blur',close);

document.addEventListener('click',event=>{
 const toggle=event.target.closest('[data-dark-toggle]');
 if(!toggle)return;
 const dark=document.documentElement.dataset.theme==='forest';
 applyTheme(dark?'light':'forest');
 const editor=document.querySelector('[data-theme-editor]');
 if(editor)editor.outerHTML=themeEditor();
});

document.addEventListener('click',event=>{
 const control=event.target.closest('button.switch,.pref-field input[type=checkbox],.theme-background-sound input[type=checkbox]');
 if(!control||control.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('effects-off'))return;
 control.setAttribute('data-jelly-slide','');
 const clear=()=>control.removeAttribute('data-jelly-slide');
 control.addEventListener('animationend',clear,{once:true});
 setTimeout(clear,370);
});
