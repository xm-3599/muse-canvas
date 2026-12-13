'use strict';
(async()=>{
 const response=await chrome.runtime.sendMessage({cmd:'pull'});
 if(!response?.task)return;
 const task=response.task;
 async function command(cmd,extra={}){
  const result=await chrome.runtime.sendMessage({cmd,taskId:task.id,...extra});
  if(!result?.ok)throw Error(result?.error || '连接器未响应。');
 }
 const host=document.createElement('div');
 host.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;';
 document.documentElement.append(host);
 const root=host.attachShadow({mode:'closed'});
 root.innerHTML='<style>*{box-sizing:border-box}article{width:min(350px,92vw);max-height:82vh;overflow:auto;color:#f4eae2;background:#202123;border:1px solid #59514b;border-radius:12px;box-shadow:0 10px 40px #0005;padding:14px;font:13px/1.5 system-ui,sans-serif}header{display:flex;align-items:center;gap:8px}header b{color:#ffa37d;font-size:11px;letter-spacing:.08em}header button{margin-left:auto}h3{font-size:14px;margin:10px 0}.row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}button,a{cursor:pointer;border:1px solid #56514e;background:#302f2e;color:#eee1d7;border-radius:5px;padding:5px 8px;font:inherit;text-decoration:none}button:disabled{opacity:.5}.accent{border-color:#ff9067;background:#ff9067;color:#251e19}a{font:11px monospace}.sep{border-top:1px solid #494542;padding-top:7px}.status{font-size:12px;color:#ffbd99;margin:9px 0}select{max-width:100%}[hidden]{display:none!important}</style><article><header><b>MUSE CANVAS</b><span>镜头任务</span><button id="fold" title="折叠任务">−</button></header><section><h3></h3><p class="status" role="status" aria-live="polite"></p><div class="row"><button id="fill">填入草稿</button><button id="submit" class="accent">核对并提交</button><button id="copy">复制指令</button></div><div class="row" id="assets"></div><div class="sep"><div class="row"><button id="return">选择文件回传</button><button id="fromPage">从网页视频回传</button></div><div id="choices"></div></div><input type="file" accept="video/*,.mp4,.webm,.mov" hidden></section></article>';
 const find=q=>root.querySelector(q),msg=t=>find('.status').textContent=t;
 find('h3').textContent=task.title;
 find('#fold').onclick=()=>{const s=find('section');s.hidden=!s.hidden;find('#fold').textContent=s.hidden?'+':'−'};
 for(const a of task.assets){
  const link=document.createElement('a');link.href=a.src;link.download=a.name;link.textContent='↓ '+a.name;find('#assets').append(link)
 }
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function waitFor(fn,ms){
  const end=Date.now()+ms;
  do{const result=fn();if(result)return result;await delay(180)}while(Date.now()<end);
  return null
 }
 let busy=false,claimed=['attempted','confirmed'].includes(response.stage),attached=false;
 let stage=response.stage;
 function controls(){find('#fill').disabled=busy||claimed;find('#submit').disabled=busy||claimed}
 async function run(direct,auto=false){
  if(busy||claimed)return;
  busy=true;controls();
  try{
   if(stage==='new'){await command('prepare');stage='opened'}
   msg('正在查找 Muse 消息输入框…');
   const el=await waitFor(()=>{try{return MuseComposer.box()}catch{return null}},auto?12000:1200);
   if(!el)throw Error('打开 Muse 聊天并登录后，在此面板点击「填入草稿」或「核对并提交」。');
   const url=location.href;
   MuseComposer.fill(el,task.text);
   const scope=MuseComposer.scope(el);
   const allPresent=MuseComposer.checkFiles(scope,task.assets);
   if(task.assets.length && !attached){
    if(allPresent)throw Error('输入框已有同名参考图。请核对附件并手动发送，或清空附件后重试。');
    MuseComposer.attach(scope,task.assets);attached=true;
   }
   if(!direct){
    await command('report',{state:'draft'});
    msg(task.assets.length?'指令已写入草稿。请核对附件预览，或点击「核对并提交」。':'完整指令已写入草稿，可在 Muse 中核对。');return
   }
   msg('正在核对完整指令、附件名称和发送按钮…');
   function ready(){
    if(location.href!==url || !el.isConnected || MuseComposer.box()!==el ||
        MuseComposer.value(el)!==MuseComposer.normalize(task.text))throw Error('会话或草稿已变化，请在 Muse 中手动核对。');
    const current=MuseComposer.scope(el);
    if(!MuseComposer.checkFiles(current,task.assets))return null;
    return MuseComposer.sendButton(current)
   }
   const button=await waitFor(ready,10000);
   if(!button)throw Error('网页未显示全部附件文件名或可用的发送按钮。请核对附件预览并在 Muse 中手动发送。');
   const before=MuseComposer.postedCount(task.text);
   await command('claim');
   claimed=true;
   if(ready()!==button)throw Error('发送前网页发生变化，已停止。请先查看 Muse 草稿。');
   button.click();
   msg('已点击一次发送，正在检查 Muse 会话回执…');
   const acknowledged=await waitFor(()=>MuseComposer.postedCount(task.text)>before &&
     (!el.isConnected || !MuseComposer.value(el)),12000);
   if(!acknowledged){msg('已点击一次发送，聊天记录尚未核实。请先检查会话再决定是否手动发送。');return}
   await command('confirm');msg('已在 Muse 聊天记录中核实本镜指令。生成结束后可选择视频回传。')
  }catch(e){
   msg(e.message);if(!claimed)await command('report',{state:'attention'}).catch(()=>{})
  }finally{busy=false;controls()}
 }
 find('#fill').onclick=()=>run(false);
 find('#submit').onclick=()=>run(true);
 find('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(task.text);msg('已复制完整指令。')}catch{msg('请在画布复制指令。')}};
 controls();
 if(stage==='new')run(response.mode==='direct',true);
 else if(claimed)msg(stage==='confirmed'?'此任务已在聊天记录中核实发送。':'此任务已有发送尝试，请先检查聊天记录。');
 else msg('镜头任务已打开，可填入草稿或核对并提交。');
 async function send(data){const r=await chrome.runtime.sendMessage({cmd:'video',taskId:task.id,data});if(!r?.ok)throw Error(r?.error||'画布未响应。')}
 async function returnVideo(file){
  if(file.size>128*1024*1024||!file.size)throw Error('请选择 128 MB 以内的视频。');
  const mime=file.type?.split(';')[0]||(/\.webm$/i.test(file.name)?'video/webm':'video/mp4');
  const btn=find('#return'),page=find('#fromPage');btn.disabled=true;page.disabled=true;
  try{await send({op:'begin',size:file.size,mime,name:file.name||'muse-clip.mp4'});
   const sz=384*1024;for(let start=0,i=0;start<file.size;start+=sz,i++){
    const arr=new Uint8Array(await file.slice(start,start+sz).arrayBuffer());let bin='';for(let j=0;j<arr.length;j+=8192)bin+=String.fromCharCode(...arr.subarray(j,j+8192));await send({op:'chunk',index:i,base64:btoa(bin)});msg('正在回传 '+Math.round(Math.min(start+sz,file.size)/file.size*100)+'%')
   }
   msg('正在画布中提取首尾帧…');await send({op:'end'});msg('已回传至原镜头。可回到画布继续下一镜。');find('#choices').replaceChildren()
  }catch(e){await send({op:'cancel'}).catch(()=>{});btn.disabled=false;page.disabled=false;throw e}
 }
 find('#return').onclick=()=>find('input').click();
 find('input').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(f)try{await returnVideo(f)}catch(err){msg(err.message)}};
 find('#fromPage').onclick=()=>{
  const clips=[...document.querySelectorAll('video')].filter(v=>v.currentSrc&&Number.isFinite(v.duration)&&v.duration>0);
  const box=find('#choices');box.replaceChildren();if(!clips.length){msg('当前页面没有可回传的视频，请下载生成结果后选择文件。');return}
  const select=document.createElement('select');clips.forEach((v,i)=>{const opt=document.createElement('option');opt.value=i;opt.textContent='视频 '+(i+1)+' · '+Math.round(v.duration*10)/10+' 秒 · '+v.videoWidth+'×'+v.videoHeight;select.append(opt)});
  const btn=document.createElement('button');btn.textContent='确认回传';box.append(select,btn);msg('请选择 Muse 生成的目标视频。');
  btn.onclick=async()=>{btn.disabled=true;try{const u=new URL(clips[Number(select.value)].currentSrc,location.href);if(!['https:','blob:'].includes(u.protocol))throw Error('此视频需要先下载。');
   const res=await fetch(u.href,{credentials:'same-origin'});if(!res.ok||Number(res.headers.get('Content-Length'))>128*1024*1024)throw Error('此视频无法直接读取。');await returnVideo(await res.blob())}
   catch(e){msg(e.message+' 可下载视频后选择文件回传。');btn.disabled=false}}
 };
})().catch(()=>{});

