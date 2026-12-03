(function(root){'use strict';
 const DOMAIN='albama.fakturownia.pl',BASE='https://allegro-autoresponder.favour-biuro.workers.dev/msh/fakturownia/albama';
 const company=c=>({albama_eu:'AP',albama_pl:'AP',pedroshop_pl_365:'AP',ALBAMA:'AP',AL:'AP',A:'AR'})[c]||c;
 function config(c,fallback={}){
  c=company(c);
  if(c==='AP')return{domain:DOMAIN,token:'MSH_SERVER_ALBAMA',serverAlbama:true};
  let all={};try{all=JSON.parse(root.localStorage.getItem('fakturownia_all_configs')||'{}');}catch{}
  const cfg=all[c]||fallback;
  return cfg?.domain===DOMAIN?{}:cfg;
 }
 async function status(key){
  const r=await root.fetch(BASE+'/config',{headers:{'x-api-key':key},cache:'no-store',signal:AbortSignal.timeout(25000)}),d=await r.json();
  if(!r.ok||!d.ok||d.company!=='AP'||d.domain!==DOMAIN||!d.sellerVerified)throw Error(d.error||'Nie można potwierdzić połączenia ALBAMA.');
  return d;
 }
 async function resolve(c,fallback,key){const cfg=config(c,fallback);if(cfg.serverAlbama){const d=await status(key);return{...cfg,departmentId:d.departmentId};}return cfg;}
 async function invoiceFetch(url,options={},cfg,key){
  if(!cfg?.serverAlbama)return root.fetch(url,options);
  const u=new URL(url),legacy=u.pathname.startsWith('/fakturownia/');
  const path=legacy?(u.pathname.endsWith('/client')?'/clients.json':'/invoices.json'):u.pathname;
  const query={};for(const k of ['period','page','per_page','tax_no','name','email'])if(u.searchParams.has(k))query[k]=u.searchParams.get(k);
  if(u.searchParams.has('nip'))query.tax_no=u.searchParams.get('nip');
  let body=options.body?JSON.parse(options.body):undefined;if(body)delete body.api_token;
  const r=await root.fetch(BASE+'/request',{method:'POST',headers:{'x-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({path,method:options.method||'GET',query,body}),signal:AbortSignal.timeout(30000)}),d=await r.json();
  const data=d.ok?(legacy?(path==='/clients.json'?{ok:true,client:d.data?.[0]||null}:{ok:true,invoices:d.data,status:200}):d.data):{error:d.error||'Błąd połączenia ALBAMA.'};
  return new Response(JSON.stringify(data),{status:r.status,headers:{'Content-Type':'application/json'}});
 }
 function Panel({getKey}){const R=root.React,h=R.createElement,[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState('ALBAMA korzysta z osobnego konta. Sprawdź połączenie przed pierwszą fakturą.');return h('section',{'aria-label':'Fakturownia ALBAMA',className:'card',style:{padding:16,marginBottom:16}},h('strong',null,'Fakturownia ALBAMA — osobne konto'),h('p',null,DOMAIN),h('p',{role:'status'},message),h('button',{className:'btn',disabled:busy,onClick:async()=>{setBusy(true);try{const d=await status(getKey());setMessage('Połączono ALBAMA. Potwierdzono firmę i dział '+d.departmentId+'. Klucz pozostaje na serwerze.');}catch(e){setMessage(e.message);}finally{setBusy(false);}}},busy?'Sprawdzam…':'Sprawdź połączenie ALBAMA'));}
 root.MSHAlbamaInvoices={config,resolve,status,invoiceFetch,company,Panel};if(typeof module!=='undefined')module.exports=root.MSHAlbamaInvoices;
})(typeof window==='object'?window:globalThis);
