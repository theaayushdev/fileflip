const $ = selector => document.querySelector(selector);
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const model = $('.model');
const formats = [
  {type:'PDF', hint:'Compress PDF', x:277, y:83, file:'compressed.pdf', name:'Field Notes (1).pdf', size:'118 KB',
   path:'M190 107 L234 10 Q240 0 254 4 C312 20 354 57 378 110 Q383 121 370 124 L190 162Z'},
  {type:'DOCX', hint:'Editable Word', x:307, y:193, file:'document.docx', name:'Field Notes.docx', size:'123 KB', cls:'word',
   path:'M190 171 L374 132 Q386 129 389 141 C398 170 398 211 391 241 Q389 252 375 250 L190 229Z'},
  {type:'IMG', hint:'Single image', x:283, y:302, file:'image.jpg', name:'Field Notes.jpg', size:'142 KB', cls:'photo',
   path:'M190 237 L372 258 Q387 259 381 273 C359 326 321 361 273 381 Q260 386 251 374 L190 287Z'}
];
const original = {type:'PDF',file:'original.pdf',name:'Field Notes.pdf',size:'119 KB'};
function resize(){
 const space = $('.try-area').getBoundingClientRect();
 const scale = Math.max(.55,Math.min(1.17,(space.height - (innerWidth<=760?20:0))/386,(space.width-14)/410));
 model.style.setProperty('--scale',scale);
}
new ResizeObserver(resize).observe($('.try-area'));
resize();
const tools = $('#tools').innerHTML;
const buttons = formats.map((format,i)=>{
 const item = document.createElement('button');
 item.className = 'slice';
 item.style.clipPath = 'path("' + format.path + '")';
 item.innerHTML = '<span style="left:'+format.x+'px;top:'+format.y+'px"><strong>'+format.type+'</strong><small>'+format.hint+'</small><i>'+(i+1)+'</i></span>';
 item.setAttribute('aria-label','Preview sample as '+format.type);
 $('#fan').append(item);
 item.onclick=()=>showFile(format);
 item.onpointerenter=()=>{model.classList.add('interacted'); highlight(i)};
 item.onfocus=()=>highlight(i);
 return item;
});
let selected=-1;
function highlight(index){
 buttons.forEach((item,i)=>item.classList.toggle('active',i===index));
}
function restoreHighlight(){
 highlight(selected===-1?2:selected);
}
model.addEventListener('pointerleave',restoreHighlight);
model.addEventListener('focusout',restoreHighlight);
function showFile(data,animate=true){
 selected = formats.indexOf(data);
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===selected));
 document.querySelectorAll('[data-sample]').forEach((b,i)=>b.setAttribute('aria-pressed',i===selected));
 const file = $('#file');
 const card = $('.file-card');
 if(animate){
  model.classList.add('interacted');
  card.classList.remove('flip');
  void card.offsetWidth;
  card.classList.add('flip');
 }
 file.innerHTML = '<div class="doc '+(data.cls||'')+'"><div class="sheet"></div><span>'+data.type+'</span></div><b>'+data.name+'</b><small>'+data.size+' · '+(selected===-1?'Documents':'Sample result')+'</small>';
 $('#tools').innerHTML = selected===-1?tools:'<button id="reset">Reset</button><a href="sample/'+data.file+'" download="'+data.name+'">'+icon('get')+'Save</a>';
 if(selected!==-1) $('#reset').onclick=()=>showFile(original);
 restoreHighlight();
}
showFile(original,false);
$('#examples').innerHTML=[original,...formats].map(f=>'<a href="sample/'+f.file+'" download="'+f.name+'">'+f.name+' · '+f.size+icon('get')+'</a>').join('');
function toggleSample(closed){
 model.classList.toggle('closed',closed);
 $('#reopen').hidden=!closed;
 if(!closed) showFile(original);
}
$('#minimize').onclick=$('#dismiss').onclick=()=>toggleSample(true);
$('#reopen').onclick=()=>toggleSample(false);
const menu=$('.menu');
function menuOpen(open){
 $('#nav').classList.toggle('open',open);
 menu.setAttribute('aria-expanded',open);
}
menu.onclick=()=>menuOpen(!$('#nav').classList.contains('open'));
document.addEventListener('click',event=>{
 const el = event.target;
 if(!el.closest('.menu'))menuOpen(false);
 const opener = el.closest('[data-open]');
 if(opener){
  const modal = document.getElementById(opener.dataset.open);
  modal.showModal();
  if(modal.id==='movie')$('video').play().catch(()=>{});
 }
 if(el.closest('a[href="#sharing-guide"]'))$('#sharing-guide').open=true;
 if(el.closest('.x')||el.closest('dialog a[href^="#"]'))el.closest('dialog').close();
 if(el.tagName==='DIALOG'){
   const r=el.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)el.close();
 }
});
$('#movie').onclose=()=>{const v=$('video');v.pause();v.currentTime=0};
document.addEventListener('keydown',event=>{
 if($('dialog[open]')||event.altKey||event.ctrlKey||event.metaKey)return;
 if(event.key==='Escape'&&$('#nav').classList.contains('open')){menuOpen(false);menu.focus();return;}
 const bounds=model.getBoundingClientRect();
 if(bounds.bottom<=0||bounds.top>=innerHeight||model.classList.contains('closed'))return;
 if(['1','2','3'].includes(event.key))showFile(formats[Number(event.key)-1]);
 if(event.key==='Escape'&&selected!==-1)showFile(original);
});
const steps=[...document.querySelectorAll('.steps button')];
const phases=document.querySelectorAll('.phase');
function walkthrough(i,output=formats[2]){
 steps.forEach((s,j)=>s.setAttribute('aria-pressed',i===j));
 phases.forEach((phase,j)=>phase.hidden=i!==j);
 $('.walk').dataset.step=i;
 if(i===2){
  $('.saved .doc').className='doc '+(output.cls||'');
  $('.filetype').textContent=output===formats[2]?'JPG':output.type;
  $('.saved b').textContent=output.name;
  $('.saved small').textContent='Saved in Documents · '+output.size;
  $('.saved a').href='sample/'+output.file;
  $('.saved a').download=output.name;
 }
}
steps.forEach((step,i)=>step.onclick=()=>walkthrough(i));
$('.keys').onclick=()=>{
 walkthrough(1);
 $('.walk-model .slice').focus({preventScroll:true});
};
buttons.forEach((button,i)=>{
 const choice=button.cloneNode(true);
 choice.classList.remove('active');
 choice.removeAttribute('aria-pressed');
 choice.onclick=()=>{
  walkthrough(2,formats[i]);
  $('.saved a').focus({preventScroll:true});
 };
 $('.walk-model .fan').append(choice);
});
function sizeWalkthrough(){
 const stage=$('.walk');
 stage.style.setProperty('--size',Math.min(1.08,stage.clientWidth/475,stage.clientHeight/435));
}
new ResizeObserver(sizeWalkthrough).observe($('.walk'));
sizeWalkthrough();
$('#copybtn').onclick=async()=>{
 const btn=$('#copybtn');
 try {
  await navigator.clipboard.writeText($('#commands').textContent);
  btn.textContent='Copied';
 } catch {
  const range=document.createRange();range.selectNodeContents($('#commands'));
  const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
  btn.textContent='Selected';
 }
 setTimeout(()=>btn.innerHTML=icon('copy'),2400);
};

document.querySelectorAll('[data-sample]').forEach((button,i)=>{
 button.onclick=()=>{
   if(model.classList.contains('closed'))toggleSample(false);
   showFile(formats[i]);
 };
});
const platforms=[...document.querySelectorAll('.platforms button')];
const notes=[
 'Keep the extracted folder in place. Setup may restart GNOME Files. A working Chromium sandbox is required for the popup.',
 'Keep the extracted folder in place. Run these commands in Command Prompt. Setup starts the tray app at sign-in. Explorer integration is experimental.'
];
function chooseSystem(i){
 platforms.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
 $('#osnote').textContent=notes[i];
}
platforms.forEach((button,i)=>button.onclick=()=>chooseSystem(i));
chooseSystem(/Windows/i.test(navigator.userAgent)?1:0);
