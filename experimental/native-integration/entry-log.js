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
  $('save-btn').disabled=busy || (browserOnly && Boolean(pause));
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

const unread=Symbol('unread draft');
const draftLock='ita:captains-log:draft:v1';
let baseline=unread, conflict=unread, pause='', revision=0, pending=false;
const held=new Set();

function selectText(field) {
  field.focus();
  field.select();
}

function lockManager() {
  try { return typeof navigator.locks?.request==='function' ? navigator.locks : null; }
  catch { return null; }
}

function clearConflict() {
  conflict=unread;
  const section=$('draft-conflict');
  if (section.contains(document.activeElement)) editor.focus();
  section.hidden=true;
  $('saved-draft').value='';
}

function blocked(message) {
  clearTimeout(saveTimer);
  pause=message;
  $('save-btn').disabled=true;
  status.textContent=message;
}

function showConflict(raw) {
  conflict=raw;
  $('saved-draft').value=raw??'';
  $('draft-conflict-description').textContent=raw===null
    ? 'Another tab removed the saved draft. Your editor has not changed.'
    : 'The stored draft differs. Compare it with the text in your editor before choosing.';
  $('saved-draft-preview').hidden=raw===null;
  $('draft-conflict').hidden=false;
  blocked('Autosave paused: the saved draft changed.');
}

function ready() {
  pause='';
  if (!lockManager()) {
    blocked('Autosave unavailable: this browser cannot coordinate draft saves across tabs. Select your text to copy it.');
    return false;
  }
  $('save-btn').disabled=false;
  return true;
}

function scheduleDraft() {
  clearTimeout(saveTimer);
  if (browserOnly && !pause) saveTimer=setTimeout(saveDraft,350);
}

function reviewDraft({startup=false, observed=false}={}) {
  let raw;
  try { raw=localStorage.getItem(draftKey); }
  catch { blocked('Autosave paused: could not read the saved draft. Retry or copy your text.'); return; }
  if (raw!==baseline) {
    if (editor.value===(raw??'')) {
      baseline=raw;
      dirty=false;
    } else if (baseline===unread && !dirty) {
      baseline=raw;
      editor.value=raw??'';
      count();
    } else if (baseline===unread && raw===null) {
      baseline=null;
    } else {
      showConflict(raw);
      return;
    }
  }
  if (observed && pause) return;
  clearConflict();
  if (!ready()) return;
  status.textContent=dirty ? 'Draft storage available. Unsaved changes.' :
    startup ? (raw ? 'Browser draft restored' : 'New entry') : (raw===null ? 'No saved draft in this browser' : 'Editor matches the saved draft');
  if (dirty) scheduleDraft();
}

function acceptSavedDraft() {
  if (conflict===unread) return;
  let raw;
  try { raw=localStorage.getItem(draftKey); }
  catch { blocked('Autosave paused: could not recheck the saved draft. Retry or copy your text.'); return; }
  if (raw!==conflict) { reviewDraft(); return; }
  if (editor.value!==(raw??'') && !held.has(editor.value)) {
    const text=editor.value;
    held.add(text);
    const copy=document.createElement('textarea');
    copy.readOnly=true; copy.rows=3;
    copy.setAttribute('aria-label','Text held in this tab '+held.size);
    copy.value=text;
    const button=document.createElement('button');
    button.type='button';
    button.textContent='Select held text '+held.size;
    button.addEventListener('click',()=>selectText(copy));
    $('held-drafts').append(copy,button);
    $('draft-held').hidden=false;
  }
  revision++;
  editor.value=raw??'';
  dirty=false;
  baseline=raw;
  clearConflict();
  count();
  if (ready()) status.textContent=raw===null ? 'No saved draft in this browser' : 'Saved draft loaded';
}

async function saveDraft() {
  if (!browserOnly || !dirty || pause || pending || baseline===unread) return;
  clearTimeout(saveTimer);
  const locks=lockManager();
  if (!locks) { ready(); return; }
  const wanted=revision;
  const abort=new AbortController();
  const cutoff=setTimeout(()=>abort.abort(),4000);
  pending=true;
  try {
    await locks.request(draftLock,{mode:'exclusive',signal:abort.signal},()=>{
      if (!dirty || pause || wanted!==revision) return;
      const text=editor.value;
      let raw;
      try { raw=localStorage.getItem(draftKey); }
      catch { blocked('Autosave paused: could not read the saved draft. Retry or copy your text.'); return; }
      if (text===raw) {
        baseline=raw;
        dirty=false;
        status.textContent='Editor matches the saved draft';
        return;
      }
      if (baseline!==raw) { showConflict(raw); return; }
      try { localStorage.setItem(draftKey,text); }
      catch { blocked('Autosave paused: could not save the draft. Retry or copy your text.'); return; }
      baseline=text;
      dirty=false;
      status.textContent='Draft saved in this browser';
    });
  } catch {
    blocked('Autosave paused: could not coordinate with other tabs. Retry or copy your text.');
  } finally {
    clearTimeout(cutoff);
    pending=false;
    if (wanted!==revision && dirty && !pause) scheduleDraft();
  }
}

for (const type of ['click','keyup','select','selectionchange']) editor.addEventListener(type,caret);
editor.addEventListener('input',()=>{
  dirty=true;
  count();
  if (browserOnly) revision++;
  if (!pause) status.textContent='Unsaved changes';
  if (browserOnly) scheduleDraft();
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
  $('support-note').textContent='Browser draft mode. This unencrypted draft stays in this browser; it is not uploaded.';
  $('save-btn').textContent='Save browser draft';
  $('draft-tools').hidden=false;
  $('retry-draft').addEventListener('click',()=>reviewDraft());
  $('select-draft').addEventListener('click',()=>selectText(editor));
  $('select-saved-draft').addEventListener('click',()=>selectText($('saved-draft')));
  $('use-saved-draft').addEventListener('click',acceptSavedDraft);
  window.addEventListener('storage',event=>{
    if (event.key!==draftKey && event.key!==null) return;
    try { if (event.storageArea!==localStorage) return; }
    catch { blocked('Autosave paused: could not read the saved draft. Retry or copy your text.'); return; }
    reviewDraft({observed:true});
  });
  window.addEventListener('beforeunload',event=>{
    if (dirty || held.size) { event.preventDefault(); event.returnValue=true; }
  });
  reviewDraft({startup:true});
} else {
  $('support-note').textContent='Local text editor. Open or save files only when you choose. Save changes before leaving this page.';
}
count();
setBusy(false);
