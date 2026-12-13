const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

const ctx = vm.createContext({
  crypto, location:{origin:'http://127.0.0.1:8765'},
  window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return {addEventListener(){}}}}
});
for (const file of ['model.js', 'workflow.js', 'assistant.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx);
}
const run = script => vm.runInContext(script,ctx);
const refJpeg = x => 'data:image/jpeg;base64,' + Buffer.from(x).toString('base64');
ctx.images = ['old', 'first', 'end', 'new'].map(refJpeg);
run(`project={id:'project',version:1,title:'测试',global:{...defaults},shots:[newShot(0),newShot(1)]};
     const original=project.shots[0], s=project.shots[1];
     original.guide=images[1];s.guide=images[0];s.target=images[2];
     s.imagePrompt='旧构图';s.mode='inherit'; const before=signature(s);
     const text={action:'运动',end:'静止',imagePrompt:'新尾帧'};`);
assert.equal(run("framePrompt(s,'guide')"),'旧构图');
assert.equal(run("requestPacket(s,'both','api','编辑','target').assets[0].name"),'end.jpg');
run("applyFrameDraft(s,'target',images[3],text)");
assert.equal(run('s.guide'),ctx.images[0]);
assert.equal(run('s.target'),ctx.images[3]);
assert.equal(run("framePrompt(s,'target')"),'新尾帧');
assert.equal(run('s.mode'),'inherit');
assert.equal(run('s.imagePrompt'),'旧构图');
assert(run("taskText(s).includes('目标尾帧提示词：新尾帧')"));
assert(run('signature(s)!==before'));
assert.equal(run("validateProject(project).shots[1].framePrompts.target"),'新尾帧');
run("applyFrameDraft(s,'start',images[3],null)");
assert.equal(run('s.mode'),'own');
assert.equal(run('ref(s).img'),ctx.images[3]);
assert.equal(run('original.guide'),ctx.images[1]);
const snapshot=run('JSON.stringify(s)');
assert.throws(()=>run("applyFrameDraft(s,'guide',images[2],{...text,end:' '})"));
assert.equal(run('JSON.stringify(s)'),snapshot);
run("applyFrameDraft(s,'guide',null,{...text,imagePrompt:'新构图'})");
assert.equal(run('s.guide'),ctx.images[0]);
assert.equal(run('s.imagePrompt'),'新构图');
assert.equal(run("framePrompt(s,'target')"),'新尾帧');
console.log('PASS: keyframe edit routing, inherited input, prompt-only edits, atomic apply, backup and Muse task text.');
