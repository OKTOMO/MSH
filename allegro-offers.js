(function(root){'use strict';
 const BASE='https://allegro-autoresponder.favour-biuro.workers.dev/integrations/allegro/offers-v1';
 const errors={unauthorized:'Połącz MSH w ustawieniach aplikacji.',invalid_account:'Nieprawidłowe konto.',account_not_connected:'To konto nie jest połączone.',reauthorization_required:'Połącz ponownie konto Allegro.',scope_or_account_access_denied:'Brak uprawnienia Allegro do tego odczytu. Wymagana kontrola zgód konta.',seller_identity_mismatch:'Zapisane połączenie wskazuje inne konto Allegro — odczyt zatrzymany.',allegro_rate_limit:'Allegro ograniczyło odczyt. Spróbuj ponownie później.',offers_unavailable:'Nie udało się odczytać ofert.',incomplete_inventory:'Niepełna lista ofert. Pobierz ją ponownie.',read_only_release:'Ten etap przygotowuje podgląd zmian.'};
 const safeImage=url=>{try{const u=new URL(url);return u.protocol==='https:'&&/(^|\.)allegroimg\.com$/.test(u.hostname)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
 async function request(path,key,signal){
  if(!key)throw Error(errors.unauthorized);
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),30000),abort=()=>c.abort();if(signal?.aborted)c.abort();signal?.addEventListener('abort',abort,{once:true});
  try{const r=await root.fetch(BASE+path,{headers:{'x-api-key':key},cache:'no-store',signal:c.signal});let d;try{d=await r.json();}catch{throw Error('Moduł ofert nie jest jeszcze dostępny na serwerze.');}
   if(!r.ok||!d.ok)throw Error(errors[d.error]||'Błąd odczytu ofert ('+r.status+').');return d;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
 function download(plan){const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='MSH-plan-ofert-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
 function Panel({keyProvider}){
  const R=root.React,h=R.createElement,C=root.MSHOfferCore;
  const [accounts,setAccounts]=R.useState([]),[source,setSource]=R.useState('arlis_pl'),[target,setTarget]=R.useState('favo5'),[inventory,setInventory]=R.useState({}),[details,setDetails]=R.useState({}),[selected,setSelected]=R.useState([]),[query,setQuery]=R.useState('PCV'),[status,setStatus]=R.useState('ALL'),[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState('Pobierz listę podłączonych kont.'),[manual,setManual]=R.useState({}),[confirmed,setConfirmed]=R.useState({}),[fields,setFields]=R.useState(['images','description']),[plan,setPlan]=R.useState(null),[capabilities,setCapabilities]=R.useState(null),[preview,setPreview]=R.useState(null);
  const controller=R.useRef(null);
  R.useEffect(()=>()=>controller.current?.abort(),[]);
  const input={background:'#17232c',color:'#e4f0e9',border:'1px solid #47705c',padding:9,borderRadius:6,maxWidth:'100%',boxSizing:'border-box'},button={...input,cursor:'pointer'},box={padding:12,border:'1px solid #365543',borderRadius:8,margin:'12px 0',overflowWrap:'anywhere'};
  const api=(p)=>request(p,keyProvider(),controller.current?.signal);
  async function run(fn){if(busy)return;setBusy(true);controller.current=new AbortController();try{await fn();}catch(e){setMessage(e.name==='AbortError'?'Odczyt przerwany.':e.message);}finally{setBusy(false);}}
  function reset(){setPlan(null);setManual({});setConfirmed({});setPreview(null);}
  async function connect(){const d=await api('/accounts');setAccounts(d.accounts);setMessage('Podłączone konta: '+d.accounts.length+'. Dane dostępowe pozostają na serwerze tego modułu.');}
  async function load(account){
   const offers=[],seen=new Set();let offset=0,total=null;
   for(let page=0;page<1000;page++){
    setMessage('Pobieram '+account+': '+offers.length+' ofert…');
    const d=await api('?'+new URLSearchParams({account,offset:String(offset),limit:'100',status}));
    if(d.seller?.account!==account||d.seller?.verified!==true||d.offset!==offset)throw Error('Nie można potwierdzić konta odpowiedzi.');
    if(total!==null&&total!==d.total)throw Error('Lista zmieniła się podczas pobierania. Pobierz ją ponownie.');total=d.total;
    for(const o of d.offers){if(seen.has(o.id))throw Error('Powtórzona oferta podczas pobierania. Pobierz listę ponownie.');seen.add(o.id);offers.push(o);}
    if(d.nextOffset===null){if(offers.length!==total)throw Error('Niepełny odczyt listy.');setInventory(prev=>({...prev,[account]:{offers,status,checkedAt:d.checkedAt,complete:true}}));setDetails({});reset();setMessage(account+': pobrano '+offers.length+' ofert.');return;}
    if(!Number.isInteger(d.nextOffset)||d.nextOffset<=offset)throw Error('Nieprawidłowa kolejna strona.');offset=d.nextOffset;
   }throw Error('Lista jest zbyt duża. Wybierz pojedynczy status.');
  }
  const sourceList=inventory[source]?.offers||[],targetList=inventory[target]?.offers||[];
  const visible=sourceList.filter(o=>(o.title+' '+o.sku+' '+o.id).toLocaleLowerCase('pl').includes(query.toLocaleLowerCase('pl')));
  const chosen=sourceList.filter(o=>selected.includes(o.id));
  async function readDetails(account,ids){const result=[];for(let i=0;i<ids.length;i++){
   setMessage('Szczegóły '+account+': '+(i+1)+'/'+ids.length+'…');
   const d=await api('/detail?'+new URLSearchParams({account,id:ids[i]}));if(d.seller?.account!==account||String(d.offer?.id)!==ids[i])throw Error('Nieprawidłowa tożsamość oferty.');result.push(C.normalize(d.offer,account));
  }return result;}
  async function compare(){
   if(source===target||!chosen.length)throw Error('Wybierz różne konta i zaznacz oferty źródłowe.');
   if(inventory[source]?.status!=='ALL'||inventory[target]?.status!=='ALL')throw Error('Do dopasowania pobierz oba konta ze statusem Wszystkie.');
   if(chosen.length>50||targetList.length>1000)throw Error('Wybierz do 50 ofert źródłowych; porównanie do 1000 ofert docelowych.');
   const src=await readDetails(source,chosen.map(o=>o.id)),dst=await readDetails(target,targetList.map(o=>o.id));
   setDetails({source,target,src,dst});reset();setMessage('Porównano '+src.length+' ofert z '+dst.length+' ofertami '+target+'.');
  }
  const current=details.source===source&&details.target===target;
  const rows=current?C.matchOffers(details.src,details.dst,manual).map(r=>r.method==='manual'&&r.state==='review'&&r.target&&confirmed[C.identity(r.source)]?{...r,state:'matched'}:r):[];
  const labels={images:'Zdjęcia i kolejność',description:'Opis i układ modułów',title:'Tytuł',parameters:'Parametry',ean:'EAN / produkt',price:'Cena',stock:'Ilość',producer:'Producent',safety:'Bezpieczeństwo'};
  function selectAll(){setSelected(visible.map(o=>o.id));setDetails({});setPlan(null);}
  function renderOffer(o){return h('div',{style:box},h('strong',null,o.account+' · '+o.id+' · '+o.title),h('p',null,'SKU: '+(o.sku||'brak')+' · '+o.status),h('div',{style:{display:'flex',gap:8,overflowX:'auto'}},o.images.map((url,i)=>h('div',{key:i},h('small',null,String(i+1)),safeImage(url)?h('img',{src:safeImage(url),alt:'Zdjęcie '+(i+1),loading:'lazy',referrerPolicy:'no-referrer',style:{height:110,width:110,objectFit:'contain'}}):h('span',null,'Obraz spoza dozwolonej galerii')))),h('details',null,h('summary',null,'Moduły opisu: '+(o.description.sections||[]).length),h('pre',{style:{whiteSpace:'pre-wrap',fontSize:12}},JSON.stringify(o.description,null,2))));}
  return h('section',{'aria-label':'Oferty Allegro — porównanie',style:{...box,color:'#dbe9df'}},h('h2',null,'Oferty Allegro'),h('p',null,'Wybierz konta, pobierz aktualne oferty i przygotuj podgląd synchronizacji.'),
   h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},h('button',{style:button,disabled:busy,onClick:()=>run(connect)},'Sprawdź połączone konta'),busy&&h('button',{style:button,onClick:()=>controller.current?.abort()},'Przerwij odczyt')),
   h('p',{role:'status','aria-live':'polite'},message),
   h('div',{style:{display:'flex',gap:12,flexWrap:'wrap'}},[['Źródło',source,v=>{setSource(v);setSelected([]);setDetails({});setCapabilities(null);reset();}],['Cel',target,v=>{setTarget(v);setDetails({});setCapabilities(null);reset();}]].map(([label,value,setter])=>h('label',{key:label},label+' ',h('select',{'aria-label':label+' ofert',style:input,value,disabled:busy,onChange:e=>setter(e.target.value)},[...new Set([source,target,...accounts.map(a=>a.account)])].map(a=>h('option',{key:a,value:a},a+(accounts.find(x=>x.account===a)?' · '+accounts.find(x=>x.account===a).company:'')))))),
    h('label',null,'Status ',h('select',{'aria-label':'Status ofert',style:input,value:status,disabled:busy,onChange:e=>setStatus(e.target.value)},[['ALL','Wszystkie'],['ACTIVE','Aktywne'],['INACTIVE','Szkice'],['ACTIVATING','W aktywacji'],['ENDED','Zakończone']].map(([value,label])=>h('option',{value,key:value},label))))),
   h('div',{style:{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}},[source,target].filter((v,i,a)=>a.indexOf(v)===i).map(account=>h('button',{key:account,style:button,disabled:busy,onClick:()=>run(()=>load(account))},'Pobierz '+account)),h('button',{style:button,disabled:busy,onClick:()=>run(async()=>{const d=await api('/capabilities?account='+encodeURIComponent(source));setCapabilities(d);setMessage('Sprawdzono odczyt konta '+source+'.');})},'Sprawdź uprawnienia odczytu')),
   capabilities&&h('p',null,'Konto: '+capabilities.seller.account+' · odczyt ofert: tak · ustawienia: '+(capabilities.capabilities.settingsRead?'tak':'brak')+' · zapis: jeszcze niepotwierdzony'),
   h('p',null,[source,target].map(a=>{const s=inventory[a];return a+': '+(s?s.offers.length+' ofert ('+s.status+'), '+s.checkedAt:'jeszcze nie pobrano');}).join(' | ')),
   h('label',null,'Szukaj w źródle ',h('input',{'aria-label':'Filtr ofert źródłowych',style:input,value:query,onChange:e=>setQuery(e.target.value),placeholder:'PCV, miękkie szkło, zoologiczny…'})),
   h('div',{style:{marginTop:10}},h('button',{style:button,disabled:busy||!visible.length,onClick:selectAll},'Zaznacz widoczne ('+visible.length+')'),h('button',{style:button,disabled:busy,onClick:()=>{setSelected([]);setDetails({});setPlan(null);}},'Odznacz')),
   h('div',{style:{maxHeight:320,overflowY:'auto'}},visible.map(o=>h('label',{key:o.id,style:{display:'block',padding:8,borderBottom:'1px solid #304537'}},h('input',{type:'checkbox',checked:selected.includes(o.id),disabled:busy,onChange:e=>{setSelected(p=>e.target.checked?[...p,o.id]:p.filter(id=>id!==o.id));setDetails({});setPlan(null);}}),' '+o.id+' · '+o.title+' · '+o.status+' · SKU '+(o.sku||'brak')))),
   h('button',{style:{...button,marginTop:10},disabled:busy||!chosen.length||!inventory[target]?.complete||source===target,onClick:()=>run(compare)},'Porównaj zaznaczone ('+chosen.length+')'),
   rows.length>0&&h('div',null,h('h3',null,'Dopasowanie ofert'),rows.map(r=>h('div',{key:C.identity(r.source),style:box},h('strong',null,r.source.id+' · '+r.source.title),h('p',null,r.reason),h('label',null,'Oferta docelowa ',h('select',{style:{...input,width:'100%'},'aria-label':'Dopasowanie '+r.source.id,value:r.target?C.identity(r.target):'',disabled:busy,onChange:e=>{setManual(p=>({...p,[C.identity(r.source)]:e.target.value}));setConfirmed(p=>({...p,[C.identity(r.source)]:false}));setPlan(null);}},h('option',{value:''},'Wybierz lub pozostaw bez dopasowania'),details.dst.map(t=>h('option',{key:t.id,value:C.identity(t)},t.id+' · '+t.title+' · '+t.status)))),r.method==='manual'&&r.target&&h('label',{style:{display:'block',padding:8}},h('input',{type:'checkbox',checked:!!confirmed[C.identity(r.source)],onChange:e=>{setConfirmed(p=>({...p,[C.identity(r.source)]:e.target.checked}));setPlan(null);}}),' Potwierdzam zgodność wariantu i składu produktu'),r.target&&h('button',{style:button,onClick:()=>setPreview({source:r.source,target:r.target})},'Podgląd źródło / cel'))),
    h('h3',null,'Elementy do porównania'),h('div',{style:{display:'flex',gap:12,flexWrap:'wrap'}},C.allowed.map(f=>h('label',{key:f},h('input',{type:'checkbox',checked:fields.includes(f),onChange:e=>{setFields(p=>e.target.checked?[...p,f]:p.filter(k=>k!==f));setPlan(null);}}),' '+labels[f]))),
    h('p',null,'Dostawy, zwroty, reklamacje i ustawienia sprzedawcy są zachowywane z konta docelowego.'),h('button',{style:button,disabled:busy||!fields.length,onClick:()=>{setPlan(C.preparePlan(rows,fields));setMessage('Przygotowano lokalny podgląd. Nie zmieniono ofert Allegro.');}},'Przygotuj podgląd zmian')),
   preview&&h('div',{style:box},h('button',{style:button,onClick:()=>setPreview(null)},'Zamknij podgląd'),renderOffer(preview.source),renderOffer(preview.target)),
   plan&&h('div',{style:box},h('h3',null,'Plan synchronizacji '+source+' → '+target),h('p',null,'Proponowane aktualizacje: '+plan.operations.filter(o=>o.state==='proposed').length+' · bez zmian: '+plan.operations.filter(o=>o.state==='unchanged').length+' · do wyjaśnienia: '+plan.blocked.length),h('p',null,'Podgląd nie wykonuje zmian. Zapis będzie dostępny po wdrożeniu zatwierdzania i kopii wersji na serwerze.'),plan.operations.map(o=>h('details',{key:o.target.id},h('summary',null,o.source.id+' → '+o.target.id+' · '+(o.changes.map(c=>labels[c.field]).join(', ')||'Bez różnic')),h('pre',{style:{whiteSpace:'pre-wrap',fontSize:12}},JSON.stringify(o.changes,null,2)))),h('button',{style:button,onClick:()=>download(plan)},'Pobierz plan JSON')));
 }
 root.MSHOffers={Panel,request,safeImage};
})(window);
