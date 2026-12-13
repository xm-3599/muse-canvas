'use strict';

const museOrigins = new Set(['https://muse.ai','https://www.muse.ai']);
const isMuse = url => { try { return museOrigins.has(new URL(url).origin); } catch { return false; } };
const isCanvas = url => {
  try {
    const parsed = new URL(url);
    return parsed.origin === 'http://127.0.0.1:8765' && ['/', '/index.html'].includes(parsed.pathname);
  } catch { return false; }
};
const routeKey = id => 'route-' + id;
const lock = new Set();
const submissions = new Map();

function validateTask(task) {
  if (!task || typeof task.text!=='string' || !task.text.trim() || task.text.length>25000 ||
      typeof task.title!=='string' || task.title.length>170 || !Array.isArray(task.assets) || task.assets.length>3 ||
      ![task.id,task.shotId,task.projectId,task.sig].every(id=>typeof id==='string' && /^[\w-]{1,80}$/.test(id)))
    throw Error('镜头任务无效。');
  const names=new Set();
  for (const a of task.assets) {
    if (!a || !['start.jpg','end.jpg','composition.jpg'].includes(a.name) || names.has(a.name) ||
        typeof a.src!=='string' || a.src.length>4000000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(a.src))
      throw Error('参考图格式或大小超出连接器限制，请下载任务包。');
    names.add(a.name);
  }
}

async function openTask(source, task, mode) {
  validateTask(task);
  // Retries of one canvas request must reuse the route and may never open a second submitting tab.
  if (submissions.has(task.id)) return submissions.get(task.id);
  const job=(async()=>{
    const records=await chrome.storage.session.get(null);
    for (const [key,r] of Object.entries(records)) {
      if (key.startsWith('route-') && r.source===source && r.task?.id===task.id) {
        await chrome.tabs.update(Number(key.slice(6)),{active:true});
        return {ok:true};
      }
    }
    const tab=await chrome.tabs.create({url:'about:blank',active:false});
    const key=routeKey(tab.id);
    try {
      await chrome.storage.session.set({[key]:{source,task,mode,stage:'new'}});
      await chrome.tabs.update(tab.id,{url:'https://muse.ai/',active:true});
    } catch (e) {
      await chrome.storage.session.remove(key);await chrome.tabs.remove(tab.id).catch(()=>{});
      throw Error('无法打开镜头任务，可能已超过扩展的临时存储额度。可关闭已完成的任务标签，或下载任务包。');
    }
    return {ok:true};
  })();
  submissions.set(task.id,job);
  try { return await job; } finally { submissions.delete(task.id); }
}

async function relay(entry,cmd,payload={}) {
  const tab=await chrome.tabs.get(entry.source).catch(()=>null);
  if (!tab || !isCanvas(tab.url)) throw Error('原画布已关闭，请回到画布重新发起任务或手动导入。');
  const t=entry.task;
  const reply=await chrome.tabs.sendMessage(entry.source,{cmd,data:{...payload,
    projectId:t.projectId,shotId:t.shotId,taskId:t.id,sig:t.sig}},{frameId:0});
  if (!reply?.ok) throw Error(reply?.error || '本机画布未响应。');
  return reply;
}

async function handle(m,sender) {
  if (!sender.tab || sender.frameId!==0) throw Error('仅支持顶层工作台标签页。');
  if (m.cmd==='send' && isCanvas(sender.url)) return openTask(sender.tab.id,m.task,m.mode==='direct'?'direct':'draft');
  if (!isMuse(sender.url)) throw Error('此来源无法使用 Muse 连接器。');
  const key=routeKey(sender.tab.id);
  if (m.cmd==='video') {
    const entry=(await chrome.storage.session.get(key))[key];
    if (!entry || m.taskId!==entry.task.id) throw Error('此视频没有关联到当前任务。');
    const result=await relay(entry,'video',m.data);
    if (m.data.op==='end') await chrome.storage.session.remove(key);
    return result;
  }
  if (lock.has(key)) throw Error('任务状态更新中，请稍后查看。');
  lock.add(key);
  try {
    const entry=(await chrome.storage.session.get(key))[key];
    if (m.cmd==='pull') return {ok:true,task:entry?.task || null,mode:entry?.mode,stage:entry?.stage};
    if (!entry || m.taskId!==entry.task.id) throw Error('此标签没有关联到当前镜头。');
    if (m.cmd==='prepare' && entry.stage==='new') {
      entry.stage='opened'; // Consume automatic dispatch once, including across reload.
    } else if (m.cmd==='claim' && entry.stage==='opened') {
      await relay(entry,'check');
      entry.stage='attempted'; // Persist before the page receives permission for a single click.
    } else if (m.cmd==='confirm' && entry.stage==='attempted') {
      entry.stage='confirmed';
    } else if (m.cmd==='report' && ['draft','attention'].includes(m.state)) {
      await relay(entry,'delivery',{state:m.state});
      return {ok:true};
    } else throw Error('任务已处理或状态已改变，请检查 Muse 聊天记录。');
    await chrome.storage.session.set({[key]:entry});
    if (['attempted','confirmed'].includes(entry.stage)) {
      await relay(entry,'delivery',{state:entry.stage}).catch(()=>{});
    }
    return {ok:true};
  } finally { lock.delete(key); }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  handle(m,sender).then(reply).catch(e=>reply({ok:false,error:e.message}));return true;
});
chrome.tabs.onRemoved.addListener(id=>{chrome.storage.session.remove(routeKey(id)).catch(()=>{});});

