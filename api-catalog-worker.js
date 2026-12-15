/** Lazy same-origin JSONL search worker for api.html. */
let rows=null;
let loading=null;
async function load(url){
  if(rows)return rows;
  if(!loading){
    loading=(async()=>{
      const response=await fetch(url,{cache:'no-cache'});
      if(!response.ok)throw new Error('Catalogue returned HTTP '+response.status);
      const text=await response.text();
      rows=text.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
      return rows;
    })().finally(()=>{loading=null;});
  }
  return loading;
}
self.addEventListener('message',async event=>{
  if(event.data?.type!=='search')return;
  const requestId=event.data.requestId;
  try{
    const catalogue=await load(event.data.url);
    const query=String(event.data.query||'').trim().toLocaleLowerCase();
    const data=[];
    let truncated=false;
    for(const row of catalogue){
      if(![row.kepler_name,row.kepoi_name,row.kepid,row.status].some(value=>String(value??'').toLocaleLowerCase().includes(query)))continue;
      if(data.length===50){truncated=true;break;}
      data.push(row);
    }
    self.postMessage({type:'result',requestId,query,totalRows:catalogue.length,returned:data.length,truncated,data});
  }catch(error){
    self.postMessage({type:'error',requestId,message:error?.message||String(error)});
  }
});
