// Integration test. All Muse requests resolve to an offline fixture in an isolated browser profile.
// Set CHROMIUM_PATH to an unpacked-extension-capable Chromium or Edge binary if needed.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const root = path.resolve(__dirname,'..');
const extension = path.join(root,'connector');
const base = 'http://127.0.0.1:8765/';
const fixture = '<!doctype html><meta charset="utf-8"><title>Offline Muse composer</title>'+
  '<div role="log" aria-label="聊天消息"></div><form><textarea aria-label="消息"></textarea>'+
  '<input type="file" multiple accept="image/*"><div id="assets"></div><button type="button" aria-label="发送">发送</button></form>'+
  '<script>const form=document.querySelector("form"),field=form.querySelector("textarea"),file=form.querySelector("input");'+
  'if(location.search.includes("draft"))field.value="already written";'+
  'file.onchange=()=>{document.querySelector("#assets").replaceChildren(...[...file.files].map(f=>{const chip=document.createElement("span");chip.textContent=f.name;return chip}))};'+
  'form.querySelector("button").onclick=()=>{const item=document.createElement("p");item.textContent=field.value;document.querySelector("[role=log]").append(item);field.value="";window.lastFiles=[...file.files].map(f=>f.name)};</script>';

async function until(read,message,ms=10000) {
  const end=Date.now()+ms;
  do { const value=await read();if(value)return value;await pause(100); } while(Date.now()<end);
  throw Error(message);
}
function chromium() {
  const candidates=[process.env.CHROMIUM_PATH,
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge'];
  const binary=candidates.find(p=>p&&fs.existsSync(p));
  if(!binary)throw Error('Set CHROMIUM_PATH to a Chromium or Edge binary.');
  return binary;
}
async function test() {
  let server,browser;
  const profile=fs.mkdtempSync(path.join(process.env.MUSE_TEST_TMP || os.tmpdir(),'muse-connector-'));
  try {
    const online=async()=>{try{return (await fetch(base)).headers.get('X-Muse-Canvas')==='1'}catch{return false}};
    if(!await online()){
      server=spawn(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),[path.join(root,'serve.py'),'--no-browser'],{windowsHide:true});
      await until(online,'Start the canvas server on 127.0.0.1:8765.');
    }
    browser=spawn(chromium(),['--headless=new','--disable-gpu','--disable-background-networking','--disable-component-update',
      '--no-first-run','--no-default-browser-check','--remote-debugging-pipe','--enable-unsafe-extension-debugging',
      '--host-resolver-rules=MAP muse.ai ~NOTFOUND, MAP *.muse.ai ~NOTFOUND',
      '--user-data-dir='+profile,'--load-extension='+extension,'about:blank'],
      {stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
    const pending=new Map();
    let seq=0,buffer=Buffer.alloc(0);
    function c(method,params={},sessionId) {
      return new Promise((resolve,reject)=>{
        const id=++seq;
        const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'))},15000);
        pending.set(id,msg=>{clearTimeout(timer);msg.error?reject(Error(msg.error.message)):resolve(msg.result)});
        browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
      });
    }
    browser.stdio[4].on('data',chunk=>{
      buffer=Buffer.concat([buffer,chunk]);let i;
      while((i=buffer.indexOf(0))!==-1) {
        const msg=JSON.parse(buffer.subarray(0,i));buffer=buffer.subarray(i+1);
        if(msg.id){pending.get(msg.id)?.(msg);pending.delete(msg.id)}
        if(msg.method==='Fetch.requestPaused'){
          c('Fetch.fulfillRequest',{requestId:msg.params.requestId,responseCode:200,
            responseHeaders:[{name:'Content-Type',value:'text/html; charset=utf-8'}],body:Buffer.from(fixture).toString('base64')},msg.sessionId).catch(()=>{});
        }
      }
    });
    const session=async id=>(await c('Target.attachToTarget',{targetId:id,flatten:true})).sessionId;
    const evalAt=async(s,expression)=>{
      const r=await c('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},s);
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await c('Browser.getVersion');
    await c('Extensions.loadUnpacked',{path:extension}).catch(()=>{});
    const source=await session((await c('Target.createTarget',{url:base})).targetId);
    await until(()=>evalAt(source,'typeof connected!=="undefined" && connected && connectorVersion===2'),'Extension handshake missing.');
    async function route(button,query='') {
      const before=new Set((await c('Target.getTargets')).targetInfos.map(t=>t.targetId));
      await evalAt(source,"$('sendMuse').click();$('"+button+"').click()");
      const tab=await until(async()=>(await c('Target.getTargets')).targetInfos.find(t=>t.type==='page'&&!before.has(t.targetId)),'Task tab missing.');
      const dest=await session(tab.targetId);
      await c('Fetch.enable',{patterns:[{urlPattern:'https://muse.ai/*'}]},dest);
      await c('Page.navigate',{url:'https://muse.ai/?fixture'+query},dest);
      return dest;
    }
    const text=await evalAt(source,'taskText(current())');
    const files=await evalAt(source,'taskAssets(current()).map(x=>x.name)');
    assert(files.length>0,'Demo should include at least one reference frame.');
    const sent=await route('directMuse');
    try {
      await until(()=>evalAt(source,'current().ticket?.delivery==="confirmed"'),'Failed to confirm posted text.',18000);
    } catch(err) {
      const tree=(await c('DOM.getDocument',{depth:-1,pierce:true},sent)).root;
      const status=[];
      const walk=n=>{if(n.attributes?.includes('status'))status.push(n.children?.map(c=>c.nodeValue).join(''));for(const ch of [...(n.children||[]),...(n.shadowRoots||[])])walk(ch)};
      walk(tree);
      throw Error(err.message+' '+JSON.stringify({status,ticket:await evalAt(source,'current().ticket'),url:await evalAt(sent,'location.href'),posted:await evalAt(sent,'document.querySelector("[role=log]")?.children.length')}));
    }
    assert.equal(await evalAt(sent,'document.querySelector("[role=log] p").textContent'),text);
    assert.deepEqual(await evalAt(sent,'lastFiles'),files);
    await c('Page.reload',{},sent);await pause(500);
    assert.equal(await evalAt(sent,'document.querySelectorAll("[role=log] p").length'),0,'Reload repeated the click.');

    const draft=await route('openMuse');
    await until(()=>evalAt(source,'current().ticket?.delivery==="draft"'),'Draft not acknowledged.');
    assert.equal(await evalAt(draft,'document.querySelector("textarea").value'),text);
    assert.equal(await evalAt(draft,'document.querySelectorAll("[role=log] p").length'),0);
    await evalAt(source,"current().action+=' update';changed();render()");
    const rejected=await evalAt(source,'(()=>{const s=current();try{findDestination({projectId:project.id,shotId:s.id,taskId:s.ticket.id});return false}catch{return true}})()');
    assert(rejected,'Stale shot was accepted.');
    const blocked=await route('directMuse','&draft');
    await until(()=>evalAt(source,'current().ticket?.delivery==="attention"'),'Missing conflict feedback.');
    assert.equal(await evalAt(blocked,'document.querySelector("textarea").value'),'already written');
    assert.equal(await evalAt(blocked,'document.querySelectorAll("[role=log] p").length'),0);
    console.log('PASS: explicit direct submission, exact text and reference names, receipt, draft-only, reload protection, stale shot and existing draft.');
    await c('Browser.close').catch(()=>{});
  } finally {
    for(const child of [browser,server]) if(child && child.exitCode===null && !child.signalCode) {
      const ended=once(child,'exit');child.kill();await Promise.race([ended,pause(1500)]);
    }
    // Only remove the test profile that mkdtemp created.
    try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{console.warn('Temporary browser profile:',profile)}
  }
}
test().catch(err=>{console.error(err.message);process.exitCode=1;});
