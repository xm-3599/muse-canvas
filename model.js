'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID();
const pad=n=>String(n).padStart(2,'0');
const fmt=n=>pad(Math.floor(n/60))+':'+pad(Math.floor(n%60));
const round=n=>Math.round(n*10)/10;
const shotsizes=['大远景','远景','全景','中景','近景','特写'];
const lenses=['EWS','WS','FS','MS','MCU','CU'];
const motions=['固定机位','缓慢推进','横向跟拍','缓慢拉远','平移','手持跟随'];
const defaults={character:'同一位旅人，赤褐色斗篷、深色长靴，斗篷下摆随风向左飘动。',scene:'连绵沙丘，低角度暖色日光从画面左侧照入；保持沙纹、色温和地平线一致。',axis:'旅人由画面左侧向右前方行走，机位保持在动作轴线同一侧。'};
const defaultPos=i=>({x:i*306,y:i%2?54:0});
function newShot(i){return {id:uid(),title:'新镜头',size:'中景',motion:'固定机位',seconds:5,action:'',end:'',guide:'',target:'',start:'',mode:i?'inherit':'own',media:null,ticket:null,...defaultPos(i)}}
function demo(){
 const names=['沙海初现','循迹而行','沙纹留痕'];
 const actions=['以远景交代连绵沙丘。旅人出现在沙脊上，面向画面右侧，镜头缓慢推进。','承接上镜步伐，侧面跟随旅人向右行走。斗篷向左扬起，沙丘脊线保持在背景中。','从左脚落地的动作接入，镜头缓慢下移，停在沙纹与新留下的脚印上。'];
 const ends=['右脚迈出，身体重心向前，斗篷下摆刚刚扬起。','旅人踏上沙脊，左脚落地，头部仍朝向右前方。','旅人走出右侧画面，脚印留在低角度的侧光里。'];
 return {version:1,id:uid(),title:'沙海回声',global:{...defaults},shots:names.map((title,i)=>({...newShot(i),title,action:actions[i],end:ends[i],guide:window.SEEDS[i],size:['大远景','全景','特写'][i],motion:['缓慢推进','横向跟拍','固定机位'][i],seconds:[5,6,4][i]}))};
}
let project,selected,db,revision=0,saved=0,saveTimer,saving=false,storageOK=true,connected=false;
const current=()=>project.shots.find(s=>s.id===selected)||project.shots[0];
const idx=s=>project.shots.indexOf(s);
const prev=s=>project.shots[idx(s)-1];
const duration=s=>s.media?.seconds||s.seconds;
const total=()=>project.shots.reduce((t,s)=>t+duration(s),0);
const thumb=s=>s?.media?.first||s?.guide||s?.start||'';
const imageTag=(src,alt='参考图')=>src?'<img src="'+esc(src)+'" alt="'+esc(alt)+'" draggable="false">':'<span class="empty-img">'+icon('image')+'</span>';
function ref(s){
 const p=prev(s);
 if(p&&s.mode==='inherit'){
   if(p.media)return {img:p.media.last,key:p.id+'/'+p.media.id,label:'上一镜真实尾帧',from:p,real:true};
   return {img:p.guide||'',key:p.id+'/guide/'+(p.guide||''),label:p.guide?'上一镜分镜参考':'上一镜尚无参考帧',from:p,real:false};
 }
 const img=s.start||s.guide;
 return {img,key:'own/'+(img||''),label:s.start?'自定义首帧':s.guide?'本镜分镜参考':'待添加首帧',real:false};
}
function framePrompt(s,role){
 return s.framePrompts?.[role] || (role==='guide'?s.imagePrompt:'') || '';
}
function signature(s){
 const p=prev(s),parts=[ref(s).key,s.action,s.end,s.seconds,s.motion,s.size,s.target,s.guide,s.mode==='inherit'?p?.end:'',project.global];
 if(s.framePrompts)parts.push(...['start','guide','target'].map(role=>framePrompt(s,role)));
 const data=JSON.stringify(parts);let h=2166136261;
 for(let i=0;i<data.length;i++)h=Math.imul(h^data.charCodeAt(i),16777619);
 return (h>>>0).toString(36);
}
function status(s){return s.media?(s.media.sig===signature(s)?'已导入':'需复核'):s.ticket?(s.ticket.sig===signature(s)?'待回传':'设定已改'):'分镜稿'}
function taskText(s){
 const p=prev(s),r=ref(s),g=project.global;
 const frameLines=[['start','首帧'],['guide','构图参考'],['target','目标尾帧']].filter(([role])=>framePrompt(s,role)).map(([role,label])=>label+'提示词：'+framePrompt(s,role));
 return ['请为《'+project.title+'》制作一个独立的视频镜头。','镜头 '+pad(idx(s)+1)+' · '+s.title,'画幅 16:9，目标时长 '+s.seconds+' 秒。景别：'+s.size+'。运镜：'+s.motion+'。','','【连续性设定】','角色：'+(g.character||'未指定'),'场景与光线：'+(g.scene||'未指定'),'方向与轴线：'+(g.axis||'未指定'),'','【本镜动作】',s.action||'依据参考图完成此镜头。',p&&s.mode==='inherit'?'接续上一镜结束动作：'+(p.end||'参考提供的上一镜画面。'):'',r.img?'start.jpg 是'+r.label+'。'+(r.real?'请从这张真实尾帧开始，保持主体位置、姿态和视线。':'以这张分镜图作视觉参考。'):'没有首帧图片，请遵循场景和动作设定。',s.guide&&s.guide!==r.img?'composition.jpg 是本镜构图参考。':'',s.target?'end.jpg 是目标尾帧，逐步过渡到该构图。':'',...frameLines,'结束动作：'+(s.end||'自然收束，保持可接续的姿态。'),'','请返回单独的视频文件，保留自然运动，避免镜内跳切、角色变形和画面文字。'].filter(x=>x!==undefined).join('\n');
}
function taskAssets(s){const r=ref(s);return [{name:'start.jpg',src:r.img},{name:'composition.jpg',src:s.guide&&s.guide!==r.img?s.guide:''},{name:'end.jpg',src:s.target}].filter(a=>a.src)}
function blobData(blob){return new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=()=>reject(fr.error);fr.readAsDataURL(blob)})}
function decodeData(src){const [head,raw]=src.split(',');const bin=atob(raw);const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));return new Blob([bytes],{type:head.slice(5).split(';')[0]})}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
const fileName=v=>v.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,80)||'分镜';
function openDB(){return new Promise((resolve,reject)=>{const q=indexedDB.open('muse-canvas-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('workspace');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
function readProject(){return new Promise((resolve,reject)=>{const q=db.transaction('workspace').objectStore('workspace').get('current');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
function markSave(label,bad=false){$('saveState').innerHTML='<b style="background:'+(bad?'var(--orange)':'var(--green)')+'"></b>'+esc(label)}
function changed(){revision++;markSave('正在保存');clearTimeout(saveTimer);saveTimer=setTimeout(flush,180)}
async function flush(){
 if(saving||revision===saved)return;
 if(!db){markSave('请导出备份',true);return}
 saving=true;const n=revision;let ok=false;
 try{await new Promise((resolve,reject)=>{const tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').put(project,'current');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error)});saved=n;ok=true;storageOK=true;markSave('已保存到本机')}
 catch(e){storageOK=false;markSave('保存失败，请导出',true);toast('本地存储空间不足或不可用，请导出项目备份。')}
 finally{saving=false;if(ok&&revision!==saved)flush()}
}
window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});window.addEventListener('beforeunload',e=>{if(revision!==saved){flush();e.preventDefault();e.returnValue=''}});
let toastTimer;
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3300)}
function modal(title,html,wide=false){if($('dialog').open)$('dialog').close();$('dialog').classList.toggle('dialog-preview',wide);$('dialogTitle').textContent=title;$('dialogBody').innerHTML=html;$('dialog').showModal()}
function closeModal(){if($('dialog').open)$('dialog').close()}
function pick(accept,fn){const inp=$('fileInput');inp.value='';inp.accept=accept;inp.onchange=async()=>{if(inp.files[0])try{await fn(inp.files[0])}catch(e){problem(e)}};inp.click()}
function problem(e){console.error(e);modal('操作未完成','<p class="notice">'+esc(e.message||String(e))+'</p>')}
async function safe(fn){try{await fn()}catch(e){problem(e)}}
async function clipboard(t){try{await navigator.clipboard.writeText(t);return true}catch{const a=document.createElement('textarea');a.value=t;($('dialog').open?$('dialogBody'):document.body).append(a);a.select();const ok=document.execCommand('copy');a.remove();return ok}}
function resizeImage(el){const w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight;if(!(w&&h))throw Error('无法读取画面尺寸');const c=document.createElement('canvas'),k=Math.min(1,1440/Math.max(w,h));c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const ctx=c.getContext('2d');ctx.fillStyle='#161719';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(el,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.9)}
async function imageFile(file){if(file.size>32*1024*1024)throw Error('参考图最大支持 32 MB。');const u=URL.createObjectURL(file);try{const img=new Image();img.src=u;await img.decode();return resizeImage(img)}finally{URL.revokeObjectURL(u)}}
async function videoInfo(file){
 if(file.size>128*1024*1024)throw Error('单个镜头视频最大支持 128 MB。');
 const v=document.createElement('video'),url=URL.createObjectURL(file);v.preload='auto';v.muted=true;v.playsInline=true;
 function wait(event,start){return new Promise((resolve,reject)=>{let timer;const done=(e)=>{clearTimeout(timer);v.removeEventListener(event,good);v.removeEventListener('error',bad);e?reject(Error(e)):resolve()};const good=()=>done(),bad=()=>done('浏览器无法解码该视频，请转为 MP4（H.264）或 WebM。');v.addEventListener(event,good);v.addEventListener('error',bad);timer=setTimeout(bad,18000);try{start()}catch{bad()}})}
 try{await wait('loadeddata',()=>{v.src=url});const seconds=v.duration;if(!Number.isFinite(seconds)||seconds<=0)throw Error('该文件缺少可读取的时长，请使用带时长信息的 MP4 或 WebM。');
 const first=resizeImage(v);await wait('seeked',()=>{v.currentTime=seconds});const last=resizeImage(v);
 return {id:uid(),seconds,first,last,blob:file.type?file:new Blob([file],{type:'video/mp4'}),name:file.name||'muse-video.mp4'}}
 finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}
}
async function installVideo(s,file,sig){toast('正在读取视频首尾帧…');const m=await videoInfo(file);if(!project.shots.includes(s))throw Error('目标镜头已移除，请重新选择。');m.sig=sig||s.ticket?.sig||signature(s);s.media=m;s.ticket=null;changed();render();toast('已导入视频，下一镜可继承它的尾帧')}

