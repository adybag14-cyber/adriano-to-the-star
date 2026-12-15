/** Browser-local search of the same-origin saved catalogue. */
(function () {
  'use strict';
  const input=document.getElementById('api-console-query');
  const send=document.getElementById('api-console-send');
  const output=document.getElementById('api-console-output');
  const status=document.getElementById('api-console-status');
  if (!input || !send || !output) return;
  const panel=output.closest?.('.api-signal-console')??null;
  panel?.setAttribute('data-api-activity','idle');
  send.disabled=false;
  if(status)status.textContent="Ready to query the saved catalogue.";
  const base=document.currentScript?.src || location.href;
  let worker=null, active=null, serial=0;
  const show=(summary, text, tone, activity)=>{
    if(activity)panel?.setAttribute('data-api-activity',activity);
    output.style.color=tone;
    output.textContent=text;
    if(status && status.textContent!==summary)status.textContent=summary;
  };
  const retire=()=>{
    worker?.terminate();
    worker=null;
  };
  const failure=(detail)=>{
    active=null;send.disabled=false;
    show('Catalogue unavailable. You can retry.',detail,'#fca5a5','error');
  };
  const obtain=()=>{
    if(worker)return worker;
    const owned=new Worker(new URL('api-catalog-worker.js',base));
    worker=owned;
    owned.addEventListener('message',event=>{
      const message=event.data || {};
      if(worker!==owned || active===null || message.requestId!==active)return;
      active=null;send.disabled=false;
      if(message.type!=='result'){
        failure('The saved catalogue could not be read. Try the same query again.');
        return;
      }
      const description=message.returned===0
        ? 'No matching rows in the saved catalogue.'
        : message.truncated ? 'Showing the first 50 matching rows.' : 'Showing '+message.returned+' matching '+(message.returned===1?'row.':'rows.');
      const inventory=Number.isSafeInteger(message.totalRows)&&message.totalRows>0 ? ' · '+message.totalRows.toLocaleString()+' in this snapshot' : '';
      const summary=inventory?description.replace(/\.$/,'')+inventory:description;
      show(summary,JSON.stringify({
        interface:'same-origin-static-snapshot',
        query:message.query,
        catalogueRows:message.totalRows,
        returned:message.returned,
        truncated:message.truncated,
        data:message.data
      },null,2),'#86efac',message.returned>0?'read-complete':'empty');
    });
    owned.addEventListener('error',event=>{
      if(worker!==owned)return;
      event.preventDefault?.();
      retire();
      failure('The browser catalogue worker could not start or finish. You can retry.');
    });
    return owned;
  };
  const search=()=>{
    if(active!==null)return;
    const query=input.value.trim();
    if(query.length<2){
      show('Enter at least two characters.','Enter at least two characters.','#fca5a5','idle');
      input.focus();
      return;
    }
    active=++serial;
    send.disabled=true;
    show('Reading the saved catalogue…','Loading and searching the same-origin Kepler snapshot…','#c4f1ff','reading');
    try{
      obtain().postMessage({type:'search',query,requestId:active,url:new URL('data/exoplanets.jsonl',base).href});
    }catch{
      retire();
      failure('This browser could not start the local catalogue search. You can retry.');
    }
  };
  send.addEventListener('click',search);
  input.addEventListener('keydown',event=>{
    if(event.key!=='Enter' || event.isComposing)return;
    event.preventDefault();
    search();
  });
  addEventListener('pagehide',()=>{
    if(active!==null){
      active=null;send.disabled=false;
      show('Saved-catalogue search is ready.','Search the saved catalogue to see results.','#c4f1ff','idle');
    }
    retire();
  });
})();
