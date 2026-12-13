'use strict';
// Muse presents its chat input as "消息" or "Message". Never use an arbitrary editable on the page.
const MuseComposer = (() => {
  const editables = 'textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
  const usable = el => el.isConnected && !el.disabled && !el.readOnly &&
    !el.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]') &&
    getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
  const normalize = text => String(text ?? '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
  const value = el => normalize(el.value ?? el.innerText);
  const label = el => [el.getAttribute('aria-label'),el.getAttribute('placeholder'),
    el.getAttribute('data-placeholder'),el.getAttribute('title')].filter(Boolean).join(' ');

  function box() {
    const candidates = [...document.querySelectorAll(editables)].filter(el => usable(el) &&
      /消息|和.*聊天|message|chat|prompt|对话|提示词/i.test(label(el)) &&
      !/search|搜索|comment|评论/i.test(label(el)));
    if (candidates.length !== 1) throw Error('请在 Muse 中打开聊天，让页面只显示一个带“消息”标签的输入框。');
    return candidates[0];
  }

  function scope(el) {
    // Prefer an actual form. For React compositions, stop at the first ancestor with composer controls.
    if (el.form || el.closest('form')) return el.form || el.closest('form');
    let node = el.parentElement;
    while (node && node !== document.body) {
      const buttons = [...node.querySelectorAll('button,[role="button"]')];
      if (buttons.some(b => /^(附加文件|添加附件|发送|发送消息|语音输入一条消息|attach files?|add attachment|send( message)?|voice input)$/i
          .test((b.getAttribute('aria-label') || b.title || b.textContent).trim()))) return node;
      node = node.parentElement;
    }
    throw Error('未找到与当前输入框关联的 Muse 聊天控件，可复制指令后手动发送。');
  }

  function fill(el,text) {
    if (value(el) === normalize(text)) return;
    if (value(el)) throw Error('Muse 中已有其他草稿。请先保存或清空草稿，再填入本镜指令。');
    el.focus();
    if (el.tagName === 'TEXTAREA') {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,text);
      el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
    } else {
      const range=document.createRange();
      range.selectNodeContents(el);
      const sel=window.getSelection();
      sel.removeAllRanges();sel.addRange(range);
      if (!document.execCommand('insertText',false,text)) throw Error('此编辑器无法接受写入，请使用复制指令。');
    }
    if (value(el) !== normalize(text)) throw Error('Muse 输入框中的文字与本镜指令不一致，请手动核对。');
  }

  function fileInput(root, assets) {
    const inputs=[...root.querySelectorAll('input[type=file]')].filter(el=>!el.disabled &&
      (!el.accept || /image|\.jpe?g|\*\/\*/i.test(el.accept)) && (el.multiple || assets.length === 1));
    return inputs.length === 1 ? inputs[0] : null;
  }

  function chips(root) {
    const names=new Set();
    // Restrict to visible attachment UI. Never treat filename text in the prompt as an uploaded file.
    for (const el of root.querySelectorAll('[title],[aria-label],img[alt],[data-filename],span')) {
      if (!usable(el) || el.closest(editables)) continue;
      const fields = [el.getAttribute('title'),el.getAttribute('aria-label'),el.getAttribute('alt'),
        el.getAttribute('data-filename'),el.childElementCount ? null : el.textContent];
      for (const field of fields) {
        const s=(field || '').trim().replace(/^(移除|删除|remove|delete)\s*/i,'');
        if (/^[^/\\\n]{1,160}\.(?:jpe?g|png|webp|gif|pdf|mp[34]|mov|txt|zip)$/i.test(s)) names.add(s);
      }
    }
    return names;
  }

  function checkFiles(root, assets) {
    const expected=new Set(assets.map(a=>a.name));
    const shown=chips(root);
    if ([...shown].some(name=>!expected.has(name))) throw Error('输入框含有其他附件，请先核对草稿。');
    const attached=[...root.querySelectorAll('input[type=file]')].flatMap(input=>[...input.files]);
    if (attached.some(f=>!expected.has(f.name))) throw Error('输入框含有其他文件，请先核对草稿。');
    if (root.querySelector('[aria-busy="true"],[role="progressbar"]')) return false;
    return shown.size === expected.size;
  }

  function attach(root, assets) {
    if (!assets.length) return;
    const input=fileInput(root, assets);
    if (!input) throw Error('未识别可接收本镜参考图的附件控件。请下载下方图片，在 Muse 中添加后核对发送。');
    const files=new DataTransfer();
    for (const a of assets) {
      const bytes=Uint8Array.from(atob(a.src.split(',')[1]),c=>c.charCodeAt(0));
      files.items.add(new File([bytes],a.name,{type:'image/jpeg'}));
    }
    if (input.files.length) throw Error('附件控件已有文件，请先核对 Muse 中的附件。');
    input.files=files.files;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }

  function sendButton(root) {
    const buttons=[...root.querySelectorAll('button,[role="button"]')].filter(b=>usable(b) &&
      /^(send( message)?|发送(消息)?)$/i.test((b.getAttribute('aria-label') || b.title || b.textContent).trim()));
    return buttons.length===1 ? buttons[0] : null;
  }

  function postedCount(text) {
    const logs=document.querySelectorAll('[role="log"],[aria-label="聊天消息"],[aria-label="Chat messages"],[data-message-author-role="user"]');
    const expected=normalize(text);
    const messages=new Set();
    for (const log of logs) {
      for (const el of [log,...log.querySelectorAll('p,[data-message-author-role="user"],[data-role="user"],[class*="whitespace-pre-wrap"]')]) {
        if (!usable(el) || el.closest(editables)) continue;
        // A normal paragraph collapses line breaks on screen even when its DOM keeps the full message.
        if (normalize(el.innerText)===expected || normalize(el.textContent)===expected) messages.add(el);
      }
    }
    const matches=[...messages];
    return matches.filter(el=>!matches.some(child=>child!==el && el.contains(child))).length;
  }

  return {box,scope,fill,normalize,value,checkFiles,attach,sendButton,postedCount};
})();
