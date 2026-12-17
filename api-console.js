/** Browser-local search of the same-origin saved catalogue. */
(function () {
  'use strict';
  const el = id => document.getElementById('api-console-' + id);
  const input = el('query'), send = el('send'), cancel = el('cancel'), output = el('output');
  const status = el('status'), context = el('context'), fallback = el('standby');
  const controls = el('controls'), response = el('response');
  if (![input,send,cancel,output,status,context,fallback,controls,response].every(Boolean)) return;
  const panel = output.closest('.api-signal-console');
  const base = document.currentScript?.src || location.href;
  const timeoutMs = 30000;
  let worker = null, active = null, sequence = 0;
  let shown = null;

  function labelResult() {
    context.hidden = !shown;
    if (!shown) { context.textContent = ''; return; }
    const label = shown.kind === 'result' ? 'Results for' : 'Submitted query:';
    const edited = input.value.trim() !== shown.query ? ' Edited text has not been submitted.' : '';
    context.textContent = `${label} “${shown.query}”.${edited}`;
  }
  function show(summary, text, tone, activity, query = null, kind = null) {
    panel?.setAttribute('data-api-activity',activity);
    output.style.color = tone;
    output.textContent = text;
    if (status.textContent !== summary) status.textContent = summary;
    shown = query === null ? null : {query,kind};
    labelResult();
  }
  function retire() {
    worker?.terminate();
    worker = null;
  }
  function settle(request, returnFocus = true) {
    if (active !== request) return false;
    const restore = returnFocus && document.activeElement === cancel;
    clearTimeout(request.timer);
    active = null;
    cancel.hidden = true;
    if (restore) input.focus({preventScroll:true});
    return true;
  }
  function failed(request, detail) {
    if (!settle(request)) return;
    show('Catalogue unavailable. You can retry.', detail, '#fca5a5', 'error', request.query, 'error');
  }
  function stop(request, statusText, outputText, colour, activity) {
    if (!settle(request)) return;
    retire();
    show(statusText,outputText,colour,activity,request.query,activity);
  }
  function obtain() {
    if (worker) return worker;
    const owned = new Worker(new URL('api-catalog-worker.js',base));
    worker = owned;
    owned.addEventListener('message', event => {
      const message = event.data || {};
      const request = active;
      if (worker !== owned || !request || message.requestId !== request.id) return;
      if (message.type !== 'result') {
        failed(request,'The saved catalogue could not be read. Try the same query again.');
        return;
      }
      if (!settle(request)) return;
      const description = message.returned === 0
        ? 'No matching rows in the saved catalogue.'
        : message.truncated ? 'Showing the first 50 matching rows.' : 'Showing ' + message.returned + ' matching ' + (message.returned === 1 ? 'row.' : 'rows.');
      const inventory = Number.isSafeInteger(message.totalRows) && message.totalRows > 0 ? ' · ' + message.totalRows.toLocaleString() + ' in this snapshot' : '';
      const summary = inventory ? description.replace(/\.$/,'') + inventory : description;
      show(summary,JSON.stringify({
        interface:'same-origin-static-snapshot',
        query:message.query,
        catalogueRows:message.totalRows,
        returned:message.returned,
        truncated:message.truncated,
        data:message.data
      },null,2),'#86efac',message.returned > 0 ? 'read-complete' : 'empty',request.query,'result');
    });
    owned.addEventListener('error', event => {
      if (worker !== owned) return;
      event.preventDefault?.();
      const request = active;
      retire();
      if (request) failed(request,'The browser catalogue worker could not start or finish. You can retry.');
    });
    return owned;
  }
  function search() {
    const query = input.value.trim();
    if (query.length < 2) {
      if (active) { settle(active); retire(); }
      show('Enter at least two characters.','Enter at least two characters.','#fca5a5','idle');
      input.focus();
      return;
    }
    // Superseding a query preserves the worker's single shared archive read.
    // Only the newest request ID may set visible output.
    if (active) clearTimeout(active.timer);
    const request = {id:++sequence,query,timer:0};
    active = request;
    cancel.hidden = false;
    show('Reading the saved catalogue…','Loading and searching the same-origin Kepler snapshot…','#c4f1ff','reading',query,'loading');
    request.timer = setTimeout(() => {
      stop(request,'Catalogue read timed out. You can retry.','The saved catalogue did not finish loading within 30 seconds. Run the query again, or browse the snapshot files above.','#fca5a5','error');
    },timeoutMs);
    try {
      obtain().postMessage({type:'search',query,requestId:request.id,url:new URL('data/exoplanets.jsonl',base).href});
    } catch {
      retire();
      failed(request,'This browser could not start the local catalogue search. You can retry.');
    }
  }
  send.addEventListener('click',search);
  cancel.addEventListener('click',() => {
    if (active) stop(active,'Search cancelled. You can run a new query.','No results were shown for this cancelled search.','#c4f1ff','idle');
  });
  input.addEventListener('input',labelResult);
  input.addEventListener('keydown',event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    search();
  });
  addEventListener('pagehide',() => {
    if (active) {
      settle(active,false);
      show('Saved-catalogue search is ready.','Search the saved catalogue to see results.','#c4f1ff','idle');
    }
    retire();
  });
  show('Ready to query the saved catalogue.','Search results will appear here.','#c4f1ff','idle');
  const leaveFallback = event => {
    if (!fallback.contains(event.relatedTarget)) {
      fallback.hidden = true;
      fallback.removeEventListener('focusout',leaveFallback);
    }
  };
  if (fallback.contains(document.activeElement)) fallback.addEventListener('focusout',leaveFallback);
  else fallback.hidden = true;
  send.disabled = false;
  controls.hidden = false;
  response.hidden = false;
})();
