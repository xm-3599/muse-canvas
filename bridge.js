'use strict';
const bridgePending=new Map(),incoming=new Map();
let connectorVersion=0;
const deliveryLabels={draft:'指令已填入 Muse 草稿',attention:'请查看 Muse 面板的核对提示',attempted:'正在核实 Muse 发送结果，请查看会话',confirmed:'已在 Muse 对话中核实发送的指令'};
function bridgePost(payload){window.postMessage({channel:'muse-workbench',...payload},location.origin)}
function bridgeRequest(action,data){return new Promise((resolve,reject)=>{const id=uid(),timeout=setTimeout(()=>{bridgePending.delete(id);reject(Error('连接器响应超时，请刷新本机画布或下载任务包。'))},12000);bridgePending.set(id,m=>{clearTimeout(timeout);resolve(m)});bridgePost({type:'request',id,action,data})})}
function findDestination(m){if(project.id!==m.projectId)throw Error('当前项目与回传任务不一致。');const s=project.shots.find(x=>x.id===m.shotId);if(!s||s.ticket?.id!==m.taskId)throw Error('该任务已被替换或已完成，请手动导入到目标镜头。');if(s.ticket.sig!==signature(s)||(m.sig&&m.sig!==s.ticket.sig))throw Error('镜头指令或参考图已经修改，请从画布重新发送。');return s}
async function receiveVideo(m){
 const s=findDestination(m);const key=m.taskId;
 if(m.op==='begin'){if(!Number.isInteger(m.size)||m.size<=0||m.size>128*1024*1024||!/^video\/[a-z0-9.+-]+$/i.test(m.mime))throw Error('视频大小或格式不受支持。');
 incoming.set(key,{size:m.size,mime:m.mime,name:String(m.name||'Muse.mp4').slice(0,180),chunks:[],received:0,at:Date.now()});return}
 const a=incoming.get(key);if(!a)throw Error('传输已失效，请重新回传。');
 if(m.op==='cancel'){incoming.delete(key);return}
 if(m.op==='chunk'){if(m.index!==a.chunks.length||typeof m.base64!=='string'||m.base64.length>800000)throw Error('视频分块顺序无效。');const b=Uint8Array.from(atob(m.base64),c=>c.charCodeAt(0));if(a.received+b.length>a.size)throw Error('视频大小不匹配。');a.chunks.push(b);a.received+=b.length;a.at=Date.now();return}
 if(m.op!=='end'||a.received!==a.size)throw Error('视频传输不完整。');
 incoming.delete(key);const f=new File(a.chunks,a.name,{type:a.mime}),sig=s.ticket.sig;const media=await videoInfo(f);findDestination(m);media.sig=sig;s.media=media;s.ticket=null;selected=s.id;changed();await flush();render();toast('Muse 视频已回传，已提取首尾帧')
}
function wireBridge(){
 if(location.origin!=='http://127.0.0.1:8765')return;
 window.addEventListener('message',e=>{const m=e.data;if(e.source!==window||e.origin!==location.origin||m?.channel!=='muse-extension')return;
 if(m.type==='ready'){connected=true;connectorVersion=Number(m.version)||1;$('connect').innerHTML=icon('plug')+'<span>Muse 已连接</span>'}
 else if(m.type==='reply'){const cb=bridgePending.get(m.id);bridgePending.delete(m.id);cb?.(m)}
 else if(m.type==='check'||m.type==='delivery'){try{const shot=findDestination(m.data);if(m.type==='delivery'&&deliveryLabels[m.data.state]){shot.ticket.delivery=m.data.state;changed();toast(deliveryLabels[m.data.state])}bridgePost({type:'videoAck',id:m.id,ok:true})}catch(err){bridgePost({type:'videoAck',id:m.id,ok:false,error:err.message})}}
 else if(m.type==='video'){receiveVideo(m.data).then(()=>bridgePost({type:'videoAck',id:m.id,ok:true})).catch(err=>{if(m.data?.taskId)incoming.delete(m.data.taskId);bridgePost({type:'videoAck',id:m.id,ok:false,error:err.message})})}
 });bridgePost({type:'hello'});setTimeout(()=>bridgePost({type:'hello'}),750);
 setInterval(()=>{for(const [k,a]of incoming)if(Date.now()-a.at>120000)incoming.delete(k)},60000)
}

