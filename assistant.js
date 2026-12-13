'use strict';
const assistantLocal = location.origin === 'http://127.0.0.1:8765';
const assistantLabels = {text:'提示词', image:'分镜图', both:'提示词和分镜图'};
const assistantNames = {'start.jpg':'首帧参考', 'composition.jpg':'本镜构图', 'end.jpg':'目标尾帧'};
const assistantResults = new Map();
const assistantJobs = new Map();
const editTargets = {start:'首帧', guide:'构图参考', target:'目标尾帧'};
const editFiles = {start:'start.jpg', guide:'composition.jpg', target:'end.jpg'};

function assistantFrame(s, target) {
 return target === 'start' ? ref(s).img : s[target];
}
function editAssets(s, target) {
 const slots = [target, ...Object.keys(editTargets).filter(key => key !== target)];
 const seen = new Set(), assets = [];
 for (const key of slots) {
  const src = assistantFrame(s, key);
  if (src && !seen.has(src)) {
   seen.add(src);
   assets.push({name:editFiles[key], src});
  }
 }
 return assets;
}

async function draftFrame(src) {
 const image = new Image();
 image.src = src;
 await image.decode();
 const canvas = document.createElement('canvas');
 // The Images API returns a landscape frame; preview and apply the same center crop.
 const width = Math.min(image.naturalWidth, image.naturalHeight * 16 / 9);
 const height = width * 9 / 16;
 canvas.width = Math.max(16, Math.floor(Math.min(1440, width) / 16) * 16);
 canvas.height = canvas.width * 9 / 16;
 const ctx = canvas.getContext('2d');
 ctx.fillStyle = '#17181b'; ctx.fillRect(0, 0, canvas.width, canvas.height);
 ctx.drawImage(image, (image.naturalWidth-width)/2, (image.naturalHeight-height)/2,
               width, height, 0, 0, canvas.width, canvas.height);
 return canvas.toDataURL('image/jpeg', .92);
}

function applyFrameDraft(s, target, image, text) {
 const values = {};
 if (text) {
  const prompt = text.imagePrompt.trim();
  values.action = text.action.trim();
  values.end = text.end.trim();
  if (!values.action || !values.end || !prompt) throw Error('请填写完整的三项文字草稿。');
  values.framePrompts = {...s.framePrompts, [target]:prompt};
  if (target === 'guide') values.imagePrompt = prompt;
 }
 if (image) {
  values[target] = image;
  if (target === 'start') values.mode = 'own';
 }
 Object.assign(s, values);
}

