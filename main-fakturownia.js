(function(root){'use strict';
 const old=root.MSHAlbamaInvoices,BASE='https://allegro-autoresponder.favour-biuro.workers.dev/msh/fakturownia/main',domain='everis75.fakturownia.pl';
 const company=c=>({A:'AR',favo5:'F',staroleska_pl:'F',sinlook_pl:'F',arlis_pl:'AR',everis_pl:'E'})[c]||c;
 const isMain=c=>['F','AR','E'].includes(company(c));
 const config=(c,fallback)=>isMain(c)?{domain,token:'MSH_SERVER_MAIN',serverMain:true,company:company(c)}:old.config(c,fallback);
 async function status(c,key){const r=await root.fetch(BASE+'/config?company='+encodeURIComponent(company(c)),{headers:{'x-api-key':key},cache:'no-store',signal:AbortSignal.timeout(25000)}),d=await r.json();if(!r.ok||!d.ok||d.company!==company(c)||d.domain!==domain||!d.sellerVerified)throw Error(d.error||'Nie można potwierdzić połączenia Fakturowni.');return d;}
 async function resolve(c,fallback,key){if(!isMain(c))return old.resolve(c,fallback,key);const d=await status(c,key);return{...config(c),departmentId:d.departmentId};}
 async function invoiceFetch(url,options={},cfg,key){
  if(!cfg?.serverMain)return old.invoiceFetch(url,options,cfg,key);
  const u=new URL(url),legacy=u.pathname.startsWith('/fakturownia/'),path=legacy?(u.pathname.endsWith('/client')?'/clients.json':'/invoices.json'):u.pathname;
  const query={};for(const k of ['period','page','per_page','tax_no','name','email'])if(u.searchParams.has(k))query[k]=u.searchParams.get(k);if(u.searchParams.has('nip'))query.tax_no=u.searchParams.get('nip');
  let body=options.body?JSON.parse(options.body):undefined;if(body)delete body.api_token;
  const r=await root.fetch(BASE+'/request',{method:'POST',headers:{'x-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({company:cfg.company,path,method:options.method||'GET',query,body}),signal:AbortSignal.timeout(30000)}),d=await r.json();
  const data=d.ok?(legacy?(path==='/clients.json'?{ok:true,client:d.data?.[0]||null}:{ok:true,invoices:d.data,status:200}):d.data):{error:d.error||'Błąd połączenia Fakturowni.'};return new Response(JSON.stringify(data),{status:r.status,headers:{'Content-Type':'application/json'}});
 }
 function Panel({company:c,getKey}){const R=root.React,h=R.createElement,[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState('Połączenie Fakturowni '+company(c));return h('section',{'aria-label':'Główne połączenie Fakturowni',style:{padding:12,marginBottom:12}},h('strong',null,domain),h('p',{role:'status'},message),h('button',{disabled:busy,onClick:async()=>{setBusy(true);try{const d=await status(c,getKey());setMessage('Połączono. Potwierdzono firmę '+d.company+' i dział '+d.departmentId+'.');}catch(e){setMessage(e.message);}finally{setBusy(false);}}},busy?'Sprawdzam…':'Sprawdź połączenie Fakturowni'));}
 root.MSHAlbamaInvoices={...old,config,resolve,invoiceFetch,MainPanel:Panel};
})(window);
