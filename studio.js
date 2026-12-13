'use strict';
let view={scale:1,x:0,y:0,hand:false},drag=null,dragClip='',spaceHeld=false;
const field=(label,body)=>'<label class="ins-field" style="display:block"><span class="field-label">'+label+'</span>'+body+'</label>';
const options=(values,v)=>values.map(x=>'<option'+(v===x?' selected':'')+'>'+esc(x)+'</option>').join('');
function setView(){const w=$('world');w.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')';$('zoomValue').textContent=Math.round(view.scale*100)+'%';$('viewport').classList.toggle('hand',view.hand||spaceHeld);$('hand').classList.toggle('selected',view.hand);$('pointer').classList.toggle('selected',!view.hand)}
function fit(){
 const v=$('viewport'),xs=project.shots.map(s=>s.x),ys=project.shots.map(s=>s.y),minX=Math.min(...xs),minY=Math.min(...ys),w=Math.max(...xs)-minX+252,h=Math.max(...ys)-minY+231;
 const head=v.clientHeight<390?82:108,foot=60,room=Math.max(100,v.clientHeight-head-foot),margin=v.clientWidth<520?15:25;
 const allScale=Math.min(1.23,(v.clientWidth-margin*2)/w,room/h),k=Math.max(.38,allScale);view.scale=k;view.x=allScale<.38?margin-minX*k:(v.clientWidth-w*k)/2-minX*k;view.y=head+(room-h*k)/2-minY*k;setView();
}
function zoom(factor,cx,cy){const v=$('viewport');cx??=v.clientWidth/2;cy??=v.clientHeight/2;const k=Math.max(.28,Math.min(2.3,view.scale*factor));view.x=cx-(cx-view.x)*k/view.scale;view.y=cy-(cy-view.y)*k/view.scale;view.scale=k;setView()}
function edges(){
 let html='';
 project.shots.slice(1).forEach((s,i)=>{if(s.mode!=='inherit')return;const p=project.shots[i],x1=p.x+252,y1=p.y+107,x2=s.x,y2=s.y+107,bend=Math.max(25,Math.abs(x2-x1)*.5),real=!!p.media,col=real?'#a6c6aa':s.id===selected?'#d09673':'#8b7766';
 html+='<path d="M '+x1+' '+y1+' C '+(x1+bend)+' '+y1+','+(x2-bend)+' '+y2+','+x2+' '+y2+'" fill="none" stroke="'+col+'" stroke-width="1.8" '+(real?'':'stroke-dasharray="5 4"')+'/>';
 });$('links').innerHTML=html;
}
function renderNodes(){
 $('nodes').innerHTML=project.shots.map((s,i)=>'<article class="node'+(s.id===selected?' selected':'')+'" tabindex="0" role="button" aria-label="镜头 '+(i+1)+' '+esc(s.title)+'" data-id="'+s.id+'" style="left:'+s.x+'px;top:'+s.y+'px">'+
 '<div class="node-top">'+icon('film')+'SHOT '+pad(i+1)+'<span class="status '+(s.media?'ready':'')+'"><b></b>'+status(s)+'</span></div><div class="node-visual">'+imageTag(thumb(s),s.title)+'<span class="lens">'+lenses[shotsizes.indexOf(s.size)]+'</span></div><div class="node-bottom"><strong>'+esc(s.title)+'</strong><div class="node-meta"><span>'+s.size+'</span>·<span>'+s.motion+'</span><span class="node-duration">'+icon('clock')+round(duration(s)).toFixed(1)+'s</span></div></div>'+(i?'<b class="port in"></b>':'')+(i<project.shots.length-1?'<b class="port out"></b>':'')+'</article>').join('');edges();setView()
}
function renderTimeline(){
 const sum=total();$('timelineTrack').style.minWidth=Math.max(project.shots.length*91,0)+'px';
 const ruler=Array.from({length:5},(_,i)=>'<span class="'+(i===4?'last':'')+'" style="left:'+i*25+'%">'+fmt(sum*i/4)+'</span>').join('');
 $('timelineTrack').innerHTML='<div class="ruler">'+ruler+'</div>'+project.shots.map((s,i)=>'<button class="clip'+(s.id===selected?' selected':'')+'" draggable="true" data-id="'+s.id+'" style="flex:'+duration(s)+' 1 0" title="镜头 '+(i+1)+' · '+esc(s.title)+'">'+(thumb(s)?imageTag(thumb(s),s.title):'<span class="clip-blank">'+icon('image')+'</span>')+'<span class="clip-text"><small>SHOT '+pad(i+1)+' · '+round(duration(s))+'s</small><strong>'+esc(s.title)+'</strong></span></button>').join('');
 $('sequenceCount').textContent=pad(project.shots.length);$('videoCount').textContent='已导入视频 '+project.shots.filter(s=>s.media).length+' / '+project.shots.length;
}
function renderHeader(){$('boardTitle').textContent=project.title;$('crumbTitle').textContent=project.title;$('shotCount').textContent=project.shots.length+' 个镜头';$('lengthLabel').textContent='总时长 '+round(total())+'s'}
function renderInspector(){
 const s=current(),p=prev(s),r=ref(s),st=status(s);
 $('inspectorBody').innerHTML='<div class="shot-kicker">SHOT / '+pad(idx(s)+1)+'<button id="shotMore" class="iconbtn" title="更多镜头操作">'+icon('more')+'</button></div><input id="sTitle" class="input title-input" maxlength="60" aria-label="镜头名称" value="'+esc(s.title)+'">'+
 '<div class="fields">'+field('景别','<select id="sSize">'+options(shotsizes,s.size)+'</select>')+field('目标时长（秒）','<input id="sSeconds" class="input" type="number" min="1" max="120" step="0.5" value="'+s.seconds+'">')+'</div>'+
 '<div class="section"><h3>'+icon('chain')+'首帧衔接<button id="compare" class="sub-action">对照画面 ↗</button></h3><div class="ref-summary">'+(r.img?imageTag(r.img,r.label):'<span class="mini-thumb empty-img">'+icon('image')+'</span>')+'<span class="ref-body"><b>'+esc(r.from?'镜头 '+pad(idx(r.from)+1)+' · '+r.from.title:r.label)+'</b><small>'+esc(r.from?r.label:s.start?'已指定首帧':'本镜参考来源')+'</small></span>'+icon(r.real?'check':'chain')+'</div><div class="ref-options">'+(p?'<button id="inherit" class="chip '+(s.mode==='inherit'?'on':'')+'">'+icon('chain').replace('class="ico"','class="ico" style="width:12px;height:12px"')+' 继承上镜</button>':'')+'<button id="ownFrame" class="chip '+(s.mode==='own'?'on':'')+'">自定义首帧</button></div></div>'+
 '<div class="section"><h3>'+icon('edit')+'镜头描述</h3><textarea id="sAction" class="prompt-field" maxlength="4000" aria-label="镜头描述" placeholder="描述这一镜的主体、动作与构图">'+esc(s.action)+'</textarea>'+
 field('运镜','<select id="sMotion">'+options(motions,s.motion)+'</select>')+field('结束动作','<textarea id="sEnd" rows="2" maxlength="1500" placeholder="下一镜需要接住的动作">'+esc(s.end)+'</textarea>')+'</div>'+
 '<div class="section"><h3>'+icon('frame')+'目标尾帧</h3>'+(s.target?'<div class="ref-summary">'+imageTag(s.target)+'<span class="ref-body"><b>指定结束构图</b></span></div>':'')+'<div class="action-row"><button id="targetPick" class="chip">'+(s.target?'更换':'添加')+'尾帧参考</button>'+(s.target?'<button id="clearTarget" class="chip">移除</button>':'')+'</div></div>'+
 (s.media||s.ticket?'<div class="section"><h3>'+icon('film')+'生成记录</h3><p class="note '+(st==='需复核'||st==='设定已改'?'warn':'')+'">'+esc(st)+(s.media?' · 成片 '+round(s.media.seconds)+' 秒':' · 等待视频文件')+'</p>'+(st==='需复核'||st==='设定已改'?'<p class="note">镜头指令或参考来源已改变，请与当前画面对照。</p>':'')+'</div>':'');
 const bind=(id,key,ev='input')=>{$(id).addEventListener(ev,e=>{s[key]=e.target.value;changed();refreshDiagram()})};
 $('sTitle').onchange=e=>{s.title=e.target.value.trim()||'未命名镜头';changed();render()};bind('sSize','size','change');bind('sMotion','motion','change');bind('sAction','action');bind('sEnd','end');
 $('sSeconds').onchange=e=>{s.seconds=Math.min(120,Math.max(1,Number(e.target.value)||5));e.target.value=s.seconds;changed();refreshDiagram()};
 if($('inherit'))$('inherit').onclick=()=>{s.mode='inherit';changed();render()};
 $('ownFrame').onclick=()=>pick('image/*',async f=>{s.start=await imageFile(f);s.mode='own';changed();render()});
 $('targetPick').onclick=()=>pick('image/*',async f=>{s.target=await imageFile(f);changed();render()});
 for(const [anchor,slot,label] of [['ownFrame','start','GPT 改首帧'],['targetPick','target','GPT 改尾帧']]){
  const edit=document.createElement('button');
  edit.className='chip';edit.textContent=label;
  edit.onclick=()=>openAssistant(s,slot);
  $(anchor).after(edit);
 }
 if($('clearTarget'))$('clearTarget').onclick=()=>{s.target='';changed();render()};
 const description=$('sAction').previousElementSibling;
 const assistantButton=document.createElement('button');assistantButton.className='sub-action';assistantButton.textContent='分镜助手 ↗';assistantButton.onclick=()=>openAssistant(s);description.append(assistantButton);
 if(s.imagePrompt){
  const block=document.createElement('details');block.className='assistant-saved';
  const label=document.createElement('summary');label.textContent='已采用的分镜图提示词';
  const content=document.createElement('p');content.textContent=s.imagePrompt;block.append(label,content);$('sAction').after(block);
 }
 $('compare').onclick=()=>compare(s);$('shotMore').onclick=()=>shotMenu(s)
}
function refreshDiagram(){renderHeader();renderNodes();renderTimeline()}
function render(){refreshDiagram();renderInspector()}
function select(id){if(id===selected)return;selected=id;render();$('inspectorBody').scrollTop=0}
function arrange(){project.shots.forEach((s,i)=>Object.assign(s,defaultPos(i)));changed();renderNodes();fit()}
function addShot(){if(project.shots.length>=60){toast('单个项目最多支持 60 个镜头');return}const i=idx(current())+1,s=newShot(i);project.shots.splice(i,0,s);selected=s.id;arrange();render();$('sTitle').select()}
function compare(s){
 const r=ref(s),right=s.media?.first||s.guide;
 modal('衔接画面对照','<div class="pair"><figure>'+imageTag(r.img)+'<figcaption>'+r.label+'</figcaption></figure><figure>'+imageTag(right)+'<figcaption>'+(s.media?'本镜真实首帧':'本镜分镜参考')+'</figcaption></figure></div><p class="hint">对照主体位置、运动方向与光线。'+(r.from&&!r.real?'导入上一镜视频后，左侧会显示它的真实尾帧。':'')+'</p>',true)
}
function shotMenu(s){const i=idx(s);modal('镜头 '+pad(i+1)+' · '+s.title,'<div class="menu-list"><button id="editGuide">'+icon('image')+'更换分镜参考图</button><button id="moveLeft" '+(i===0?'disabled':'')+'>'+icon('left')+'向前移动一镜</button><button id="moveRight" '+(i===project.shots.length-1?'disabled':'')+'>'+icon('right')+'向后移动一镜</button><button id="deleteShot" class="danger" '+(project.shots.length===1?'disabled':'')+'>'+icon('trash')+'删除镜头</button></div>');
 $('editGuide').onclick=()=>pick('image/*',async f=>{s.guide=await imageFile(f);closeModal();changed();render()});$('moveLeft').onclick=()=>{closeModal();move(s.id,i-1)};$('moveRight').onclick=()=>{closeModal();move(s.id,i+1)};
 $('deleteShot').onclick=()=>{modal('删除这个镜头？','<p class="hint">“'+esc(s.title)+'”和它的视频将从项目中移除。后续镜头会重新计算首帧来源。</p><div class="dialog-actions"><button class="button" id="cancelDelete">取消</button><button class="button accent" id="confirmDelete">删除镜头</button></div>');$('cancelDelete').onclick=closeModal;$('confirmDelete').onclick=()=>{project.shots.splice(i,1);selected=project.shots[Math.min(i,project.shots.length-1)].id;closeModal();arrange();render()}}
}
function move(id,i){const old=project.shots.findIndex(s=>s.id===id);if(old<0||i<0||i>=project.shots.length||old===i)return;const [s]=project.shots.splice(old,1);project.shots.splice(i,0,s);arrange();render();toast('顺序已调整，首帧来源已更新')}
function settings(){const g=project.global;modal('全局连续性设定','<p class="hint">以下设定会随每个镜头送入 Muse。</p>'+[['character','角色与服装'],['scene','场景与光线'],['axis','动作方向与轴线']].map(([k,l])=>field(l,'<textarea id="g_'+k+'" rows="2" maxlength="2000">'+esc(g[k])+'</textarea>')).join('')+'<div class="dialog-actions"><button id="saveGlobal" class="button accent">保存设定</button></div>');$('saveGlobal').onclick=()=>{Object.keys(defaults).forEach(k=>g[k]=$('g_'+k).value.trim());changed();closeModal();render();toast('全局设定已应用到所有镜头')}}
function mediaLibrary(){modal('项目素材','<div class="media-grid">'+project.shots.map((s,i)=>'<button class="media-item" data-mid="'+s.id+'">'+imageTag(thumb(s))+'<strong>'+pad(i+1)+' · '+esc(s.title)+'</strong><small>'+(s.media?'视频 · '+round(s.media.seconds)+' 秒':s.guide?'分镜参考图':'待添加参考图')+'</small></button>').join('')+'</div><div class="dialog-actions"><button id="importGuide" class="button">'+icon('image')+'更换所选镜头参考图</button></div>');$('dialogBody').querySelectorAll('[data-mid]').forEach(b=>b.onclick=()=>{select(b.dataset.mid);closeModal()});$('importGuide').onclick=()=>{const s=current();pick('image/*',async f=>{s.guide=await imageFile(f);changed();render();mediaLibrary()})}}
function rename(){modal('项目名称',field('名称','<input class="input" id="projectName" maxlength="60" value="'+esc(project.title)+'">')+'<div class="dialog-actions"><button class="button accent" id="saveName">保存</button></div>');$('saveName').onclick=()=>{project.title=$('projectName').value.trim()||'未命名项目';changed();closeModal();renderHeader()};$('projectName').select();$('projectName').onkeydown=e=>{if(e.key==='Enter')$('saveName').click()}}
function wireUI(){
 $('closeDialog').onclick=closeModal;$('dialog').addEventListener('click',e=>{if(e.target===$('dialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeModal()}});
 $('addShot').onclick=addShot;$('fit').onclick=fit;$('zoomIn').onclick=()=>zoom(1.2);$('zoomOut').onclick=()=>zoom(1/1.2);$('pointer').onclick=()=>{view.hand=false;setView()};$('hand').onclick=()=>{view.hand=true;setView()};
 $('arrange').onclick=arrange;$('railCanvas').onclick=fit;$('railSettings').onclick=settings;$('railMedia').onclick=mediaLibrary;$('rename').onclick=rename;
 $('importVideo').onclick=()=>{const s=current();pick('video/*,.mp4,.webm,.mov',f=>installVideo(s,f))};
 $('sendMuse').onclick=()=>handoff(current());$('connect').onclick=connection;$('preview').onclick=preview;$('projectMenu').onclick=projectMenu;$('help').onclick=help;
 const vp=$('viewport');
 vp.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1)return;const card=e.target.closest('.node'),pan=view.hand||spaceHeld||e.button===1||!card;const s=card?project.shots.find(s=>s.id===card.dataset.id):null;
 drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,pan,s,x:pan?view.x:s.x,y:pan?view.y:s.y,moved:false};vp.setPointerCapture(e.pointerId);if(!pan&&s)select(s.id);vp.classList.add('grabbing');e.preventDefault()});
 vp.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const d=drag,dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(!d.moved&&Math.abs(dx)+Math.abs(dy)<3)return;d.moved=true;if(d.pan){view.x=d.x+dx;view.y=d.y+dy;setView()}else{d.s.x=d.x+dx/view.scale;d.s.y=d.y+dy/view.scale;const n=$('nodes').querySelector('[data-id="'+d.s.id+'"]');n.style.left=d.s.x+'px';n.style.top=d.s.y+'px';edges()}});
 function stop(){if(drag?.moved&&!drag.pan)changed();drag=null;vp.classList.remove('grabbing')}vp.onpointerup=stop;vp.onpointercancel=stop;
 vp.addEventListener('wheel',e=>{e.preventDefault();const r=vp.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.002),e.clientX-r.left,e.clientY-r.top)},{passive:false});
 $('nodes').onkeydown=e=>{if(e.key==='Enter'){const n=e.target.closest('.node');if(n)select(n.dataset.id)}};
 $('timelineTrack').onclick=e=>{const c=e.target.closest('.clip');if(c)select(c.dataset.id)};
 $('timelineTrack').ondragstart=e=>{const c=e.target.closest('.clip');if(c){dragClip=c.dataset.id;e.dataTransfer.setData('text/plain',dragClip);e.dataTransfer.effectAllowed='move'}};
 $('timelineTrack').ondragover=e=>{if(dragClip)e.preventDefault()};$('timelineTrack').ondrop=e=>{e.preventDefault();const c=e.target.closest('.clip');if(c&&dragClip)move(dragClip,project.shots.findIndex(s=>s.id===c.dataset.id));dragClip=''};$('timelineTrack').ondragend=()=>dragClip='';
 document.addEventListener('keydown',e=>{if(e.code==='Space'&&!$('dialog').open&&!/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)){e.preventDefault();spaceHeld=true;setView()}});document.addEventListener('keyup',e=>{if(e.code==='Space'){spaceHeld=false;setView()}});window.addEventListener('blur',()=>{spaceHeld=false;setView()});new ResizeObserver(()=>fit()).observe(vp);
}
async function boot(){try{db=await openDB();project=await readProject()}catch{storageOK=false}if(!project){project=demo();changed()}selected=project.shots[Math.min(1,project.shots.length-1)].id;wireUI();wireBridge();render();fit();if(!db)markSave('请导出备份',true);else if(!revision)markSave('已保存到本机')}
boot().catch(problem);