function shotContext(s) {
 const i=idx(s), before=prev(s), after=project.shots[i+1];
 const lines=['项目的镜头计划（供助手参考）',taskText(s)];
 if(before)lines.push('前一镜「'+before.title+'」：'+before.action+'；结束时：'+before.end);
 if(after)lines.push('后一镜「'+after.title+'」：'+after.action+'；结束时：'+after.end);
 if(s.imagePrompt)lines.push('已采用的分镜图提示词：'+s.imagePrompt);
 return lines.join('\n');
}
function assistantSignature(s) {
 let hash=2166136261;
 for(const c of signature(s)+shotContext(s))hash=Math.imul(hash^c.charCodeAt(0),16777619);
 return (hash>>>0).toString(36);
}
function assistantKey(s,projectId=project.id){return 'muse-assistant-v1/'+projectId+'/'+s.id}
function rememberJob(s,job) {
 const key=assistantKey(s,job?.projectId||project.id);
 if(job)assistantJobs.set(key,job);else assistantJobs.delete(key);
 try{if(job)localStorage.setItem(key,JSON.stringify(job));else localStorage.removeItem(key)}catch{/* Current tab still owns the job. */}
}
function rememberedJob(s) {
 const key=assistantKey(s);
 if(assistantJobs.has(key))return assistantJobs.get(key);
 try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
async function assistantHttp(path,body) {
 const params={headers:{'X-Muse-Assistant':'1'},cache:'no-store'};
 if(body){params.method='POST';params.headers['Content-Type']='application/json';params.body=JSON.stringify(body)}
 const res=await fetch('/assistant/'+path,params);
 if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error('当前运行的是旧版服务，请重启工作台启动器。');
 const value=await res.json();if(!res.ok){const e=Error(value.error||'助手请求未完成。');e.status=res.status;throw e}return value;
}
function requestPacket(s,kind,mode,instruction,target='guide') {
 return {id:uid(),projectId:project.id,shotId:s.id,signature:assistantSignature(s),kind,mode,target,
         instruction,context:shotContext(s),assets:editAssets(s,target)};
}
async function downloadChatJob(job,packet) {
 const encoder=new TextEncoder(),{assets,...meta}=packet;
 const example={id:job.id};
 if(job.kind!=='image')Object.assign(example,{action:'视频动作提示词',end:'结束动作',imagePrompt:'单帧图片提示词'});
 if(job.kind!=='text')example.image='frame.png';
 const brief=[packet.context,'编辑目标：'+editTargets[packet.target]+'。'+(assets.some(a=>a.name===editFiles[packet.target])?'以 '+editFiles[packet.target]+' 为编辑底图。':'请新建该帧。'),'创作要求：'+packet.instruction,'交付类型：'+assistantLabels[job.kind],
  '请结合随附参考图返回可导入画布的 result.json，结构如下。图片任务请实际生成横向 16:9 分镜图，并一起交付同名图片文件。',JSON.stringify(example,null,2)].join('\n\n');
 const entries=[['brief.md',encoder.encode(brief)],['request.json',encoder.encode(JSON.stringify({...meta,references:assets.map(a=>a.name)},null,2))]];
 for(const a of assets)entries.push([a.name,new Uint8Array(await decodeData(a.src).arrayBuffer())]);
 download(zipFiles(entries),'Muse-Codex-'+job.id.slice(0,8)+'.zip');
}
async function importAssistantFiles(files,job) {
 const json=files.find(f=>f.name.toLowerCase().endsWith('.json'));
 if(!json||json.size>65536)throw Error('请选择任务对应的 result.json，图片任务需同时选中图文件。');
 const v=JSON.parse((await json.text()).replace(/^\uFEFF/,''));
 if(v.id!==job.id)throw Error('任务编号不匹配，请使用当前镜头任务的草稿。');
 const result={};
 if(job.kind!=='image')for(const [k,max] of [['action',4000],['end',1500],['imagePrompt',4000]]) {
  if(typeof v[k]!=='string'||!v[k].trim()||v[k].length>max)throw Error('文字草稿缺少有效的 '+k+'。');
  result[k]=v[k];
 }
 if(job.kind!=='text'){
  const img=files.find(f=>f.name===v.image&&/\.(jpe?g|png|webp)$/i.test(f.name));
  if(!img)throw Error('请同时选择 JSON 中指定的图片文件。');
  result.image=await imageFile(img);
 }
 return result;
}

function openAssistant(s=current(), initialTarget='guide') {
 const job=rememberedJob(s);
 const target=job?.target||initialTarget;
 const assets=editAssets(s,target);
 modal('GPT 关键帧编辑','<div id="assistantPanel" class="assistant-panel">'+
 '<div class="assistant-shot"><div class="assistant-thumb">'+imageTag(thumb(s),s.title)+'</div><div><div class="shot-kicker">SHOT / '+pad(idx(s)+1)+'</div><h3>'+esc(s.title)+'</h3><small>'+esc(s.size)+' · '+esc(s.motion)+' · '+s.seconds+' 秒</small></div></div>'+
 '<details class="assistant-context"><summary>随任务带入的镜头资料 · '+assets.length+' 张参考图</summary><p class="hint">全局角色、光线与轴线，本镜描述及相邻镜头动作。</p><div class="assistant-refs">'+assets.map(a=>'<figure>'+imageTag(a.src)+'<figcaption>'+esc(a.name==='start.jpg'?ref(s).label:assistantNames[a.name])+'</figcaption></figure>').join('')+'</div></details>'+
 '<div id="asSetup"><div class="fields">'+field('修改目标','<select id="asTarget">'+Object.entries(editTargets).map(([key,name])=>'<option value="'+key+'"'+(key===target?' selected':'')+'>'+name+'</option>').join('')+'</select>')+
 field('修改内容','<select id="asKind"><option value="both">图片与提示词</option><option value="text">仅提示词</option><option value="image">仅图片</option></select>')+'</div>'+
 '<div id="asOriginal"></div>'+field('协作方式','<select id="asMode">'+(assistantLocal?'<option value="api">OpenAI API 直连</option>':'')+'<option value="chat">当前 Codex 聊天</option></select>')+
 field('修改要求','<textarea id="asAsk" rows="3" maxlength="4000" placeholder="例如：把远处沙丘换成绿洲，保留旅人轮廓和左侧逆光。"></textarea>')+
 '<div id="asModeHint" class="note"></div><label id="asCredentials" hidden><span class="field-label">OpenAI API 密钥</span><input id="asKey" class="input" type="password" autocomplete="off" spellcheck="false" placeholder="仅用于本次请求"></label>'+
 '<div class="dialog-actions"><button id="asGo" class="button accent">'+icon('spark')+'准备协作任务</button></div></div>'+
 '<div id="asRun" hidden></div><div id="asResult" hidden></div><p id="asMessage" role="status" aria-live="polite" class="note"></p></div>',true);
 const panel=$('assistantPanel'),live=()=>$('dialog').open&&$('assistantPanel')===panel;
 let hasKey=false, online=assistantLocal, active=job, timer, checking=false, displayed=false;
 const message=t=>{if(live())$('asMessage').textContent=t};
 const clean=()=>{clearTimeout(timer);$('dialog').removeEventListener('close',closed)};
 const closed=()=>{if(!live())clean()};$('dialog').addEventListener('close',closed);
 function showTarget(){
  const key=$('asTarget').value, image=assistantFrame(s,key);
  const prompt=framePrompt(s,key);
  $('asOriginal').innerHTML=(image?'<div class="ref-summary">'+imageTag(image,editTargets[key])+'<span class="ref-body"><b>'+esc(editTargets[key])+'原图</b><small>'+esc(key==='start'&&ref(s).from?'采用后保存为本镜自定义首帧':'作为本次编辑底图')+'</small></span></div>':'<p class="note">当前'+editTargets[key]+'为空，生成后可在草稿中预览。</p>')+
   (prompt?'<details class="assistant-context"><summary>当前'+editTargets[key]+'提示词</summary><p>'+esc(prompt)+'</p></details>':'');
  const refs=editAssets(s,key);
  const context=panel.querySelector('.assistant-context');
  context.querySelector('summary').textContent='随任务带入的镜头资料 · '+refs.length+' 张参考图';
  context.querySelector('.assistant-refs').innerHTML=refs.map(a=>'<figure>'+imageTag(a.src)+'<figcaption>'+esc(assistantNames[a.name])+'</figcaption></figure>').join('');
 }
 $('asTarget').onchange=showTarget;showTarget();
 function modeHint(){
  if(!live()||active)return;
  const api=$('asMode').value==='api';
  $('asCredentials').hidden=!api||hasKey;
  $('asGo').innerHTML=icon('spark')+(api?'生成修改草稿':online?'准备聊天任务':'下载协作包');
  $('asModeHint').textContent=api?'本次请求会将镜头资料和参考图发送至 OpenAI，按你的 API 项目计费。':
    online?'任务会保存在本机。把任务消息发到当前 Codex 聊天后，结果可在这里预览。':'把协作包交给当前 Codex 聊天，收到结果后导入这里预览。';
 }
 $('asMode').onchange=modeHint;modeHint();
 if(assistantLocal)assistantHttp('status').then(v=>{
  if(v.version<2)throw Error('请关闭旧版 Muse Canvas 服务并启动本版本，再使用 GPT 关键帧编辑。');
  hasKey=v.hasKey;modeHint()
 }).catch(e=>{
  if(!live()||active)return;online=false;$('asMode').value='chat';$('asMode').querySelector('[value="api"]').disabled=true;modeHint();message(e.message);
 });
 function clearJob(){
  clearTimeout(timer);if(active)assistantResults.delete(active.id);rememberJob(s,null);openAssistant(s,active?.target||initialTarget);
 }
 function restart(){
  if(!displayed&&active?.mode==='api'&&!$('asRun')?.dataset.finished){
   message('当前任务仍可能在运行。关闭窗口后可重新打开查看。');return
  }
  clearJob();
 }
 async function resultView(draft,warning=''){
  if(!live())return;displayed=true;clearTimeout(timer);
  const target=active.target||'guide';
  if(draft.image&&!draft.cropped){
   try{draft={...draft,image:await draftFrame(draft.image),cropped:true}}
   catch{displayed=false;$('asRun').dataset.finished='true';$('asNew').hidden=false;message('草稿图片无法解码，请重新生成或导入图片。');return}
   if(!live())return;
  }
  assistantResults.set(active.id,{draft,warning});$('asRun').hidden=true;$('asResult').hidden=false;
  const withText=typeof draft.action==='string',stale=assistantSignature(s)!==active.signature;
  $('asResult').innerHTML='<div class="assistant-draft-head"><h3>'+editTargets[target]+'修改草稿</h3><span class="chip">待采用</span></div>'+
   (warning?'<p class="notice">'+esc(warning)+'</p>':'')+
   (draft.image?'<div class="pair"><figure>'+imageTag(assistantFrame(s,target),'当前'+editTargets[target])+'<figcaption>当前'+editTargets[target]+'</figcaption></figure><figure>'+imageTag(draft.image,'修改后的'+editTargets[target])+'<figcaption>修改草稿</figcaption></figure></div>':'')+
   (withText?field('视频提示词','<textarea id="asAction" rows="3" maxlength="4000">'+esc(draft.action)+'</textarea>')+
     field('结束动作','<textarea id="asEnd" rows="2" maxlength="1500">'+esc(draft.end)+'</textarea>')+
     field(editTargets[target]+'提示词','<textarea id="asImagePrompt" rows="3" maxlength="4000">'+esc(draft.imagePrompt)+'</textarea>'):'')+
   (stale?'<label class="assistant-check"><input type="checkbox" id="asReview">镜头资料已改变，我已核对这份草稿</label>':'')+
   '<div class="dialog-actions"><button id="asAnother" class="button">重新创作</button><button id="asApply" class="button accent">'+icon('check')+'采用到此镜</button></div>';
  $('asAnother').onclick=clearJob;$('asApply').onclick=async()=>{
   if(!project.shots.includes(s)||project.id!==active.projectId){message('原镜头已被替换，请重新打开助手。');return}
   if(assistantSignature(s)!==active.signature&&!$('asReview')?.checked){
    if(!$('asReview'))resultView(draft,warning);message('请先核对变更后的镜头资料。');return
   }
   const btn=$('asApply');btn.disabled=true;
   try{
    const text=withText?{action:$('asAction').value,end:$('asEnd').value,imagePrompt:$('asImagePrompt').value}:null;
    applyFrameDraft(s,target,draft.image,text);
    rememberJob(s,null);assistantResults.delete(active.id);changed();closeModal();render();toast('已采用到「'+s.title+'」');
   }catch(e){message(e.message);btn.disabled=false}
  };message('');
 }
 async function check(){
  if(!active||!live()||checking||displayed)return;
  const id=active.id;checking=true;clearTimeout(timer);
  try{
   const res=await assistantHttp('jobs/'+id);
   if(!live()||active?.id!==id||displayed)return;
   if(res.state==='ready'){resultView(res.draft,res.warning);return}
   if(res.state==='error'){$('asRun').dataset.finished='true';$('asNew').hidden=false;message(res.error);return}
   message(active.mode==='api'?'正在生成，完成后将在这里显示草稿。':'等待 Codex 写回草稿…');
   timer=setTimeout(check,3500);
  }catch(e){if(live()){message(e.message);$('asRun').dataset.finished='true';$('asNew').hidden=false}}
  finally{checking=false}
 }
 function waiting(){
  if(!live())return;$('asSetup').hidden=true;$('asRun').hidden=false;
  const cached=assistantResults.get(active.id);if(cached){resultView(cached.draft,cached.warning);return}
  const chat=active.mode==='chat',file=active.offline;
  const handoff=!file?'请处理 Muse 画布任务。读取 '+(active.path||('本机助手任务目录中 '+active.id+'/brief.md'))+'，按其中的镜头要求生成'+assistantLabels[active.kind]+'，并将结果写回同一目录。':'请读取附件中的 brief.md 和参考图，生成'+assistantLabels[active.kind]+'，返回该任务的 result.json'+(active.kind==='text'?'':' 和对应分镜图文件')+'。';
  $('asRun').innerHTML='<div class="assistant-draft-head"><h3>'+esc(chat?'交给当前 Codex 聊天':'OpenAI 正在处理')+'</h3><span class="chip">'+assistantLabels[active.kind]+'</span></div>'+
   (chat?'<p class="hint">'+(file?'将刚下载的 ZIP 和下面的任务消息发到本聊天。':'复制下面的任务消息发到本聊天。画布打开时会自动读取结果。')+'</p><textarea id="asHandoff" class="input" rows="3" readonly></textarea>':'<p class="hint">可以继续编辑其他镜头，重新打开本镜助手即可查看结果。</p>')+
   '<div class="dialog-actions">'+(chat?'<button id="asCopy" class="button accent">'+icon('copy')+'复制任务消息</button>':'')+
   (file?'':'<button id="asRefresh" class="button">读取结果</button>')+
   (chat?'<button id="asFiles" class="button">导入结果文件</button><input id="asInput" type="file" accept=".json,.jpg,.jpeg,.png,.webp" multiple hidden>':'')+
   '<button id="asNew" class="button" '+(chat?'':'hidden')+'>新建任务</button></div>';
  if(chat){
   $('asHandoff').value=handoff;
   $('asCopy').onclick=async()=>{if(await clipboard(handoff))toast('已复制，粘贴到当前 Codex 聊天即可');else $('asHandoff').select()};
   $('asFiles').onclick=()=>$('asInput').click();
   $('asInput').onchange=async e=>{try{const draft=await importAssistantFiles(Array.from(e.target.files),active);resultView(draft)}catch(err){message(err.message)}e.target.value=''};
  }
  $('asNew').onclick=restart;if(!file){$('asRefresh').onclick=check;check()}
 }
 $('asGo').onclick=async()=>{
  if(active)return;
  const btn=$('asGo'),kind=$('asKind').value,mode=$('asMode').value,target=$('asTarget').value;
  const instruction=$('asAsk').value.trim()||'按本镜动作、全局设定和前后镜头制作可衔接的'+assistantLabels[kind]+'。';
  if(mode==='api'&&!hasKey&&!$('asKey').value.trim()){message('请填写 API 密钥，或切换到当前 Codex 聊天。');$('asKey').focus();return}
  btn.disabled=true;message('正在准备镜头资料…');
  const packet=requestPacket(s,kind,mode,instruction,target);
  const created={id:packet.id,projectId:packet.projectId,signature:packet.signature,kind,mode,target,offline:!online,path:''};
  try{
   if(online){rememberJob(s,created);if(mode==='api')packet.apiKey=$('asKey').value.trim();const task=await assistantHttp('jobs',packet);created.path=task.path}
   else await downloadChatJob(created,packet);
   active=created;rememberJob(s,created);if(live()){$('asKey').value='';message('');waiting()}
  }catch(e){
   if(online&&!e.status){active=created;if(live()){waiting();message('暂时无法确认是否已提交。请先读取任务状态，再决定是否新建。')}}
   else{rememberJob(s,null);message(e.message);btn.disabled=false}
  }
 };
 if(job)waiting();
}
document.getElementById('railAssistant').addEventListener('click',()=>openAssistant());
