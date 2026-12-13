'use strict';
function projectMenu(){
 modal('项目操作','<div class="menu-list"><button id="menuRename">'+icon('edit')+'重命名项目</button><button id="menuExport">'+icon('download')+'导出项目备份（含视频）</button><button id="menuImport">'+icon('folder')+'打开项目备份</button><button id="menuNew">'+icon('plus')+'新建空白项目</button></div>');
 $('menuRename').onclick=rename;$('menuExport').onclick=()=>safe(exportProject);$('menuImport').onclick=()=>pick('.json,.muse.json',importProject);
 $('menuNew').onclick=()=>confirmReplacement('新建空白项目',()=>{const p={version:1,id:uid(),title:'未命名项目',global:{character:'',scene:'',axis:''},shots:[newShot(0)]};replaceProject(p);rename()});
}
async function exportProject(){
 const p={...project,shots:[]};for(const s of project.shots){const shot={...s};if(s.media){const {blob,...m}=s.media;shot.media={...m,encoded:await blobData(blob)}}p.shots.push(shot)}
 download(new Blob([JSON.stringify({format:'muse-canvas',project:p})],{type:'application/json'}),fileName(p.title)+'.muse.json');toast('已导出项目备份')
}
function confirmReplacement(title,fn){modal(title,'<p class="notice">此操作会替换当前工作区。需要保留当前项目时，可以先下载完整备份。</p><div class="dialog-actions"><button class="button" id="backupNow">备份当前项目</button><button class="button" id="cancelReplace">取消</button><button id="doReplace" class="button accent">确认替换</button></div>');$('backupNow').onclick=()=>safe(exportProject);$('cancelReplace').onclick=closeModal;$('doReplace').onclick=()=>safe(fn)}
function replaceProject(p){closeModal();project=p;selected=p.shots[0].id;changed();render();fit()}
const validImage=x=>typeof x==='string'&&(!x||/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x)&&x.length<12582912);
function validateProject(p){
 if(!p||p.version!==1||!Array.isArray(p.shots)||!p.shots.length||p.shots.length>60)throw Error('项目格式或镜头数量无效。');
 const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
 if(!idOk(p.id)||typeof p.title!=='string'||p.title.length>60)throw Error('项目名称或标识无效。');
 if(!p.global||Object.keys(defaults).some(k=>typeof p.global[k]!=='string'||p.global[k].length>2000))throw Error('全局设定无效。');
 const ids=new Set();const shots=p.shots.map((raw,i)=>{
  if(!raw||!idOk(raw.id)||ids.has(raw.id)||!shotsizes.includes(raw.size)||!motions.includes(raw.motion)||!Number.isFinite(raw.seconds)||raw.seconds<1||raw.seconds>120||!['own','inherit'].includes(raw.mode))throw Error('镜头 '+(i+1)+' 的参数无效。');
  ids.add(raw.id);
  for(const [k,max] of [['title',60],['action',4000],['end',1500]])if(typeof raw[k]!=='string'||raw[k].length>max)throw Error('镜头文字无效。');
  if(!['start','target','guide'].every(k=>validImage(raw[k])))throw Error('参考图格式无效。');
  for(const k of ['x','y'])if(!Number.isFinite(raw[k])||Math.abs(raw[k])>1e6)throw Error('镜头坐标无效。');
  let s={...newShot(i)};for(const k of ['id','title','size','motion','seconds','action','end','start','target','guide','mode','x','y'])s[k]=raw[k];
  if(raw.imagePrompt!==undefined){if(typeof raw.imagePrompt!=='string'||raw.imagePrompt.length>4000)throw Error('分镜图提示词无效。');s.imagePrompt=raw.imagePrompt}
  if(raw.framePrompts!==undefined){
   if(!raw.framePrompts||typeof raw.framePrompts!=='object'||Array.isArray(raw.framePrompts))throw Error('关键帧提示词格式无效。');
   const prompts={};
   for(const [role,prompt] of Object.entries(raw.framePrompts)){
    if(!['start','guide','target'].includes(role)||typeof prompt!=='string'||prompt.length>4000)throw Error('关键帧提示词无效。');
    prompts[role]=prompt;
   }
   s.framePrompts=prompts;
  }
  if(raw.ticket){if(!idOk(raw.ticket.id)||!idOk(raw.ticket.sig))throw Error('任务标识无效。');s.ticket={id:raw.ticket.id,sig:raw.ticket.sig};if(['draft','attention','attempted','confirmed'].includes(raw.ticket.delivery))s.ticket.delivery=raw.ticket.delivery}
  if(raw.media){const m=raw.media;if(!idOk(m.id)||!idOk(m.sig)||!validImage(m.first)||!m.first||!validImage(m.last)||!m.last||!Number.isFinite(m.seconds)||m.seconds<=0||typeof m.encoded!=='string'||!/^data:video\/[a-z0-9.+-]+;base64,/i.test(m.encoded))throw Error('成片数据无效。');
   const blob=decodeData(m.encoded);if(blob.size>128*1024*1024||!blob.size)throw Error('视频大小超出限制。');s.media={id:m.id,sig:m.sig,first:m.first,last:m.last,seconds:m.seconds,blob,name:String(m.name||'clip.mp4').slice(0,180)}}
  return s});
 return {version:1,id:p.id,title:p.title,global:Object.fromEntries(Object.keys(defaults).map(k=>[k,p.global[k]])),shots}
}
async function importProject(f){if(f.size>500*1024*1024)throw Error('项目文件超过 500 MB。');const j=JSON.parse(await f.text());if(j.format!=='muse-canvas')throw Error('请选择由画布导出的 .muse.json 项目。');const p=validateProject(j.project);confirmReplacement('打开「'+p.title+'」',()=>replaceProject(p))}
function help(){modal('画布使用方法','<ol class="steps"><li>在左侧「设定」填写跨镜头共用的角色、场景和运动方向。</li><li>在检查器编辑本镜动作，指定结束姿态和参考图。</li><li>选择「发送到 Muse」，将任务和图片带入你的 Muse 会话。</li><li>把生成的视频回传或导入对应镜头。下一镜选择「继承上镜」即可使用它的真实尾帧。</li><li>用「对照画面」检查切点，再按镜头序列预览。拖动时间线可改顺序。</li></ol><div class="dialog-block"><p class="hint">鼠标滚轮缩放，按住空格拖动画布。项目存在当前浏览器中，右上角项目菜单可备份和恢复。</p></div>')}
const crcTable=Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(a){let c=0xffffffff;for(const v of a)c=crcTable[(c^v)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function zipFiles(entries){
 const enc=new TextEncoder(),local=[],central=[];let pos=0,centralLen=0;
 function header(n){const b=new Uint8Array(n),v=new DataView(b.buffer);return {b,u16:(o,x)=>v.setUint16(o,x,true),u32:(o,x)=>v.setUint32(o,x,true)}}
 for(const [name,bytes]of entries){const filename=enc.encode(name),crc=crc32(bytes),l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,2048);l.u16(12,33);l.u32(14,crc);l.u32(18,bytes.length);l.u32(22,bytes.length);l.u16(26,filename.length);local.push(l.b,filename,bytes);
 const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,2048);c.u16(14,33);c.u32(16,crc);c.u32(20,bytes.length);c.u32(24,bytes.length);c.u16(28,filename.length);c.u32(42,pos);central.push(c.b,filename);centralLen+=46+filename.length;pos+=30+filename.length+bytes.length}
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,entries.length);end.u16(10,entries.length);end.u32(12,centralLen);end.u32(16,pos);return new Blob([...local,...central,end.b],{type:'application/zip'})
}
function taskPacket(s){return {id:uid(),sig:signature(s),projectId:project.id,shotId:s.id,title:project.title+' / '+pad(idx(s)+1)+' '+s.title,text:taskText(s),assets:taskAssets(s)}}
function markTicket(s,t){s.ticket={id:t.id,sig:t.sig};changed();render()}
async function exportTask(s,t){
 const txt=new TextEncoder(),entries=[['prompt.txt',txt.encode(t.text)],['shot.json',txt.encode(JSON.stringify({project:t.projectId,shot:t.shotId,task:t.id,reference:ref(s).label,seconds:s.seconds,aspect:'16:9'},null,2))]];
 for(const a of t.assets)entries.push([a.name,new Uint8Array(await decodeData(a.src).arrayBuffer())]);
 download(zipFiles(entries),fileName(project.title)+'-SHOT-'+pad(idx(s)+1)+'.zip');markTicket(s,t);toast('指令和参考图已打包')
}
function connection(){
 const loopback=location.origin==='http://127.0.0.1:8765';
 modal('Muse 浏览器连接','<p class="notice">'+(connected?'已连接。选中镜头即可核对指令并发送到 Muse。':'当前可下载镜头任务包。安装连接器可在已登录的浏览器中直接传递镜头。')+'</p><div class="dialog-block"><h3>在 Chrome 或 Edge 中启用</h3><ol class="steps"><li>运行项目的 <span class="code">serve.py</span>，在同一浏览器打开本机画布和 Muse。</li><li>打开扩展管理，启用开发者模式，选择「加载已解压的扩展程序」。</li><li>选择项目中的 <span class="code">connector</span> 文件夹，刷新画布，再点击「发送到 Muse」。</li></ol></div><p class="hint">直接提交会使用你当前的 Muse 账号。连接器会核对输入框文字和参考图；需要人工核对时，提示会出现在 Muse 任务面板。</p><div class="dialog-actions">'+(!loopback?'<a class="button" href="http://127.0.0.1:8765/" target="_blank" rel="noopener">打开本机工作台 ↗</a>':'')+'<button class="button accent" id="finishConnect">完成</button></div>');$('finishConnect').onclick=closeModal
}
function handoff(s){
 const t=taskPacket(s),direct=connected && connectorVersion>=2;
 const message=direct?'草稿可在 Muse 中检查。直接提交会在当前浏览器新开的 Muse 聊天页核对文字、附件并点击发送，可能使用你的生成额度。':connected?'连接器将打开 Muse。更新连接器可使用直接提交。':'可复制指令，或下载任务包并解压，在 Muse 中添加参考图。';
 const preview=t.assets.map(a=>'<span class="chip">'+esc(a.name)+'</span>').join('');
 modal('发送镜头到 Muse','<div class="shot-kicker">SHOT / '+pad(idx(s)+1)+'</div><h3 style="margin:5px 0 10px">'+esc(s.title)+'</h3><p class="hint">'+message+'</p><textarea class="input handoff-text" id="promptPreview" readonly aria-label="生成指令">'+esc(t.text)+'</textarea><div class="ref-options">'+preview+'</div><div class="dialog-actions"><button class="button" id="copyPrompt">'+icon('copy')+'复制指令</button><button class="button" id="zipTask">'+icon('download')+'下载任务包</button><button class="button" id="openMuse">'+(connected?'填入 Muse 草稿':'打开 Muse')+' ↗</button>'+(direct?'<button class="button accent" id="directMuse">直接提交到 Muse ↗</button>':'')+'</div>');
 $('copyPrompt').onclick=async()=>{if(await clipboard(t.text)){toast('已复制镜头指令')}else{$('promptPreview').select();toast('请复制所选指令')}};
 $('zipTask').onclick=()=>safe(()=>exportTask(s,t));
 async function transmit(mode){
  if(signature(s)!==t.sig || !project.shots.includes(s))throw Error('镜头已修改，请重新打开任务预览。');
  if(!connected){window.open('https://muse.ai/','_blank','noopener,noreferrer');markTicket(s,t);return}
  for(const b of $('dialogBody').querySelectorAll('button'))b.disabled=true;
  const previous=s.ticket;
  markTicket(s,t);
  try{
   const reply=await bridgeRequest(mode,t);
   if(!reply.ok)throw Error(reply.error||'连接器未响应');
   closeModal();toast('已交给 Muse 连接器，请在 Muse 标签页查看传递结果。')
  }catch(e){
   if(s.ticket?.id===t.id && !s.ticket.delivery){s.ticket=previous;changed();render()}
   throw e
  }
 }
 $('openMuse').onclick=()=>safe(()=>transmit('send'));
 if(direct)$('directMuse').onclick=()=>safe(()=>transmit('direct'))
}
let previewCleanup=null;
function preview(){
 previewCleanup?.();const seq=project.shots.map(s=>({...s})),times=[0];for(const s of seq)times.push(times.at(-1)+duration(s));const length=times.at(-1);
 modal('镜头序列预览','<div class="preview-screen" id="previewScreen"></div><div class="preview-caption"><strong id="previewName"></strong><small id="previewKind"></small></div><div class="preview-controls"><button id="playToggle" class="button small"></button><input id="scrubber" type="range" min="0" max="'+length+'" step=".01" value="0" aria-label="序列播放位置"><span id="timecode" class="time"></span></div>',true);
 let pos=0,which=-1,playing=false,raf=0,stamp=0,video=null,url='',disposed=false;
 function clearVideo(){if(video){video.pause();video.removeAttribute('src');video.load();video=null}if(url)URL.revokeObjectURL(url);url=''}
 function refresh(time,seek=false){
  pos=Math.max(0,Math.min(length,time));const i=Math.max(0,times.slice(1).findIndex(v=>v>pos));const index=pos>=length?seq.length-1:i,s=seq[index],offset=pos-times[index];
  if(which!==index){which=index;clearVideo();$('previewScreen').replaceChildren();
   if(s.media){video=document.createElement('video');video.playsInline=true;video.preload='auto';video.controls=false;const v=video;url=URL.createObjectURL(s.media.blob);v.src=url;$('previewScreen').append(v);v.onloadedmetadata=()=>{if(disposed||video!==v)return;v.currentTime=Math.min(pos-times[index],v.duration);if(playing)v.play().catch(()=>{if(v===video)pause()})};v.onended=()=>{if(playing)refresh(times[index+1],true)};v.onerror=()=>{if(v===video&&!disposed&&v.getAttribute('src')){pause();toast('该视频无法播放，请重新导入可解码的文件。')}}}
   else $('previewScreen').innerHTML=imageTag(thumb(s),s.title);
   $('previewName').textContent='SHOT '+pad(index+1)+' / '+s.title;$('previewKind').textContent=s.media?'成片视频':'静态分镜预演';
  }else if(seek&&video&&video.readyState>=1)video.currentTime=offset;
  $('scrubber').value=pos;$('timecode').textContent=fmt(pos)+' / '+fmt(length);if(pos>=length&&playing)pause()
 }
 function tick(t){if(!playing||disposed)return;const dt=stamp?Math.min(.3,(t-stamp)/1000):0;stamp=t;if(video){if(video.readyState>=2)refresh(times[which]+video.currentTime)}else refresh(pos+dt);if(playing)raf=requestAnimationFrame(tick)}
 function updateBtn(){$('playToggle').innerHTML=icon(playing?'pause':'play')+(playing?'暂停':'播放')}
 function pause(){playing=false;cancelAnimationFrame(raf);video?.pause();updateBtn()}
 function play(){if(pos>=length)refresh(0,true);playing=true;stamp=0;if(video&&video.readyState>=1){const v=video;v.play().catch(()=>{if(v===video)pause()})}updateBtn();raf=requestAnimationFrame(tick)}
 $('playToggle').onclick=()=>playing?pause():play();$('scrubber').oninput=e=>{refresh(Number(e.target.value),true);stamp=0};refresh(0);updateBtn();
 const onClose=()=>{if(!$('dialog').open)cleanup()};
 const cleanup=()=>{disposed=true;cancelAnimationFrame(raf);clearVideo();$('dialog').removeEventListener('close',onClose);previewCleanup=null};$('dialog').addEventListener('close',onClose);previewCleanup=cleanup
}


