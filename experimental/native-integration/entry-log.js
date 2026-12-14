import { NativeBridge } from './native-core.js';

const $=id=>document.getElementById(id);
const bridge=new NativeBridge();
const editor=$('editor');
const status=$('status-msg');
const name=$('current-file');
const draftKey='ita-captains-log-draft';
const browserOnly=!bridge.supportsFileSystem;
let saveTimer, dirty=false;

function setBusy(busy) {
  $('open-btn').disabled=browserOnly||busy;
  $('save-as-btn').disabled=browserOnly||busy;
  $('save-btn').disabled=busy;
  editor.readOnly=busy;
}

function caret() {
  const index=editor.selectionDirection==='backward' ? editor.selectionStart : editor.selectionEnd;
  const lines=editor.value.slice(0,index).split('\n');
  $('ln-count').textContent=lines.length;
  $('col-count').textContent=Array.from(lines.at(-1)).length+1;
}

function count() {
  const words=editor.value.match(/\S+/gu)?.length||0;
  $('words').textContent=words+(words===1?' word':' words');
  caret();
}

function saveDraft() {
  if (!browserOnly || !dirty) return;
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(draftKey,editor.value);
    dirty=false;
    status.textContent='Draft saved in this browser';
  } catch {
    status.textContent='Could not save the draft. Copy your text before leaving.';
  }
}

for (const type of ['click','keyup','select','selectionchange']) editor.addEventListener(type,caret);
editor.addEventListener('input',()=>{
  dirty=true;
  count();
  status.textContent='Unsaved changes';
  if (browserOnly) {
    clearTimeout(saveTimer);
    saveTimer=setTimeout(saveDraft,350);
  }
});

async function fileAction(action) {
  if (browserOnly) {
    if (action==='save') saveDraft();
    return;
  }
  if (action==='open' && dirty && !confirm('Open a file instead? Your unsaved changes will be lost.')) return;
  setBusy(true);
  try {
    if (action==='open') {
      const file=await bridge.openFile();
      editor.value=file.content;
      name.textContent=file.name;
      editor.setSelectionRange(0,0);
      count();
      status.textContent='File loaded';
    } else {
      name.textContent=await bridge.saveFile(editor.value,action==='save-as');
      status.textContent='Saved successfully';
    }
    dirty=false;
  } catch (error) {
    status.textContent=error.name==='AbortError'
      ? dirty?'Cancelled. Changes remain unsaved.':'Cancelled.'
      : 'Could not '+(action==='open'?'open':'save')+' the file. Your text is still here.';
  } finally {
    setBusy(false);
    editor.focus();
  }
}

for (const action of ['open','save','save-as']) {
  $(action+'-btn').addEventListener('click',()=>fileAction(action));
}

if (browserOnly) {
  $('support-note').textContent='Browser draft mode. Edits save in this browser only. There is no file access or upload.';
  $('save-btn').textContent='Save browser draft';
  try {
    editor.value=localStorage.getItem(draftKey)||'';
    if (editor.value) status.textContent='Browser draft restored';
  } catch { status.textContent='Draft storage is unavailable. Copy your text before leaving.'; }
  window.addEventListener('pagehide',saveDraft);
} else {
  $('support-note').textContent='Local text editor. Open or save files only when you choose. Save changes before leaving this page.';
}
count();
setBusy(false);
