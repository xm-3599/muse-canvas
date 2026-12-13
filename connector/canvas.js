'use strict';
if(location.origin==='http://127.0.0.1:8765'&&['/','/index.html'].includes(location.pathname)){
 const ack=new Map(),post=m=>window.postMessage({channel:'muse-extension',...m},location.origin);
 window.addEventListener('message',e=>{const m=e.data;if(e.source!==window||e.origin!==location.origin||m?.channel!=='muse-workbench')return;
  if(m.type==='hello')post({type:'ready',version:2});
  if(m.type==='request'&&['send','direct'].includes(m.action)){chrome.runtime.sendMessage({cmd:'send',task:m.data,mode:m.action==='direct'?'direct':'draft'}).then(r=>post({type:'reply',id:m.id,...r})).catch(err=>post({type:'reply',id:m.id,ok:false,error:err.message}))}
  if(m.type==='videoAck'){const fn=ack.get(m.id);if(fn){ack.delete(m.id);fn({ok:!!m.ok,error:m.error})}}
 });
 chrome.runtime.onMessage.addListener((m,_sender,reply)=>{if(!['video','check','delivery'].includes(m.cmd))return;const id=crypto.randomUUID();const timer=setTimeout(()=>{ack.delete(id);reply({ok:false,error:'本机画布无响应，请刷新页面后重试。'})},35000);ack.set(id,r=>{clearTimeout(timer);reply(r)});post({type:m.cmd,id,data:m.data});return true});
 post({type:'ready',version:2})
}

