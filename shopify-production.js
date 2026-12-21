(function(root){
  'use strict';
  const stores=Object.freeze({
    arlis:{label:'ARLIS',domain:'ryzndf-kr.myshopify.com',admin:'ryzndf-kr',firma:'AR'},
    albama:{label:'ALBAMA',domain:'jsxh4r-00.myshopify.com',admin:'jsxh4r-00',firma:'AL'},
    oktomo:{label:'OKTOMO',domain:'3vbipt-6t.myshopify.com',admin:'3vbipt-6t',firma:'F'},
    everis:{label:'EVERIS',domain:'ut0xgk-5n.myshopify.com',admin:'ut0xgk-5n',firma:'E'}
  });
  const colors=['Biały','Czarny','Antracyt','Brąz','Złoty Dąb','Winchester','Orzech','Ciemny Dąb','Mahoń','Turner Oak'];
  const folded=v=>String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
  function numeric(v){const s=String(v??'').trim().replace(',','.');return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)&&Number(s)>0?String(Number(s)):'';}
  const matchColor=(v,list)=>list.find(c=>folded(c)===folded(v))||'';
  // Only complete mosquito screens are candidates; loose mesh, repair kits and PC mats are excluded.
  function isMosquito(item){const name=folded(item.title);return /moskitier/.test(name)&&!/(?:siatka do|siatka na|napraw|zestaw napraw|uszczelk|naroznik|profil do)/.test(name);}
  function buildForm(store,o){
    const cfg=stores[store];
    if(!cfg||o?.source!=='shopify'||o.shop!==cfg.domain||!/^\d+$/.test(String(o.id)))throw new Error('Nieprawidłowy sklep lub zamówienie.');
    if(o.cancelled)throw new Error('Zamówienie jest anulowane.');
    const items=(o.items||[]).filter(isMosquito);
    if(!items.length)throw new Error('To zamówienie nie zawiera moskitiery do produkcji.');
    const warnings=[];
    const pozycje=items.map((item,index)=>{
      const p=item.properties||{},isDrzwi=/drzwi/.test(folded(item.title));
      const note=Object.entries(p).map(([k,v])=>k+': '+v).join('; ');
      if(isDrzwi)warnings.push('Pozycja '+(index+1)+': sprawdź stronę zawiasów i wyposażenie drzwi.');
      return {szerokosc:numeric(p['Szerokość światła (cm)']),wysokosc:numeric(p['Wysokość światła (cm)']),
        glebokosc:isDrzwi?'':numeric(p['Felc C (mm)']),kolorRamki:matchColor(p['Kolor ramki'],colors),
        kolorSiatki:matchColor(p['Kolor siatki'],['Czarna','Szara']),ilosc:Number(item.quantity),isDrzwi,
        poprzeczka:/^(tak|yes|true|1)$/.test(folded(p['Poprzeczka'])),
        sourceSkokBlaszki:numeric(p['Skok blaszki (mm)']),shopifyItemId:String(item.id||''),
        ...(isDrzwi?{szer2:'',wys2:'',zawias:'',samodomykajacyL:0,samodomykajacyP:0}:{}),uwagi:note};
    });
    const s=o.shipping||{},source={store,id:String(o.id),number:String(o.number||o.id),itemIds:items.map(i=>String(i.id||''))};
    return {firma:cfg.firma,data:String(o.createdAt||new Date().toISOString()).slice(0,10),
      klientImie:s.name||'',klientUlica:[s.address1,s.address2].filter(Boolean).join(', '),klientKod:s.postcode||'',
      klientMiasto:s.city||'',telefon:s.phone||'',email:o.email||'',shopifySource:source,pozycje,
      uwagi:['Sklep '+cfg.label+' · '+source.number,'Status przy imporcie: '+o.financialStatus,
        ...items.map(i=>i.title+' — '+Object.entries(i.properties||{}).map(([k,v])=>k+': '+v).join('; ')),...warnings].join('\n')};
  }
  function validate(form){
    if(!form.shopifySource)return [];
    const errors=[];
    if(!form.klientImie?.trim())errors.push('Dane klienta');
    (form.pozycje||[]).forEach((p,i)=>{
      const missing=[];
      if(!numeric(p.szerokosc))missing.push('szerokość w cm');
      if(!numeric(p.wysokosc))missing.push('wysokość w cm');
      if(!p.isDrzwi&&!numeric(p.glebokosc))missing.push('felc C w mm');
      if(!colors.includes(p.kolorRamki))missing.push('kolor ramki');
      if(!['Czarna','Szara'].includes(p.kolorSiatki))missing.push('kolor siatki');
      if(!Number.isInteger(Number(p.ilosc))||Number(p.ilosc)<1)missing.push('liczba sztuk');
      if(p.isDrzwi&&!['L','P'].includes(p.zawias))missing.push('strona zawiasów');
      if(missing.length)errors.push('Pozycja '+(i+1)+': '+missing.join(', '));
    });
    if(!form.pozycje?.length)errors.push('Pozycje moskitier');
    return errors;
  }
  function linked(orders,source){return (orders||[]).filter(o=>o.shopifySource?.store===source.store&&String(o.shopifySource?.id)===String(source.id));}
  root.MosquitoShopify={stores,isMosquito,numeric,buildForm,validate,linked};
  // Shared PC mat accounting and parcel suggestions use actual units, not purchased set count.
  function matUnits(item){
    const title=folded(item.title||item.nazwa||item.name||item.offer?.name||'');
    const variant=folded(item.properties?.Zestaw||item.variantTitle||item.variant_title||'');
    const selected=variant||title;
    if(!/\bmat(?:a|y|e|)\b|podkladk/.test(title))return {small:0,large:0,unknown:0,isMat:false};
    const pc=/poliwegl|polycarb|policarbon|\bpc\b/.test(title);
    const knownDimensions=/(?:125\s*[x×*]\s*(?:102|100|205)|(?:102|100|205)\s*[x×*]\s*125)/.test(title);
    if(!pc&&(/wanny|wanna|prysznic|lazienk|piank|masaz|silikon|gumow|filcow/.test(title)||!knownDimensions&&!/ochronn.*(?:fotel|krzesl|podlog)|(?:fotel|krzesl|podlog).*ochronn/.test(title)))return {small:0,large:0,unknown:0,isMat:false};
    const qty=Number(item.quantity??item.ilosc??1);
    if(!Number.isInteger(qty)||qty<=0)return {small:0,large:0,unknown:1,isMat:true};
    // Allegro product bundles keep a singular offer name and quantity=number of sets.
    // Composition verified in ARLIS order details on 2026-11-21; never infer from price.
    const smallBundleUnits={'19083863587':2,'19083863585':3,'19083863586':4};
    const bundleUnits=smallBundleUnits[String(item.offerId??item.offer?.id??'')];
    if(bundleUnits)return {small:bundleUnits*qty,large:0,unknown:0,isMat:true};
    const parse=n=>{
      // Recognize an explicit composition, not a list of alternative sizes.
      const dimS='(?:125\\s*[x×*]\\s*(?:102|100)|(?:102|100)\\s*[x×*]\\s*125)',dimL='(?:205\\s*[x×*]\\s*125|125\\s*[x×*]\\s*205)';
      const atom='(?:'+dimS+'|'+dimL+'|\\bss\\b|\\bbs\\b)(?:\\s*cm\\b)?';
      const chains=[...n.matchAll(new RegExp('(?<![\\d\\w])'+atom+'(?:\\s*\\+\\s*'+atom+')+(?![\\d\\w])','g'))];
      if(chains.length){
        if(chains.length!==1||/\b(?:lub|albo)\b/.test(n))return null;
        const parts=chains[0][0].split('+'),small=parts.filter(p=>new RegExp(dimS+'|\\bss\\b').test(p)).length;
        const remaining=n.replace(chains[0][0],' ');
        if(/\b\d+\s*(?:szt\b|x\b|maty\b)/.test(remaining))return null;
        return {small,large:parts.length-small};
      }
      const countText=n.replace(/(?<!\d)(?:125\s*[x×*]\s*(?:102|100|205)|(?:102|100|205)\s*[x×*]\s*125)(?!\d)/g,' ').replace(/\bcm\b/g,' ');
      const count=word=>{const a=countText.match(new RegExp('(\\d+)\\s*(?:x\\s*)?(?:szt\\.?\\s*)?'+word)),b=countText.match(new RegExp(word+'\\s*(?:x\\s*)?(\\d+)\\s*(?:szt|mat)'));return a?Number(a[1]):b?Number(b[1]):0};
      const small=count('mal(?:e|a|ych)'),large=count('duz(?:e|a|ych)');
      if(small||large)return {small,large};
      if(/\bmix\b|mala\s*(?:i|\+)\s*duza|duza\s*(?:i|\+)\s*mala/.test(n))return {small:1,large:1};
      const dims=n.replace(/[×*]/g,'x').replace(/\s/g,'');
      const hasSmall=/(?:125x102|102x125|125x100|100x125)/.test(dims)||/\bmal(?:a|e|ych)\b/.test(n);
      const hasLarge=/(?:205x125|125x205)/.test(dims)||/\bduz(?:a|e|ych)\b/.test(n);
      if(hasSmall&&hasLarge){
        const dimS='(?:125\\s*[x×*]\\s*(?:102|100)|(?:102|100)\\s*[x×*]\\s*125)',dimL='(?:205\\s*[x×*]\\s*125|125\\s*[x×*]\\s*205)';
        const pair=new RegExp('(?:'+dimS+'\\s*(?:cm\\s*)?\\+\\s*'+dimL+'|'+dimL+'\\s*(?:cm\\s*)?\\+\\s*'+dimS+')');
        if(/\bzestaw\b/.test(n)&&pair.test(n)&&! /\d+\s*(?:szt\b|x\s*$|maty\b)/.test(countText))return {small:1,large:1};
        return null;
      }
      const bundle=countText.match(/\b(\d+)\s*(?:szt\.?|mat(?:y|a)?\b)|\b(\d+)\s*x(?!\d)/),units=bundle?Number(bundle[1]||bundle[2]):1;
      return hasSmall?{small:units,large:0}:hasLarge?{small:0,large:units}:null;
    };
    const parsed=parse(selected)||(!variant?null:parse(title));
    if(!parsed||parsed.small+parsed.large<1||parsed.small+parsed.large>100)return {small:0,large:0,unknown:qty,isMat:true};
    return {small:parsed.small*qty,large:parsed.large*qty,unknown:0,isMat:true};
  }
  function moneyCents(value){
    if(value===null||value===undefined||value==='')return null;
    const match=String(value).trim().replace(',','.').match(/^(\d+)(?:\.(\d{1,2}))?$/);
    if(!match)return null;
    const cents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
    return Number.isSafeInteger(cents)?cents:null;
  }
  function lineRevenue(item){
    const total=moneyCents(item.lineGross??item.wartoscBrutto);
    if(total!==null)return total;
    const unit=moneyCents(item.unitPrice??item.cenaBrutto??item.price?.amount),qty=Number(item.quantity??item.ilosc??1);
    return unit!==null&&Number.isInteger(qty)&&qty>0?unit*qty:null;
  }
  function matStatistics(allegro,shopify,year,month,manual=[]){
    const groups=Object.fromEntries(['favour','arlis','albama','everis','shared'].map(k=>[k,{small:0,large:0,orders:0,unknown:0,allegro:0,shopify:0,manual:0,revenue:{},unpricedLines:0,unknownDetails:[]}])) ;
    const account={favo5:'favour',staroleska_pl:'favour',sinlook_pl:'favour',arlis_pl:'arlis',arlis:'arlis',albama_eu:'albama',pedroshop_pl_365:'albama',everis_pl:'everis'};
    const byStore={arlis:'arlis',oktomo:'favour',albama:'albama',everis:'everis'},seen=new Set();
    function add(key,group,date,items,cancelled,channel,currency,goodsTotal,number){
      if(!group||seen.has(key)||cancelled)return;seen.add(key);
      const d=new Date(date);if(d.getFullYear()!==year||d.getMonth()+1!==month)return;
      const counts=items.map(matUnits),g=groups[group];if(!counts.some(x=>x.isMat))return;
      g.orders++;g[channel]++;
      for(let i=0;i<counts.length;i++){const c=counts[i];g.small+=c.small;g.large+=c.large;g.unknown+=c.unknown;if(c.unknown)g.unknownDetails.push({number,title:items[i].title||items[i].nazwa||items[i].name||'',quantity:c.unknown});}
      const matItems=items.filter((_,i)=>counts[i].isMat),totals=matItems.map(lineRevenue);
      // Allegro totalAmount is the sum of goods only in our importer; never use a Shopify order total (it can include delivery).
      const fallback=channel==='allegro'&&counts.every(c=>c.isMat)&&totals.some(n=>n===null)?moneyCents(goodsTotal):null;
      if(fallback!==null){g.revenue[currency]=(g.revenue[currency]||0)+fallback;return;}
      for(let i=0;i<totals.length;i++){
        if(totals[i]===null){g.unpricedLines++;continue;}
        const cur=matItems[i].currency||matItems[i].waluta||currency;
        if(!cur){g.unpricedLines++;continue;}
        g.revenue[cur]=(g.revenue[cur]||0)+totals[i];
      }
    }
    for(const imp of allegro||[]){if(imp._isManual||String(imp.allegroOrderId||'').startsWith('manual_'))continue;
      const items=imp.pozycje?.length?imp.pozycje.map(p=>({...p,title:p.nazwa||p.name||p.title||(imp.pozycje.length===1?imp.offerNames:'')})):[{title:imp.offerNames||'',quantity:1}];
      add('allegro:'+imp.kontoId+':'+imp.allegroOrderId,account[imp.kontoId],imp.boughtAt,items,/CANCEL|ANUL/i.test(imp.fulfillmentStatus||'')||imp.status==='CANCELLED','allegro',imp.kwotaWaluta||'PLN',imp.kwotaBrutto??imp.totalAmount,imp.allegroOrderId);
    }
    for(const r of shopify||[]){const o=r.order,store=Object.keys(stores).find(k=>stores[k].domain===o?.shop);if(!store)continue;
      add('shopify:'+store+':'+o.id,byStore[store],o.createdAt,o.items||[],o.cancelled||o.financialStatus==='refunded','shopify',o.currency,null,o.number);
    }
    const manualGroups={F:'favour',AR:'arlis',AL:'albama',E:'everis',F_AR:'shared'};
    for(const e of manual){
      const group=manualGroups[e.firma],key='manual:'+e.id;
      if(!group||e.cancelled||seen.has(key)||e.period!==year+'-'+String(month).padStart(2,'0'))continue;
      seen.add(key);const g=groups[group];g.small+=Number(e.small)||0;g.large+=Number(e.large)||0;g.manual++;if(!e.legacy)g.orders++;
      const cents=moneyCents(e.gross);if(cents===null)g.unpricedLines++;else g.revenue[e.currency||'PLN']=(g.revenue[e.currency||'PLN']||0)+cents;
    }
    return groups;
  }
  function convertMatRevenue(totals,table){
    let cents=0;const foreign=[],missing=[];
    for(const [currency,amount] of Object.entries(totals||{})){
      if(currency==='PLN'){cents+=amount;continue;}
      foreign.push([currency,amount]);const rate=Number(table?.rates?.[currency]);
      if(Number.isFinite(rate)&&rate>0)cents+=Math.round(amount*rate);else missing.push(currency);
    }
    return {cents,foreign,missing};
  }
  function formatMatRevenue(totals,table){
    if(!Object.keys(totals||{}).length)return '—';
    const a=convertMatRevenue(totals,table),fmt=(c,cur)=>(c/100).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+cur;
    return fmt(a.cents,'PLN')+(a.foreign.length?' ('+a.foreign.map(([cur,c])=>fmt(c,cur)).join(' + ')+')':'')+(a.missing.length?' — suma częściowa, brak kursu '+a.missing.join(', '):'');
  }
  function MatSalesPanel(props){
    const h=root.React.createElement,g=props.groups,amounts=totals=>formatMatRevenue(totals,props.nbpRateTable);
    const cardStyle={background:'#0a1a12',border:'1px solid #28583e',borderRadius:8,padding:'14px 16px',marginBottom:12};
    function card(label,rows,extras=false){
      const small=rows.reduce((n,r)=>n+r.small,0),large=rows.reduce((n,r)=>n+r.large,0),unknown=rows.reduce((n,r)=>n+r.unknown,0),missing=rows.reduce((n,r)=>n+r.unpricedLines,0),revenue={};
      rows.forEach(r=>Object.entries(r.revenue).forEach(([cur,cents])=>revenue[cur]=(revenue[cur]||0)+cents));
      return h('section',{style:cardStyle,key:label},h('h3',{style:{margin:'0 0 12px',fontSize:16,color:'#9ce0b4'}},label),
        h('div',null,'Małe: ',h('strong',null,small),' szt. · Duże: ',h('strong',null,large),' szt.'),
        h('div',{style:{marginTop:9,fontSize:17,color:'#d3f3db'}},'Wartość mat: ',h('strong',null,amounts(revenue))),
        h('div',{style:{fontSize:11,color:'#7fa58d',marginTop:5}},'Faktyczna wartość pozycji po rabatach, bez dostawy. ',rows.reduce((n,r)=>n+r.orders,0),' zamówień.'),
        Object.keys(revenue).some(c=>c!=='PLN')&&h('div',{style:{fontSize:11,color:'#7fa58d',marginTop:5}},props.nbpRateTable?.date?'Przeliczenie wg tabeli A NBP z '+props.nbpRateTable.date+' (kurs średni, nie księgowy kurs dzienny).':'Brak aktualnej tabeli kursów NBP; kwoty walutowe pozostają w nawiasie.'),
        missing>0&&h('p',{style:{color:'#ffd189',fontSize:12}},'Brak ceny dla '+missing+' pozycji. Powyższa wartość jest niepełna — uzupełnij ręczny wpis lub odśwież dane źródłowe.'),
        unknown>0&&h('details',null,h('summary',{style:{color:'#ffd189'}},'Do sprawdzenia rozmiar/zestaw: '+unknown+' kupionych pozycji'),...rows.flatMap(r=>r.unknownDetails).map((d,i)=>h('div',{key:i,style:{fontSize:12,marginTop:6}},d.number+' · '+d.quantity+' × '+d.title))),
        rows.length>1&&h('div',{style:{fontSize:12,color:'#8cb69c',marginTop:12}},'Favour / OKTOMO: '+g.favour.small+' małe, '+g.favour.large+' duże · '+amounts(g.favour.revenue),h('br'),'ARLIS: '+g.arlis.small+' małe, '+g.arlis.large+' duże · '+amounts(g.arlis.revenue)),
        rows.some(r=>r.manual)&&h('p',{style:{color:'#b8d8c3',fontSize:12}},'W sumie uwzględniono wpisy ręczne.'+(rows.includes(g.shared)&&g.shared.manual?' Starsza wspólna korekta Favour + ARLIS: '+g.shared.small+' małych / '+g.shared.large+' dużych.':''))
      );
    }
    return h('div',null,h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}},h('strong',null,'Maty PC — rozliczenia firm'),h('button',{className:'btn',onClick:props.onRefresh,disabled:props.loading},props.loading?'Pobieram…':'Odśwież ceny i sztuki')),
      props.error&&h('p',{style:{color:'#ffd189',fontSize:12}},props.error),
      card('Favour + ARLIS',[g.favour,g.arlis,g.shared]),
      card('ALBAMA — osobne rozliczenie',[g.albama]),card('EVERIS — osobne rozliczenie',[g.everis]),
      h(root.MosquitoShopify.ManualMatSales,{...props,groups:undefined}));
  }
  function parcelPlan(order){
    const mats=(order.items||[]).map(matUnits),mosquito=(order.items||[]).filter(isMosquito),nonMats=(order.items||[]).filter((item,i)=>!mats[i].isMat&&!isMosquito(item));
    if(nonMats.length||mosquito.length&&mats.some(m=>m.isMat))return {parcels:[],note:'Zamówienie mieszane — dobierz kartony ręcznie.'};
    if(mats.some(m=>m.isMat)){
      if(mats.some(m=>m.unknown))return {parcels:[],note:'Nie rozpoznano jednoznacznie rozmiaru lub zestawu mat.'};
      const small=mats.reduce((a,c)=>a+c.small,0),large=mats.reduce((a,c)=>a+c.large,0),width=10*(large+Math.ceil(small/2));
      return {parcels:[{waga:small*2+large*3,sizeX:large?130:105,sizeY:width,sizeZ:10}],note:'Propozycja: dwie małe maty na jeden przekrój 10×10 cm. Sprawdź rzeczywiste pakowanie i wagę.'};
    }
    if(!mosquito.length)return {parcels:[],note:'Dobierz kartony i wagę ręcznie.'};
    const quantities=mosquito.reduce((a,i)=>a+Number(i.quantity||0),0);
    let longest=0;for(const item of mosquito){const p=item.properties||{},w=Number(numeric(p['Szerokość światła (cm)'])),h=Number(numeric(p['Wysokość światła (cm)']));if(!w||!h)return {parcels:[],note:'Uzupełnij wymiary moskitier przed doborem kartonu.'};longest=Math.max(longest,w+4,h+4);}
    const length=[100,130,150,180,200].find(v=>v>=longest);
    if(!length)return {parcels:[],note:'Potrzebny karton ponad 200 cm — sprawdź warunki DPD i nadaj ręcznie.'};
    const parcels=[];for(let left=quantities;left>0;left-=6)parcels.push({waga:Math.min(left,6)*2,sizeX:length,sizeY:15,sizeZ:10});
    return {parcels,note:'Propozycja do sprawdzenia: do 6 moskitier w kartonie, 2 kg/szt., przekrój 10×15 cm. Długość zakłada +4 cm do wymiaru światła; sprawdź długość spakowanych profili.'};
  }
  Object.assign(root.MosquitoShopify,{matUnits,matStatistics,parcelPlan,moneyCents,lineRevenue,convertMatRevenue,formatMatRevenue,MatSalesPanel});

})(typeof window==='object'?window:globalThis);

(function(root){
 const api=root.MosquitoShopify;
 function manualWithLegacy(entries,year,month,small,large){
  const id='legacy_'+year+'_'+month;
  return entries.some(e=>e.id===id)||!(small||large)?entries:[...entries,{id,period:year+'-'+String(month).padStart(2,'0'),firma:'F_AR',small,large,gross:null,currency:'PLN',legacy:true,note:'Dotychczasowe ręczne wpisy'}];
 }
 function ManualMatSales(p){
  const R=root.React,h=R.createElement,[entries,setEntries]=R.useState([]),[revision,setRevision]=R.useState(null),[ready,setReady]=R.useState(false),[error,setError]=R.useState(''),[busy,setBusy]=R.useState(false),[form,setForm]=R.useState(null);
  const period=p.year+'-'+String(p.month).padStart(2,'0'),effective=manualWithLegacy(entries,p.year,p.month,p.smallExtra,p.largeExtra),labels={F:'Favour / OKTOMO',AR:'ARLIS',AL:'ALBAMA',E:'EVERIS',F_AR:'Favour + ARLIS — stare wpisy'};
  const headers={'x-api-key':p.apiKey,'Content-Type':'application/json'},url=p.apiUrl+'/stats/mats/manual';
  async function load(){setReady(false);setError('');try{const r=await fetch(url,{headers,cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Nie udało się odczytać wpisów ręcznych.');setEntries(d.entries);setRevision(d.revision);p.onManualChange(d.entries);setReady(true);}catch(e){setError(e.message);}}
  R.useEffect(()=>{load();},[period]);
  async function save(entry){
   setBusy(true);setError('');try{
    const r=await fetch(url,{method:'POST',headers,body:JSON.stringify({entry,revision})}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Nie udało się zapisać wpisu.');
    setEntries(d.entries);setRevision(d.revision);p.onManualChange(d.entries);setForm(null);
   }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function field(label,name,type='text',optional=false){return h('label',{style:{display:'grid',gap:4}},label,h('input',{type,value:form[name]??'',min:type==='number'?0:undefined,step:name==='gross'?'0.01':1,required:!optional,onChange:e=>setForm({...form,[name]:e.target.value}),style:{width:'100%',boxSizing:'border-box'}}));}
  const rows=effective.filter(e=>e.period===period);
  return h('section',{style:{border:'1px solid #3b6750',borderRadius:8,padding:14,marginTop:16}},h('strong',null,'Zamówienia mat spoza Allegro i sklepów'),
   h('p',{style:{fontSize:12,color:'#a9c4b3'}},'Wpisy są zapisywane na Twoim serwerze i doliczane do wybranej firmy. Podaj faktyczną wartość samych mat, bez wysyłki. Puste pole ceny oznacza brak danych.'),
   h('button',{className:'btn',disabled:!ready||busy,onClick:()=>setForm({id:crypto.randomUUID(),firma:'F',date:period===new Date().toLocaleDateString('en-CA').slice(0,7)?new Date().toLocaleDateString('en-CA'):period+'-01',period,small:0,large:0,gross:'',currency:'PLN',note:''})},'➕ Dodaj zamówienie ręczne'),
   h('button',{className:'btn',disabled:busy,onClick:load,style:{marginLeft:8}},'Odśwież ręczne wpisy'),
   error&&h('p',{role:'alert',style:{color:'#ffd189'}},error),!ready&&!error&&h('p',null,'Wczytuję ręczne wpisy…'),
   form&&h('form',{onSubmit:e=>{e.preventDefault();save({...form,period:form.legacy?period:form.date.slice(0,7)});},style:{display:'grid',gap:10,marginTop:14}},
    h('strong',null,form.legacy?'Uzupełnij stare wpisy':'Ręczne zamówienie'),
    !form.legacy&&field('Data sprzedaży','date','date'),
    h('label',null,'Firma ',h('select',{value:form.firma,disabled:form.legacy,onChange:e=>setForm({...form,firma:e.target.value})},...Object.entries(labels).filter(([k])=>form.legacy||k!=='F_AR').map(([k,v])=>h('option',{key:k,value:k},v)))),
    field('Małe maty — sztuki','small','number'),field('Duże maty — sztuki','large','number'),field('Wartość mat bez dostawy (opcjonalnie)','gross','number',true),
    h('label',null,'Waluta ',h('select',{value:form.currency,onChange:e=>setForm({...form,currency:e.target.value})},...['PLN','EUR','CZK','HUF'].map(v=>h('option',{key:v,value:v},v)))),
    field('Notatka lub numer zamówienia (opcjonalnie)','note','text',true),h('div',null,h('button',{type:'submit',className:'btn',disabled:busy},busy?'Zapisuję…':'Zapisz wpis'),h('button',{type:'button',className:'btn',disabled:busy,onClick:()=>setForm(null),style:{marginLeft:8}},'Anuluj'))),
   ...rows.map(e=>h('div',{key:e.id,style:{padding:'10px 0',borderBottom:'1px solid #284535',opacity:e.cancelled ? 0.6 : 1}},
    h('div',null,(e.legacy?'Stara korekta — '+period:e.date)+' · '+labels[e.firma]+(e.cancelled?' · WYŁĄCZONY':'')),
    h('div',null,e.small+' małych + '+e.large+' dużych · '+(e.gross===null?'brak ceny':e.gross+' '+e.currency)+(e.note?' · '+e.note:'')),
    h('button',{className:'btn',disabled:!ready||busy,onClick:()=>setForm({...e,gross:e.gross??''})},'Edytuj'),
    h('button',{className:'btn',disabled:!ready||busy,onClick:()=>save({...e,cancelled:!e.cancelled}),style:{marginLeft:8}},e.cancelled?'Przywróć do statystyk':'Wyłącz ze statystyk'))));
 }
 Object.assign(api,{manualWithLegacy,ManualMatSales});
})(typeof window==='object'?window:globalThis);

(function(root){
 const api=root.MosquitoShopify;
 const keys=['purchaseNet','saleNet','quantity','shippingCostNet','shippingPaidNet','packagingNet','commission','goodsVat','feeVat'];
 function smartDpdGross(gross,mode,parcels=1){
  gross=Math.round((gross+Number.EPSILON)*100)/100;
  if(gross<30||!Number.isInteger(parcels)||parcels<1||!['smartStandard','smartDelivery'].includes(mode))return null;
  const rates=mode==='smartDelivery'?[1.79,3.69,5.59,8.99,11.29]:[1.99,3.99,6.09,9.49,11.89];
  const i=gross<45?0:gross<65?1:gross<100?2:gross<150?3:4;
  return rates[i]+(parcels-1)*rates[i===4?3:i];
 }
 function marginResult(f){
  const automatic=/^smart/.test(f.shippingMode||'');
  const n={};for(const k of keys){if(automatic&&k==='shippingCostNet'){n[k]=0;continue;}const s=String(f[k]??'').trim().replace(',','.');if(!/^\d+(?:\.\d{1,4})?$/.test(s))return {valid:false};n[k]=Number(s);}
  if(!Number.isInteger(n.quantity)||n.quantity<1||n.goodsVat>100||n.feeVat>100||!['net','gross','percent'].includes(f.commissionMode)||f.commissionMode==='percent'&&n.commission>100)return {valid:false};
  const goodsNet=n.saleNet*n.quantity,revenueNet=goodsNet+n.shippingPaidNet,gross=revenueNet*(1+n.goodsVat/100);
  const feeNet=f.commissionMode==='net'?n.commission:f.commissionMode==='gross'?n.commission/(1+n.feeVat/100):gross*n.commission/100;
  const shippingGross=automatic?smartDpdGross(goodsNet*(1+n.goodsVat/100),f.shippingMode,Number(f.parcels||1)):null;
  if(automatic&&(shippingGross===null||!Number.isFinite(Number(f.shippingVat))||Number(f.shippingVat)<0||Number(f.shippingVat)>100||n.shippingPaidNet!==0))return {valid:false};
  const shippingNet=automatic?shippingGross/(1+Number(f.shippingVat)/100):n.shippingCostNet;
  const costs=n.purchaseNet*n.quantity+shippingNet+n.packagingNet+feeNet,result=revenueNet-costs;
  return {valid:true,goodsNet,revenueNet,gross,feeNet,costs,result,shippingNet,shippingGross,margin:revenueNet?result/revenueNet*100:null,beforeAds:Math.max(0,result)};
 }
 function MarginCalculator(){
  const R=root.React,h=R.createElement,blank=()=>({id:'',name:'',firma:'AR',purchaseNet:'',saleNet:'',quantity:'1',shippingMode:'manual',parcels:'1',shippingVat:'23',shippingCostNet:'',shippingPaidNet:'0',packagingNet:'0',commissionMode:'net',commission:'',goodsVat:'23',feeVat:'23'});
  const [profiles,setProfiles]=R.useState(()=>{try{return JSON.parse(localStorage.getItem('mat_margin_profiles_v1')||'[]')}catch{return []}}),[f,setF]=R.useState(blank),[message,setMessage]=R.useState('');
  R.useEffect(()=>{const choose=e=>{setF({...blank(),...e.detail});setMessage('Koszt z katalogu wczytany. Ustal cenę sprzedaży i pozostałe koszty.');};root.addEventListener('mosquito-component-cost',choose);return()=>root.removeEventListener('mosquito-component-cost',choose);},[]);
  const result=marginResult(f),money=n=>n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł';
  function field(label,key,help){return h('label',{style:{display:'grid',gap:5}},label,h('input',{type:'number',min:0,step:key==='quantity'?1:0.0001,value:f[key],onChange:e=>{setMessage('');setF({...f,[key]:e.target.value})},style:{width:'100%',boxSizing:'border-box'}}),help&&h('small',{style:{color:'#a4b8ad'}},help));}
  function save(){if(!f.name.trim()){setMessage('Podaj nazwę produktu lub zestawu.');return;}const record={...f,id:f.id||crypto.randomUUID(),updatedAt:new Date().toISOString()},next=[record,...profiles.filter(p=>p.id!==record.id)];localStorage.setItem('mat_margin_profiles_v1',JSON.stringify(next));setProfiles(next);setF(record);setMessage('Kalkulacja zapisana w tej przeglądarce.'+(!result.valid?' Uzupełnij brakujące dane, aby otrzymać wynik.':''));}
  return h('section',{style:{maxWidth:1000,margin:'20px auto',padding:20,border:'1px solid #385c46',borderRadius:12,background:'#0d1d15'}},h('h2',null,'Marża netto — przed reklamą'),
   h('p',{style:{color:'#abc5b5'}},'Zakup i sprzedaż podaj netto za jedną sztukę. Koszty dostawy, kartonu i prowizji dotyczą całego zamówienia. Dla zestawu wpisz łączny zakup i sprzedaż jednego zestawu.'),
   h('div',{style:{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}},h('button',{className:'btn',onClick:()=>{setF(blank());setMessage('')}},'Nowa kalkulacja'),...profiles.map(p=>h('button',{key:p.id,className:'btn',onClick:()=>{setF({...blank(),...p});setMessage('')}},p.name+' · '+p.firma))),
   h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(230px,1fr))',gap:16}},
    h('label',null,'Nazwa produktu / zestawu',h('input',{value:f.name,onChange:e=>setF({...f,name:e.target.value}),placeholder:'np. Mata PC mała — 1 szt.',style:{display:'block',width:'100%',boxSizing:'border-box'}})),
    h('label',null,'Firma',h('select',{value:f.firma,onChange:e=>setF({...f,firma:e.target.value}),style:{display:'block'}},...Object.entries({F:'Favour / OKTOMO',AR:'ARLIS',AL:'ALBAMA',E:'EVERIS'}).map(([k,v])=>h('option',{key:k,value:k},v)))),
    field('Cena zakupu netto / szt.','purchaseNet'),field('Cena sprzedaży netto / szt.','saleNet'),field('Liczba sztuk lub zestawów','quantity'),
    h('label',null,'Wysyłka — sposób liczenia',h('select',{value:f.shippingMode,onChange:e=>setF({...f,shippingMode:e.target.value,shippingPaidNet:e.target.value==='manual'?f.shippingPaidNet:'0'}),style:{display:'block',width:'100%'}},h('option',{value:'manual'},'Rzeczywisty koszt — wpisz netto'),h('option',{value:'smartStandard'},'Smart! Kurier DPD poza Allegro Delivery'),h('option',{value:'smartDelivery'},'Smart! Kurier DPD w Allegro Delivery'))),
    f.shippingMode==='manual'?field('Koszt kuriera netto / zamówienie','shippingCostNet'):h('label',null,'Liczba paczek Smart!',h('input',{type:'number',min:1,step:1,value:f.parcels,onChange:e=>setF({...f,parcels:e.target.value})})),
    field('Dostawa pobrana od klienta netto','shippingPaidNet','Dla Smart! pozostaw 0.'),field('Karton i pakowanie netto','packagingNet'),
    h('label',null,'Prowizja Allegro — sposób podania',h('select',{value:f.commissionMode,onChange:e=>setF({...f,commissionMode:e.target.value}),style:{display:'block',width:'100%'}},h('option',{value:'net'},'Kwota netto za zamówienie (zł)'),h('option',{value:'gross'},'Kwota brutto za zamówienie (zł)'),h('option',{value:'percent'},'Stawka netto (%) od towaru i dostawy brutto'))),
    field(f.commissionMode==='percent'?'Prowizja Allegro (%) netto':'Prowizja Allegro (zł)','commission','Podaj faktyczną opłatę lub własną stawkę. Wpisz 0 dla sprzedaży bez prowizji.'),field('VAT towaru i dostawy (%)','goodsVat'),field('VAT prowizji (%)','feeVat','Używany przy kwocie prowizji brutto.'),f.shippingMode!=='manual'&&field('VAT kosztu Smart! (%)','shippingVat')),
   h('p',{style:{fontSize:12,color:'#a4b8ad'}},'Kwoty netto. Stawka prowizji netto jest naliczana od sprzedaży brutto razem z dostawą. Zmień VAT zgodnie z transakcją. Wynik nie obejmuje reklam, podatku dochodowego ani kosztów stałych firmy.'),
   f.shippingMode!=='manual'&&h('p',{style:{fontSize:12,color:'#ffd18b'}},'Smart!: szacunek opłaty podstawowej dla kwalifikującego się zamówienia; bez pobrania, dopłat gabarytowych i usług dodatkowych. Tabela sprawdzona 21.11.2026. ',h('a',{href:'https://help.allegro.com/pl/sell/c/metody-dostawy-dpd',target:'_blank',rel:'noopener'},'Cennik DPD'), ' · ',h('a',{href:'https://help.allegro.com/pl/sell/c/allegro-smart',target:'_blank',rel:'noopener'},'Allegro Smart!')),
   result.valid?h('div',{style:{padding:18,marginTop:16,border:'1px solid #457657',borderRadius:10}},
    ...[['Przychód netto z towarem i dostawą',money(result.revenueNet)],['Sprzedaż towaru brutto',money(result.goodsNet*(1+Number(f.goodsVat)/100))],['Prowizja netto',money(result.feeNet)],['Koszt wysyłki netto',money(result.shippingNet)],['Wszystkie wpisane koszty netto',money(result.costs)],['Wynik przed reklamą i kosztami stałymi',money(result.result)],['Marża od przychodu netto',result.margin===null?'—':result.margin.toFixed(2)+'%'],['Pozostaje przed reklamą / zamówienie',money(result.beforeAds)]].map(([label,value])=>h('div',{key:label,style:{display:'flex',justifyContent:'space-between',gap:15,padding:'6px 0'}},h('span',null,label),h('strong',{style:{color:result.result<0?'#ffaaa2':'#a6e7b4'}},value)))):
    h('p',{role:'status',style:{color:'#ffd18b'}},'Uzupełnij ceny zakupu i sprzedaży, koszt wysyłki oraz prowizję. Brakujące dane nie są traktowane jako zerowy koszt.'),
   h('button',{className:'btn',onClick:save,style:{marginTop:16}},'Zapisz kalkulację'),h('p',{role:'status'},message),h('p',{style:{fontSize:12,color:'#8ca795'}},'Zapisane kalkulacje są dostępne w tej przeglądarce. Nie zmieniają cen w Allegro ani sklepach.'));
 }
 Object.assign(api,{marginResult,smartDpdGross,MarginCalculator});
})(typeof window==='object'?window:globalThis);

(function(root){
 const api=root.MosquitoShopify,fold=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
 const money=n=>Number(n).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł';
 function meshCut(width,height,rules){
  // User-confirmed 7 Dec 2026: 10% of the frame area, not padding per edge.
  if(rules.meshAreaWaste===0.1)return {areaM2:Number(width)*Number(height)/10000*1.1,areaWaste:0.1};
  const specific=(rules.meshOverrides||[]).find(o=>o.widthCm===Number(width)&&o.heightCm===Number(height)||o.widthCm===Number(height)&&o.heightCm===Number(width));
  if(specific)return {rollCm:specific.rollCm,cutCm:specific.cutCm,areaM2:specific.rollCm*specific.cutCm/10000};
  if(!rules.meshRuleConfirmed)return null;
  const a=Number(width)+rules.meshPaddingCm,b=Number(height)+rules.meshPaddingCm,candidates=[];
  for(const roll of rules.meshRollWidthsCm){if(a<=roll)candidates.push({rollCm:roll,cutCm:b,areaM2:roll*b/10000});if(b<=roll)candidates.push({rollCm:roll,cutCm:a,areaM2:roll*a/10000});}
  return candidates.sort((x,y)=>x.areaM2-y.areaM2||x.rollCm-y.rollCm)[0]||null;
 }
 function mosquitoMaterialCost(catalog,order,options={}){
  const missing=[],warnings=[],lines=[],frames=[],rules={...catalog.rules,profileWaste:0.06,doorProfileWaste:0.06,meshAreaWaste:0.1,meshRuleConfirmed:true},firm=options.firm||order.firma;
  const normalizedFirm=firm==='A'?'AR':firm;
  if(!catalog.firms[normalizedFirm])return {complete:false,missing:['Wybierz cennik ARLIS albo FAVOUR.'],warnings,lines,knownSubtotal:0};
  function rate(group,key){
   const entries=catalog.firms[normalizedFirm][group]||{},matched=Object.keys(entries).find(k=>fold(k)===fold(key));let r=entries[matched];
   if(!r&&options.allowSharedRates&&normalizedFirm!=='AR'){const fallback=catalog.firms.AR[group]||{},fk=Object.keys(fallback).find(k=>fold(k)===fold(key));r=fallback[fk];if(r)warnings.push('Część stawek przyjęta z faktury ARLIS — szacunek dla '+normalizedFirm+'.');}
   if(!r)missing.push('Brak ceny '+key+' w cenniku '+normalizedFirm+'.');return r;
  }
  function add(label,qty,unit,r){if(!r)return;lines.push({label,quantity:qty,unit,unitNet:r.net,net:qty*r.net,source:r.source,sku:r.sku});}
  function rotaryRate(size){
   const own=catalog.firms[normalizedFirm].parts?.['rotary'+size];if(own)return own;
   if([0,3,5,7,9,12,15,18].includes(size))return rate('parts','rotaryStandard');
   if(size===20)return rate('parts','rotary20');
   const reference=catalog.firms.SUPERIS_HURT?.parts?.['PL 05 300 U '+size];
   if([22,25].includes(size)&&reference&&Number.isFinite(reference.net)&&reference.net>=0&&(normalizedFirm==='AR'||options.allowSharedRates)){
    warnings.push('Uchwyt '+size+' mm: szacunek z cennika dostawcy ('+reference.source+'), nie z faktury zakupu '+normalizedFirm+'.');return reference;
   }
   missing.push('Brak potwierdzonej ceny uchwytu '+size+' mm w cenniku '+normalizedFirm+'.');return null;
  }
  const items=order.pozycje||[];if(!items.length)missing.push('Brak zapisanych wymiarów moskitiery.');
  for(const p of items){
   if(p.isDrzwi){missing.push('Drzwi wymagają osobnych zasad zużycia materiału.');continue;}
   const w=Number(p.szerokosc),h=Number(p.wysokosc),qty=Number(p.ilosc??1);
   if(!(w>rules.cutDeductionCm&&h>rules.cutDeductionCm&&Number.isInteger(qty)&&qty>0&&qty<=1000)){missing.push('Nieprawidłowe lub brakujące wymiary / liczba ramek.');continue;}
   const a=w-rules.cutDeductionCm,b=h-rules.cutDeductionCm,perimeter=(w+h)*2/100;
   add('Profil '+(p.kolorRamki||'—')+' · 2×'+a.toFixed(1)+' + 2×'+b.toFixed(1)+' cm, zapas '+rules.profileWaste*100+'%',2*(a+b)/100*(1+rules.profileWaste)*qty,'mb',rate('profile',p.kolorRamki||''));
   const mesh=meshCut(w,h,rules);if(mesh)add('Siatka '+(p.kolorSiatki||'—')+' · powierzchnia ramki +10%',mesh.areaM2*qty,'m²',rate('parts','mesh'));else missing.push('Brak wymiarów siatki.');
   add('Uszczelka · obwód + '+rules.gasketWaste*100+'%',perimeter*(1+rules.gasketWaste)*qty,'mb',rate('parts','gasket'));
   add('Narożniki',rules.cornersPerFrame*qty,'szt.',rate('parts','corner'));add('Uchwyt PCV',rules.pvcHandlesPerFrame*qty,'szt.',rate('parts','pvcHandle'));
   const clip=Number(p.sourceSkokBlaszki??p.blaszRozmiar);if(!Number.isFinite(clip))warnings.push('Sprawdź skok uchwytów obrotowych; użyto stawki typowej.');else if([3,12].includes(clip))warnings.push('Uchwyt '+clip+' mm: użyto stawki typowej z faktury; ten skok występuje w grupie 0–18 mm w cenniku dostawcy.');
   add('Uchwyty obrotowe'+(Number.isFinite(clip)?' '+clip+' mm':''),rules.rotaryPerFrame*qty,'szt.',Number.isFinite(clip)?rotaryRate(clip):rate('parts','rotaryStandard'));
   add('Wkręty',rules.screwsPerFrame*qty,'szt.',rate('parts','screw'));
   if(p.poprzeczka){const length=Number(p.poprzeczkaDlugoscCm);if(!(length>0))missing.push('Podaj rzeczywistą długość cięcia poprzeczki.');else add('Poprzeczka',length/100*(1+rules.profileWaste)*qty,'mb',rate('parts',/bia|braz|antracyt|czarn/.test(fold(p.kolorRamki))?'crossbarPlain':'crossbarWood'));add('Łączniki poprzeczki',2*qty,'szt.',rate('parts','crossbarConnector'));}
   for(let i=0;i<qty;i++)frames.push(Math.max(a,b));
  }
  frames.sort((a,b)=>b-a);let parcels=0;
  for(let i=0;i<frames.length;i+=rules.maxFramesPerParcel){parcels++;const longest=frames[i],carton=catalog.cartons.filter(b=>b.lengthCm>=longest).sort((a,b)=>a.lengthCm-b.lengthCm)[0];
   if(!carton)missing.push('Brak ceny kartonu dla odcinka '+longest.toFixed(1)+' cm.');else if(normalizedFirm===catalog.cartonFirm||options.allowSharedRates){add('Karton '+carton.lengthCm+' cm · paczka '+parcels,1,'szt.',carton);if(normalizedFirm!==catalog.cartonFirm)warnings.push('Cena kartonu z faktury ARLIS — sprawdź stawkę dla '+normalizedFirm+'.');}else missing.push('Brak ceny kartonu w cenniku '+normalizedFirm+'.');
  }
  add('Radełko · raz na paczkę',parcels*rules.toolsPerParcel,'szt.',rate('parts','tool'));
  const knownSubtotal=lines.reduce((n,l)=>n+l.net,0),complete=missing.length===0;
  const assembly=complete&&rules.assemblyBasis==='materials_and_cartons'?knownSubtotal*rules.assemblyRate:null;
  return {complete,lines,missing:[...new Set(missing)],warnings:[...new Set(warnings)],frames:frames.length,parcels,knownSubtotal,assembly,totalNet:assembly===null?null:knownSubtotal+assembly};
 }
 const base='https://allegro-autoresponder.favour-biuro.workers.dev';let cachedKey='',catalogPromise;
 function loadMosquitoCatalog(key,force=false){if(force||!catalogPromise||cachedKey!==key){cachedKey=key;catalogPromise=fetch(base+'/pricing/mosquito-catalog',{headers:{'x-api-key':key},cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Nie udało się wczytać cennika.');return d;});}return catalogPromise;}
 function MosquitoCostSettings(p){
  const R=root.React,h=R.createElement,[data,setData]=R.useState(null),[message,setMessage]=R.useState('Wczytuję cennik…');
  R.useEffect(()=>{loadMosquitoCatalog(p.apiKey).then(d=>{setData(d);setMessage(d.catalog?'Cennik zapisany prywatnie na serwerze.':'Wczytaj cennik, aby liczyć materiały przy zamówieniach.');}).catch(e=>setMessage(e.message));},[]);
  async function upload(e){const file=e.target.files[0];if(!file)return;try{setMessage('Zapisuję prywatny cennik…');const catalog=JSON.parse(await file.text()),r=await fetch(base+'/pricing/mosquito-catalog',{method:'POST',headers:{'x-api-key':p.apiKey,'Content-Type':'application/json'},body:JSON.stringify({catalog,revision:data?.revision||null})}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Zapis nie powiódł się.');setData(d);await loadMosquitoCatalog(p.apiKey,true);setMessage('Cennik zapisany. Odśwież aplikację, aby przeliczyć wszystkie zamówienia.');}catch(err){setMessage(err.message);}e.target.value='';}
  const example=data?.catalog&&mosquitoMaterialCost(data.catalog,{firma:'AR',pozycje:[{szerokosc:60,wysokosc:130,ilosc:1,kolorRamki:'Biały',kolorSiatki:'Czarna',blaszRozmiar:9}]});
  return h('section',{style:{padding:16,border:'1px solid #345c45',borderRadius:10,margin:'18px auto',maxWidth:1000}},h('h3',null,'Koszty materiałów moskitier'),h('p',null,message),data?.catalog&&h('p',null,'Faktury: '+data.catalog.sourceInvoices.join(', ')+' · ceny netto z '+data.catalog.effectiveDate),example&&h('div',null,h('strong',null,'Przykład ARLIS: biała ramka 60×130 cm, 1 szt., typowe uchwyty, karton 130 cm'),...example.lines.map((l,i)=>h('div',{key:i,style:{display:'flex',justifyContent:'space-between',gap:15,padding:3}},h('span',null,l.label+' · '+Number(l.quantity.toFixed(4))+' '+l.unit),h('span',null,money(l.net)))),h('p',null,example.complete?'Z kompletacją: '+money(example.totalNet)+' netto':'Do potwierdzenia: '+example.missing.join(' '))),h('label',null,'Wczytaj prywatny cennik moskitier ',h('input',{type:'file',accept:'application/json,.json',onChange:upload})),h('p',{style:{fontSize:12}},'Ceny zakupu są chronione kluczem aplikacji. Wczytanie cennika nie zmienia cen sprzedaży ani zleceń produkcyjnych.'));
 }
 const feeCache=new Map();
 async function loadOrderFees(key,account,id,force=false){
  const cacheKey=key+'|'+account+'|'+id,old=feeCache.get(cacheKey);
  if(!force&&old&&Date.now()-old.at<300000)return old.promise;
  const promise=fetch(base+'/integrations/allegro/order-fees?account='+encodeURIComponent(account)+'&id='+encodeURIComponent(id),{headers:{'x-api-key':key},cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Nie udało się pobrać prowizji.');return d;});
  feeCache.set(cacheKey,{at:Date.now(),promise});promise.catch(()=>feeCache.delete(cacheKey));return promise;
 }
 function effectiveOrderFee(actual,saleNet){
  if(actual?.confirmed===true)return actual;
  return Number.isFinite(saleNet)&&saleNet>=0?{confirmed:false,estimated:true,rate:0.11,net:saleNet*0.11,currency:'PLN'}:null;
 }
 function materialContribution(cost,saleNet,fee,mixed){return !mixed&&cost?.complete&&Number.isFinite(saleNet)&&(fee?.confirmed===true||fee?.estimated===true&&fee?.rate===0.11)&&Number.isFinite(fee.net)&&fee.currency==='PLN'?saleNet-cost.knownSubtotal-fee.net:null;}
 function MosquitoOrderCost(p){
  const R=root.React,h=R.createElement,storageKey='mosquito_order_cost_'+p.orderKey;
  const [catalog,setCatalog]=R.useState(null),[error,setError]=R.useState(''),[extra,setExtra]=R.useState(()=>{try{return JSON.parse(localStorage.getItem(storageKey)||'{}')}catch{return {}}});
  const [opened,setOpened]=R.useState(false),[fee,setFee]=R.useState(null),[feeError,setFeeError]=R.useState(''),[feeBusy,setFeeBusy]=R.useState(false);
  R.useEffect(()=>{let active=true;loadMosquitoCatalog(p.apiKey).then(d=>{if(active)setCatalog(d.catalog);}).catch(e=>{if(active)setError(e.message)});return()=>{active=false};},[p.apiKey]);
  R.useEffect(()=>{setFee(null);setFeeError('');},[p.account,p.orderId,p.apiKey]);
  R.useEffect(()=>{if(!opened||!p.account||!p.orderId)return;let active=true;setFeeBusy(true);loadOrderFees(p.apiKey,p.account,p.orderId).then(d=>{if(active)setFee(d)}).catch(e=>{if(active)setFeeError(e.message)}).finally(()=>{if(active)setFeeBusy(false)});return()=>{active=false};},[opened,p.apiKey,p.account,p.orderId]);
  async function refreshFee(){setFeeBusy(true);setFee(null);setFeeError('');try{setFee(await loadOrderFees(p.apiKey,p.account,p.orderId,true))}catch(e){setFeeError(e.message)}finally{setFeeBusy(false)}}
  function update(name,value){const next={...extra,[name]:value};setExtra(next);localStorage.setItem(storageKey,JSON.stringify(next));}
  const firm=extra.firm||(p.order?.firma==='A'?'AR':p.order?.firma),cost=catalog&&mosquitoMaterialCost(catalog,p.order||{}, {firm,allowSharedRates:extra.shared===true});
  const saleGross=p.saleGross===null||p.saleGross===undefined||p.saleGross===''?null:Number(p.saleGross),vat=catalog?.rules.salesVat??23,saleNet=saleGross===null||!Number.isFinite(saleGross)||p.currency&&p.currency!=='PLN'?null:saleGross/(1+vat/100);
  const count=p.purchase&&root.MSHOrderProducts.quantityCheck(p.purchase,p.order);
  const appliedFee=effectiveOrderFee(fee,saleNet);
  const isEstimate=appliedFee?.estimated||cost?.warnings?.length>0;
  const result=materialContribution(cost,saleNet,appliedFee,p.mixed||count&&!count.matches);
  return h('details',{onToggle:e=>setOpened(e.currentTarget.open),style:{margin:'8px 12px 12px',padding:10,border:'1px solid #34533f',borderRadius:7,background:'#0b1b12'}},h('summary',{style:{cursor:'pointer',color:'#b5dcc3'}},'💰 '+(count?.purchased!==null&&count?.purchased!==undefined?count.purchased+(count.ddz?' szt. kupionych':' jedn. kupionych')+' · '+count.manufactured+' szt. w wycenie · ':'')+(result!==null?(isEstimate?'Szacunkowo pozostaje: ':'Pozostaje: ')+money(result)+' netto':'Rentowność')+' · materiały: '+(cost?.complete?money(cost.knownSubtotal)+' netto':error||(!catalog?'wczytuję':'dane do uzupełnienia'))),
   error&&h('p',null,error),!catalog&&h('p',null,'Cennik materiałów jest dostępny w zakładce Marża. Niepełne dane nie są traktowane jako zerowy koszt.'),
   count&&h('p',{style:{color:count.matches?'#b5dcc3':'#ffd391'}},'Kupione w Allegro: '+(count.purchased??'brak liczby')+(count.ddz?' szt. · DDZ':' jedn. oferty')+' · w wycenie: '+count.manufactured+' szt.'),
   count&&!count.matches&&h('p',{role:'alert',style:{color:'#ffd391'}},'Liczba sztuk w zleceniu różni się od zakupu. Sprawdź ilość w zleceniu — wynik rentowności wstrzymany.'),
   catalog&&h('div',null,
    h('label',null,'Cennik zakupu ',h('select',{value:firm||'',onChange:e=>update('firm',e.target.value)},h('option',{value:''},'Wybierz'),h('option',{value:'AR'},'ARLIS'),h('option',{value:'F'},'FAVOUR'))),
    firm!=='AR'&&h('label',{style:{display:'block'}},h('input',{type:'checkbox',checked:extra.shared===true,onChange:e=>update('shared',e.target.checked)}),' Brakujące stawki uzupełnij cenami ARLIS jako szacunek'),
    ...cost.lines.map((l,i)=>h('div',{key:i,style:{display:'flex',gap:10,justifyContent:'space-between',padding:'4px 0',fontSize:12}},h('span',null,l.label+' · '+Number(l.quantity.toFixed(4))+' '+l.unit,h('small',{style:{display:'block',color:'#97afa1',marginTop:2}},Number(l.unitNet).toLocaleString('pl-PL',{maximumFractionDigits:4})+' zł netto/'+l.unit+' · '+(l.source||'źródło do uzupełnienia'))),h('span',{style:{whiteSpace:'nowrap'}},money(l.net)))),
    cost.missing.length>0&&h('p',{style:{color:'#ffd391'}},'Niepełna wycena: '+cost.missing.join(' ')),cost.warnings.length>0&&h('p',{style:{color:'#ffd391'}},cost.warnings.join(' ')),
    h('p',null,'Sprzedaż towaru netto: '+(saleNet===null?'brak ceny':money(saleNet))),
    appliedFee?.estimated&&h('p',{style:{color:'#ffd391'}},'Prowizja szacunkowa 11% od wartości towaru bez dostawy: '+money(appliedFee.net)+' netto. Założenie użytkownika; nie jest to opłata potwierdzona przez Allegro.'),
    h('p',{role:'status'},feeBusy?'Pobieram prowizję Allegro…':feeError||(!p.orderId?'Brak powiązania z zamówieniem Allegro.':fee?.confirmed?'Prowizja Allegro netto: '+money(fee.net)+' (po zwrotach prowizji)':'Allegro nie potwierdziło jeszcze naliczonej prowizji.')),
    p.account&&p.orderId&&h('button',{disabled:feeBusy,onClick:refreshFee},'Odśwież prowizję'),
    fee?.details?.length>0&&h('details',null,h('summary',null,'Składniki prowizji'),...fee.details.map((d,i)=>h('div',{key:i},d.name+': '+money(d.net)+' netto'))),
    p.mixed&&h('p',{style:{color:'#ffd391'}},'Zamówienie mieszane: brak kosztów pozostałych produktów. Wynik nie jest wyliczany.'),
    result!==null?h('p',null,h('strong',{style:{color:result<0?'#ffb2a9':'#a7e2ba',fontSize:18}},(isEstimate?'Szacunkowo pozostaje: ':'Pozostaje: ')+money(result)+' netto')):h('p',null,'Wynik pojawi się po uzupełnieniu materiałów, wartości sprzedaży i zgodnej liczby sztuk.'),
    h('p',{style:{fontSize:11,color:'#97afa1'}},'Sprzedaż towaru − materiały i opakowanie − prowizja rzeczywista lub szacunkowa11%. Bez dostawy i kompletacji, przed reklamą, podatkiem dochodowym i kosztami stałymi. Zapas: profile okienne i drzwiowe 6%, siatka 10% powierzchni.')));
 }
 Object.assign(api,{loadOrderFees,effectiveOrderFee,materialContribution,meshCut,mosquitoMaterialCost,loadMosquitoCatalog,MosquitoCostSettings,MosquitoOrderCost});
})(typeof window==='object'?window:globalThis);

// Private supplier catalog: costs are loaded from the authenticated catalog, never embedded here.
(function(root){
 const api=root.MosquitoShopify,Original=api.MosquitoCostSettings;
 const fold=s=>String(s||'').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
 function ComponentCatalog(p){
  const R=root.React,h=R.createElement,[rows,setRows]=R.useState([]),[query,setQuery]=R.useState(''),[category,setCategory]=R.useState('Wszystkie'),[error,setError]=R.useState(''),[chosen,setChosen]=R.useState(null);
  R.useEffect(()=>{let active=true;api.loadMosquitoCatalog(p.apiKey,true).then(d=>{if(active)setRows(Object.values(d.catalog?.firms?.SUPERIS_HURT?.parts||{}))}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[p.apiKey]);
  const visible=rows.filter(r=>(category==='Wszystkie'||r.category===category)&&fold([r.sku,r.name,r.color].join(' ')).includes(fold(query)));
  const money=n=>Number(n).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:3})+' zł';
  function useCost(r,net){root.dispatchEvent(new CustomEvent('mosquito-component-cost',{detail:{name:r.name+(r.color==='—'?'':' · '+r.color)+' / '+r.unit,purchaseNet:String(net),goodsVat:'23'}}));setChosen(r.sku);}
  return h('section',{style:{maxWidth:1000,margin:'20px auto',padding:20,border:'1px solid #385c46',borderRadius:12,background:'#0d1d15'}},
   h('h2',null,'Katalog komponentów — ceny zakupu'),
   h('p',null,rows.length+' wariantów · Superis · ceny netto + VAT 23% · sprzedaż do ustalenia.'),
   h('p',{style:{color:'#ffd18b'}},'Okna: dokument z 20.05.2026. Drzwi: plik opisany jako 2026, wewnątrz data 20.05.2025. Ceny z faktur do wyceny ramek pozostają osobno.'),
   error&&h('p',{role:'alert'},error),
   h('label',null,'Szukaj komponentu',h('input',{value:query,onChange:e=>setQuery(e.target.value),placeholder:'Nazwa, kod lub kolor',style:{display:'block',width:'100%',boxSizing:'border-box',margin:'8px 0'}})),
   h('label',null,'Rodzaj komponentów ',h('select',{value:category,onChange:e=>setCategory(e.target.value)},...['Wszystkie','Okienne','Drzwiowe','Wspólne'].map(c=>h('option',{key:c},c)))),
   h('p',{role:'status'},'Widoczne: '+visible.length+(chosen?' · Wczytano koszt '+chosen+' do kalkulatora powyżej. Ceny sprzedaży nie zapisano.':'')),
   h('div',{style:{maxHeight:640,overflow:'auto'}},...visible.map(r=>h('article',{key:r.sku,style:{padding:'12px 0',borderBottom:'1px solid #34533f'}},
    h('strong',null,r.name+' · '+r.color),h('div',null,r.sku+' · '+money(r.net)+' netto / '+r.unit+' · '+money(r.net*1.23)+' brutto / '+r.unit),
    h('small',null,r.pack+' · '+r.source),
    r.notes&&h('p',{style:{color:'#ffd18b',fontSize:12}},r.notes),
    h('div',{style:{display:'flex',flexWrap:'wrap',gap:6,marginTop:8}},h('button',{className:'btn',onClick:()=>useCost(r,r.net)},'Użyj kosztu '+money(r.net)),...(r.tiers||[]).filter(t=>t.net!==r.net).map((t,i)=>h('button',{key:i,className:'btn',onClick:()=>useCost(r,t.net)},String(t.threshold)+(typeof t.threshold==='number'?' '+r.unit:'')+' → '+money(t.net)))),
    h('small',{style:{display:'block',marginTop:8}},'Cena sprzedaży: do ustalenia · EAN: '+(r.ean||'do weryfikacji GS1'))))))
 }
 api.MosquitoCostSettings=function(p){return root.React.createElement(root.React.Fragment,null,root.React.createElement(ComponentCatalog,p),root.React.createElement(Original,p));};
})(typeof window==='object'?window:globalThis);

(function(root){
  'use strict';
  const BASE='https://allegro-autoresponder.favour-biuro.workers.dev';
  const STORES={arlis:{label:'ARLIS',domain:'ryzndf-kr.myshopify.com',admin:'ryzndf-kr'},albama:{label:'ALBAMA',domain:'jsxh4r-00.myshopify.com',admin:'jsxh4r-00'},oktomo:{label:'OKTOMO',domain:'3vbipt-6t.myshopify.com',admin:'3vbipt-6t'},everis:{label:'EVERIS',domain:'ut0xgk-5n.myshopify.com',admin:'ut0xgk-5n'}};
  const sourceName=i=>i._isShopify?'S · '+STORES[i._store].label:i._isManual?'R · Ręczne':'A · '+(i.kontoId||'nieznane konto');
  const identity=i=>i._isShopify?'shopify:'+i._store+':'+i._shopifyOrder.id:i._isManual?'manual:'+i.allegroOrderId:'allegro:'+(i.kontoId||'')+':'+i.allegroOrderId;
  function normalize(store,records){
    const cfg=STORES[store];if(!cfg||!Array.isArray(records))throw Error('Nieprawidłowa odpowiedź sklepu.');
    const seen=new Set(),out=[];
    for(const r of records){const o=r?.order;if(r?.version!==1||o?.source!=='shopify'||o.shop!==cfg.domain||!/^\d+$/.test(String(o.id)))continue;
      const id='shopify:'+store+':'+o.id;if(seen.has(id))continue;seen.add(id);
      const s=o.shipping||{};out.push({_isShopify:true,_store:store,_shopifyOrder:o,_receivedAt:r.receivedAt,
        allegroOrderId:id,kontoId:'shopify:'+store,klientImie:s.name||'',klientMiasto:s.city||'',klientUlica:s.address1||'',klientKod:s.postcode||'',telefon:s.phone||'',
        offerNames:(o.items||[]).map(i=>i.quantity+' × '+i.title).join(', '),boughtAt:o.createdAt||r.receivedAt,updatedAt:o.updatedAt||r.receivedAt,
        totalAmount:o.amount,currency:o.currency,fulfillmentStatus:o.cancelled?'CANCELLED':({fulfilled:'SENT',unfulfilled:'NEW',partial:'PROCESSING',partially_fulfilled:'PROCESSING'}[o.fulfillmentStatus]||o.fulfillmentStatus||'NEW'),invoiceRequired:false});
    }return out;
  }
  function matchesSource(i,filter){return !filter||(filter==='__allegro__'?!i._isShopify&&!i._isManual:filter==='__shops__'?!!i._isShopify:i.kontoId===filter);}
  function pageRows(rows,count=50){return rows.slice(0,Number.isInteger(count)&&count>=50?count:50);}
  async function readInbox(store,key,fetcher=fetch){
    if(!key)throw Error('Brak klucza połączenia na tym urządzeniu.');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
    try{const res=await fetcher(BASE+'/integrations/shopify/'+store+'/inbox',{headers:{'x-api-key':key},cache:'no-store',signal:controller.signal});
      if(!res.ok)throw Error(res.status===401?'Połączenie odrzucone':'Błąd importu HTTP '+res.status);
      const data=await res.json();if(data.ok!==true||!Array.isArray(data.records))throw Error('Serwer nie zwrócił archiwum zamówień.');
      return {records:normalize(store,data.records),connected:data.connected!==false};
    }finally{clearTimeout(timer);}
  }
  function useQueue(keyProvider,active){
    const R=root.React,[byStore,setByStore]=R.useState({}),[sources,setSources]=R.useState({}),[loading,setLoading]=R.useState(false),[selection,setSelection]=R.useState([]),[opened,setOpened]=R.useState('');
    const running=R.useRef(false),generation=R.useRef(0),[page,setPage]=R.useState({key:'',count:50});
    const refresh=R.useCallback(async()=>{if(running.current)return;running.current=true;setLoading(true);const key=keyProvider(),run=++generation.current;
      await Promise.all(Object.keys(STORES).map(async store=>{try{const data=await readInbox(store,key);if(run!==generation.current)return;
        setByStore(prev=>({...prev,[store]:data.records}));setSources(prev=>({...prev,[store]:{ok:true,count:data.records.length,connected:data.connected,time:new Date().toISOString()}}));
      }catch(e){if(run===generation.current)setSources(prev=>({...prev,[store]:{...prev[store],ok:false,error:e.name==='AbortError'?'Przekroczono czas pobierania':e.message}}));}}));
      running.current=false;setLoading(false);
    },[]);
    R.useEffect(()=>{if(active)refresh();},[active,refresh]);
    const toggle=id=>setSelection(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
    return {records:Object.values(byStore).flat(),sources,loading,refresh,selection,toggle,clear:()=>setSelection([]),opened,setOpened,pageFor:key=>page.key===key?page.count:50,more:key=>setPage(prev=>({key,count:(prev.key===key?prev.count:50)+50})),less:key=>setPage({key,count:50})};
  }
  async function readLabel(i,shipments,key,fetcher=fetch){
    if(!key)throw Error('Brak klucza połączenia.');let res;
    if(i._isShopify){
      const url=BASE+'/integrations/shopify/'+i._store+'/orders/'+encodeURIComponent(i._shopifyOrder.id);
      const options={headers:{'x-api-key':key},cache:'no-store'};
      res=await fetcher(url+'/apaczka/label',options);
      if(res.status===404)res=await fetcher(url+'/dpd',options);
    }else{
      const sh=shipments[i.allegroOrderId];if(!sh?.shipmentId)throw Error('Brak utworzonej etykiety.');
      if(!sh.kontoId||sh.kontoId!==i.kontoId)throw Error('Konto etykiety jest inne niż konto zamówienia.');
      res=await fetcher(BASE+'/shipment/label?kontoId='+encodeURIComponent(sh.kontoId),{method:'POST',headers:{'x-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({shipmentIds:[sh.shipmentId,...(sh.extraShipmentIds||[])],pageSize:'A6'})});
    }
    const data=await res.json();if(!res.ok||data.ok===false)throw Error(data.error||'Nie udało się pobrać etykiety.');
    // No order_send, shipment creation, or automatic re-registration in this operation.
    if(!data.pdf)throw Error('Brak powiązanej etykiety PDF.');
    if(typeof data.pdf!=='string'||data.pdf.length>20000000||!/^JVBERi0/.test(data.pdf))throw Error('Nieprawidłowy lub zbyt duży plik PDF.');

    return {name:labelFileName(i),content:data.pdf,mimeType:'application/pdf'};
  }
  function labelFileName(item){const number=item._isShopify?item._shopifyOrder.number:item.allegroOrderId;return ('Etykieta '+sourceName(item)+' '+number).replace(/[^\p{L}\p{N} ._-]/gu,'_')+'.pdf';}
  function labelFileRefs(items){return items.map(item=>({name:labelFileName(item),id:item.allegroOrderId}));}
  function processingOrderIds(files,refs){const names=new Set(files.map(file=>file.name));return [...new Set(refs.filter(ref=>typeof ref.id==='string'&&ref.id&&names.has(ref.name)).map(ref=>ref.id))];}
  function packingNote(items){
    return items.filter(item=>item._isShopify).map(item=>{
      const order=item._shopifyOrder;
      return [sourceName(item)+' '+order.number,...(order.items||[]).map(line=>
        line.quantity+' × '+[line.title,line.variantTitle==='Default Title'?'':line.variantTitle,line.sku?'SKU '+line.sku:''].filter(Boolean).join(' · '))].join('\n');
    }).join('\n\n');
  }

  async function apaczkaAction(item,key,action='',body,fetcher=fetch){
    if(!key)throw Error('Brak klucza połączenia.');
    const route=BASE+'/integrations/shopify/'+item._store+'/orders/'+encodeURIComponent(item._shopifyOrder.id)+'/apaczka';
    const options={headers:{'x-api-key':key},cache:'no-store'};
    if(body){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
    const response=await fetcher(route+(action?'/'+action:''),options);
    const result=await response.json();
    if(!response.ok||result.ok!==true)throw Object.assign(Error(result.error||'Nie udało się połączyć z Apaczką.'),{refreshOrder:result.refreshOrder===true});
    return result;
  }

  const cosmeticFold=value=>String(value||'').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
  function cosmeticCode(line){
    const text=[line.title,line.variantTitle==='Default Title'?'':line.variantTitle].filter(Boolean).join(' ').replace(/\s+/g,' ').trim(),n=cosmeticFold(text);
    if(/\bzestaw\b/.test(n))return {code:text,known:false};
    const scent=[['antarctica','ant'],['andes','and'],['africa','afr'],['asia','asi'],['europe','eur'],['rockies','roc'],['oceania','oce']].find(([name])=>new RegExp('\\b'+name+'\\b').test(n));
    let type='';
    if(/\bolejek do brody\b/.test(n))type='ol';
    else if(/\bpomada do wlosow\b/.test(n))type='p wł';
    else if(/\bpomada do brody\b/.test(n))type='p br';
    if(type)return scent?{code:type+' '+scent[1],known:true}:{code:text,known:false};
    if(/\bodzywka do wlosow\b/.test(n)&&/keratyn/.test(n))return {code:'odż ker',known:true};
    if(/\bszampon do wlosow i brody\b/.test(n)&&/keratyn/.test(n))return {code:'szamp ker',known:true};
    if(/\bbalsam do twarzy\b/.test(n))return {code:'bal tw',known:true};
    if(/\bkrem do tatuazu\b/.test(n)&&/\bone gold\b/.test(n))return {code:'tatoo og',known:true};
    if(/\btonik do stylizacji wlosow\b/.test(n))return {code:'ton',known:true};
    if(/\bmgielka zapachowa\b/.test(n))return {code:'mg',known:true};
    if(/\bzel po goleniu\b/.test(n))return {code:'żel gol',known:true};
    return {code:text||('SKU '+(line.sku||'?')),known:false};
  }
  function cosmeticLabel(order,limit=35){
    const rows=(order.items||[]).map(line=>({...cosmeticCode(line),line,identity:cosmeticFold([line.title,line.variantTitle==='Default Title'?'':line.variantTitle,line.sku].filter(Boolean).join('|'))}));
    const groups=new Map();let needsReview=rows.some(row=>!row.known);
    for(const row of rows){
      const collision=rows.some(other=>other.code===row.code&&other.identity!==row.identity);
      const code=collision?[row.line.title,row.line.variantTitle==='Default Title'?'':row.line.variantTitle,row.line.sku?'SKU '+row.line.sku:''].filter(Boolean).join(' ').replace(/\s+/g,' ').trim():row.code;
      if(collision)needsReview=true;
      const key=row.identity+'|'+code,old=groups.get(key),quantity=Number(row.line.quantity);
      if(!Number.isSafeInteger(quantity)||quantity<1){needsReview=true;continue;}
      groups.set(key,{code,quantity:(old?.quantity||0)+quantity});
    }
    const items=[...groups.values()].map(row=>(row.quantity>1?row.quantity+'x ':'')+row.code),full=items.join('; ');
    if(full.length<=limit)return {content:full,full,items,needsReview,truncated:false};
    let content='Lista w MSH · '+items.length+' poz.';
    for(let n=1;n<items.length;n++){const proposed=items.slice(0,n).join('; ')+'; +'+(items.length-n)+' poz.';if(proposed.length<=limit)content=proposed;else break;}
    return {content,full,items,needsReview,truncated:true};
  }
  function storeCourier(method){
    const name=String(method||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').toLowerCase().trim();
    const match=name.match(/^(?:kurier\s+)?(dpd|dhl)(?:\s+kurier)?(?:\s+(?:pod adres|do domu|standard))?$/);
    return match?match[1].toUpperCase():null;
  }
  function apaczkaMissing(order,state,store){
    const reasons=[];
    if(!state?.configured)reasons.push('Brak połączenia Apaczki dla tego sklepu.');
    else if(!state.canCreate)reasons.push('Nadawca nie jest skonfigurowany.');
    if(store!=='albama')reasons.push('Nadawanie z MSH jest obecnie dostępne dla ALBAMA.');
    if(order.cancelled)reasons.push('Zamówienie jest anulowane.');
    if(order.financialStatus!=='paid')reasons.push('Zamówienie nie jest opłacone.');
    if(order.fulfillmentStatus!=='unfulfilled')reasons.push(order.fulfillmentStatus==='fulfilled'?'Zamówienie jest już zrealizowane.':'Sprawdź stan realizacji w Shopify.');
    const carrier=storeCourier(order.shippingMethod);
    if(carrier){if(state?.couriers?.[carrier]?.available!==true)reasons.push('Nie potwierdzono usługi '+carrier+' z nadaniem bez podjazdu. Odśwież dane lub sprawdź ofertę Apaczki.');}
    else if(!/^(?:Paczkomat InPost|Kurier InPost)(?:\s|$)/iu.test(order.shippingMethod||''))reasons.push('Bezpośrednie nadanie tej metody dostawy nie jest jeszcze dostępne.');
    else if(/^Paczkomat InPost(?:\s|$)/iu.test(order.shippingMethod||'')&&!order.pickupPoint)reasons.push('Brak wybranego Paczkomatu. Klient wybiera go po płatności. Odśwież zamówienie po wyborze punktu.');
    const a=order.shipping||{};
    if(a.countryCode!=='PL')reasons.push('Nadawanie jest dostępne tylko w Polsce.');
    if(![a.name,a.address1,a.postcode,a.city,a.phone,order.email].every(v=>typeof v==='string'&&v.trim()))reasons.push('Brakuje pełnych danych kontaktowych lub adresu odbiorcy.');
    return reasons;
  }
  const shouldStartProcessing=status=>!status||status==='Nowe';
  function pendingInvoiceOrders(items,invoices,{source='',from='',search=''}={}){
    const seen=new Set(),q=search.toLowerCase();
    return items.filter(item=>{
      const key=identity(item),document=invoices[item.allegroOrderId];
      if(seen.has(key)||!item.invoiceRequired||document?.id||document?.number||item.cancelled||item.fulfillmentStatus==='CANCELLED'||!matchesSource(item,source))return false;
      const date=String(item.boughtAt||item.data||'').slice(0,10);
      if(from&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<from)return false;
      if(q&&![item.klientImie,item.klientLogin,item.klientMiasto,item.offerNames].some(value=>String(value||'').toLowerCase().includes(q)))return false;
      seen.add(key);return true;
    });
  }
  function parcelReady(parcel){return ['length','width','height'].every(n=>Number.isInteger(Number(parcel[n]))&&Number(parcel[n])>0&&Number(parcel[n])<=64)&&Number(parcel.weight)>0&&Number(parcel.weight)<=25&&!!String(parcel.content||'').trim()&&String(parcel.content).length<=35;}
  function ApaczkaControls({item,keyProvider,onForward,onRefresh,onCreated,status,onBusy}){
    const R=root.React,h=R.createElement,o=item._shopifyOrder,ui=shippingUi;
    const [state,setState]=R.useState(null),[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState('');
    const [existingId,setExistingId]=R.useState(''),[verified,setVerified]=R.useState(false),[quote,setQuote]=R.useState(null),[quoteBusy,setQuoteBusy]=R.useState(false),[customSize,setCustomSize]=R.useState(false),[retry,setRetry]=R.useState(0);
    const description=cosmeticLabel(o),locker=/^Paczkomat InPost(?:\s|$)/iu.test(o.shippingMethod||'');
    const previousDescription=R.useRef(description.content);
    const [parcel,setParcel]=R.useState({weight:'',length:'',width:'',height:'',pickupPoint:locker?(o.pickupPoint||''):'',content:o.number||description.content});
    const request=(action,body)=>apaczkaAction(item,keyProvider(),action,body);
    async function run(effect){
      setBusy(true);setMessage('');
      try{await effect();}catch(error){setMessage(error.message);}finally{setBusy(false);}
    }
    const refresh=async()=>setState(await request());
    R.useEffect(()=>{if(onBusy)onBusy(busy);},[busy,onBusy]);
    R.useEffect(()=>{run(refresh);},[]);
    R.useEffect(()=>{setQuote(null);setParcel(previous=>({...previous,pickupPoint:locker?(o.pickupPoint||''):'',content:o.number||previous.content}));},[o.updatedAt,o.pickupPoint,o.number,locker]);
    R.useEffect(()=>{if(state?.link&&shouldStartProcessing(status)&&onCreated)onCreated(item.allegroOrderId);},[state?.link?.apaczkaOrderId,status]);
    const data=()=>({...parcel,...Object.fromEntries(['weight','length','width','height'].map(field=>[field,Number(parcel[field])]))});
    const create=()=>run(async()=>{
      try{const result=await request('create',{parcel:data(),quote,confirmed:true});if(result.link&&onCreated)onCreated(item.allegroOrderId);setMessage('Etykieta utworzona.');if(result.link&&onForward){const file=await readLabel(item,{},keyProvider());onForward([file],packingNote([item]),labelFileRefs([item]),[item]);}}
      catch(error){if(error.refreshOrder&&onRefresh)await onRefresh();throw error;}
      finally{setQuote(null);await refresh().catch(()=>{});}
    });
    const linkExisting=()=>run(async()=>{
      await request('',{revision:state.revision,apaczkaOrderId:existingId,confirmStore:item._store,confirmShopifyOrderId:o.id,verified});
      await refresh();setMessage('Powiązano istniejący list przewozowy.');
    });
    const label=forward=>run(async()=>{
      const file=await readLabel(item,{},keyProvider());
      if(forward)onForward([file],packingNote([item]),labelFileRefs([item]),[item]);else download(file);
    });
    function input(name,label,type,attrs={}){
      return h('label',{key:name,style:{display:'grid',gap:4,minWidth:0}},label,h('input',{style:{...ui,width:'100%',boxSizing:'border-box',minWidth:0},type,value:parcel[name],...attrs,onChange:e=>{setQuote(null);setParcel(previous=>({...previous,[name]:e.target.value}));}}));
    }
    const missing=state?apaczkaMissing(o,state,item._store):[];
    const parcelKey=JSON.stringify(data()),missingKey=missing.join('|');
    R.useEffect(()=>{
      let active=true;setQuote(null);
      if(!state||state.link||state.pending||missing.length||!parcelReady(parcel)){setQuoteBusy(false);return;}
      setQuoteBusy(true);setMessage('');
      const timer=setTimeout(async()=>{
        try{const result=await request('quote',{parcel:JSON.parse(parcelKey)});if(active)setQuote(result.quote);}
        catch(error){if(active){setMessage(error.message);if(error.refreshOrder&&onRefresh)await onRefresh();}}
        finally{if(active)setQuoteBusy(false);}
      },650);
      return()=>{active=false;clearTimeout(timer);};
    },[parcelKey,missingKey,!!state,state?.link?.apaczkaOrderId,state?.pending,o.updatedAt,retry]);
    return h('section',{'aria-label':'Apaczka',style:{color:'#afdf7f'}},
      h('strong',{style:{display:'block',color:'#a0cfdf',marginBottom:8}},o.shipping?.name||item.klientImie),
      h('input',{'aria-label':'Adres odbiorcy',readOnly:true,value:[o.shipping?.address1,o.shipping?.address2].filter(Boolean).join(', '),style:{...ui,width:'100%',boxSizing:'border-box',marginBottom:6}}),
      h('div',{style:{display:'grid',gridTemplateColumns:'100px minmax(0,1fr)',gap:8,marginBottom:16}},
        h('input',{'aria-label':'Kod pocztowy',readOnly:true,value:o.shipping?.postcode||'',style:{...ui,width:'100%',boxSizing:'border-box'}}),
        h('input',{'aria-label':'Miejscowość',readOnly:true,value:o.shipping?.city||'',style:{...ui,width:'100%',boxSizing:'border-box'}})),
      h('label',{style:{display:'grid',gap:6,marginBottom:12}},'Usługa dostawy:',h('select',{'aria-label':'Usługa dostawy',value:o.shippingMethod||'',disabled:true,style:{...ui,width:'100%',opacity:1}},h('option',{value:o.shippingMethod||''},o.shippingMethod||'Brak metody dostawy'))),
      locker&&h('p',null,'Paczkomat: '+(o.pickupPoint||'nie został wybrany')),
      !state&&h('button',{style:{...ui,marginLeft:8},disabled:busy,onClick:()=>run(refresh)},busy?'Sprawdzam etykietę…':'Spróbuj ponownie'),
      state&&!state.configured&&h('p',null,'Brak konfiguracji Apaczki dla tego sklepu.'),
      state?.couriers&&h('small',{style:{display:'block',color:'#a0cfdf',marginBottom:8}},'Nadanie bez podjazdu: '+['DPD','DHL'].map(carrier=>carrier+(state.couriers[carrier]?.available?' dostępny':' niedostępny')).join(' · ')),
      state?.pending&&h('p',null,'Sprawdź, czy zlecenie powstało w Apaczce. Ponowne nadanie jest wstrzymane.'),
      state?.link&&h('div',{style:{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:8}},
        h('strong',{style:{width:'100%',padding:'12px 0'}},'✅ Etykieta utworzona'),
        h('button',{style:{...ui,flex:1},disabled:busy,onClick:()=>label(false)},'🖨 Pobierz / drukuj etykietę'),
        h('button',{style:{...ui,flex:1,background:'#191735',borderColor:'#443a77'},disabled:busy,onClick:()=>label(true)},'✉ Wyślij mail')),
      state?.configured&&!state.link&&!state.pending&&!o.cancelled&&h('div',{style:{marginTop:8,display:'flex',flexDirection:'column'}},
        h('details',{style:{marginTop:16,order:2}},h('summary',null,'Mam już etykietę z Apaczki'),
          h('label',null,'Numer zlecenia Apaczki ',h('input',{style:ui,inputMode:'numeric',value:existingId,onChange:e=>setExistingId(e.target.value.trim())})),
          h('label',{style:{display:'block',margin:'8px 0'}},h('input',{type:'checkbox',checked:verified,onChange:e=>setVerified(e.target.checked)}),' Sprawdziłem odbiorcę i zamówienie na etykiecie'),
          h('button',{style:ui,disabled:busy||!verified||!/^[1-9]\d{0,15}$/.test(existingId),onClick:linkExisting},'Zapisz powiązanie')),
        item._store==='albama'&&h('form',{'aria-label':'Utwórz etykietę',style:{marginTop:12},onSubmit:e=>{e.preventDefault();if(quote&&!missing.length&&!quoteBusy)create();}},
          missing.length>0&&h('div',{role:'status',style:{color:'#ffe0a3'}},...missing.map(text=>h('p',{key:text},text))),
          missing.length>0&&h('button',{type:'button',style:ui,disabled:busy,onClick:()=>run(async()=>{if(onRefresh)await onRefresh();await refresh();})},'Odśwież dane zamówienia'),
          input('content','Opis na etykiecie','text',{required:true,maxLength:35}),
          h('div',{style:{display:'flex',gap:12,flexWrap:'wrap',margin:'12px 0'}},
            locker&&h('label',null,'Gabaryt ',h('select',{'aria-label':'Gabaryt Paczkomatu',style:ui,defaultValue:'',onChange:e=>{const height={A:8,B:19,C:41}[e.target.value];setCustomSize(e.target.value==='custom');setQuote(null);if(height)setParcel(p=>({...p,length:'64',width:'38',height:String(height)}));}},h('option',{value:''},'Wybierz A, B lub C'),...['A','B','C'].map((value,index)=>h('option',{key:value,value},value+' — do '+[8,19,41][index]+' × 38 × 64 cm')),h('option',{value:'custom'},'Własne wymiary'))),
            !locker&&h('span',{style:{...ui,cursor:'default'}},'Własny karton')),
          h('div',{style:{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12,margin:'12px 0'}},
            input('length','Długość (cm)','number',{required:true,min:1,max:64}),
            input('width','Szerokość (cm)','number',{required:true,min:1,max:64}),
            input('height','Wysokość (cm)','number',{required:true,min:1,max:64}),
            input('weight','Waga (kg)','number',{required:true,min:0.01,max:25,step:0.01})),
          h('details',{style:{fontSize:12,margin:'12px 0'}},h('summary',null,'Zawartość paczki'),h('p',null,description.full)),
          description.truncated&&h('p',{role:'status',style:{color:'#ffe0a3'}},'Limit etykiety to 35 znaków. Pełna lista pozostaje w MSH i wiadomości do pakowania.'),
          description.needsReview&&h('p',{role:'status',style:{color:'#ffe0a3'}},'Sprawdź opis: produkt bez jednoznacznego skrótu zachowuje pełną nazwę.'),
          h('p',{style:{fontSize:12}},quoteBusy?'Sprawdzam cenę i aktualny stan zamówienia…':!parcelReady(parcel)?(locker?'Wybierz gabaryt i wpisz wagę paczki — cena pojawi się automatycznie.':'Wpisz wymiary i wagę paczki — cena pojawi się automatycznie.'):'Stan zamówienia sprawdzany automatycznie przed nadaniem.'),
          quote&&h('p',null,'Cena: '+(quote.amount/100).toFixed(2).replace('.',',')+' zł brutto · '+quote.service),
          h('button',{type:'submit',style:{...ui,marginTop:8,width:'100%',fontWeight:700,padding:12,background:'#102f10'},disabled:busy||quoteBusy||!quote||missing.length>0},busy?'Tworzę etykietę…':quote?'Utwórz i przekaż · '+(quote.amount/100).toFixed(2).replace('.',',')+' zł brutto':'Utwórz i przekaż'),
          message&&!quote&&!quoteBusy&&parcelReady(parcel)&&!missing.length&&h('button',{type:'button',style:ui,onClick:()=>setRetry(n=>n+1)},'Ponów wycenę'))),
      message&&h('p',{role:'status',style:{color:'#ffe0a3'}},message),
      h('details',{style:{marginTop:16,fontSize:12}},h('summary',null,'Konto wysyłkowe i szczegóły'),
        h('a',{href:'https://konto.apaczka.pl/',target:'_blank',rel:'noopener noreferrer',style:{color:'#a0cfdf'}},'Doładuj konto w Apaczce ↗'),
        state?.link&&h('p',null,'Zlecenie '+state.link.apaczkaOrderId),
        h('p',null,'Dane odbiorcy i usługa z Shopify. Nadanie własne, bez zamawiania podjazdu.')));
  }
  async function collectLabels(selected,all,shipments,key,fetcher=fetch){
    if(!selected.length||selected.length>20)throw Error('Zaznacz od 1 do 20 zamówień.');
    const map=new Map(all.map(i=>[identity(i),i]));const files=[],errors=[];
    for(const id of [...new Set(selected)]){const i=map.get(id);if(!i){errors.push(id+': zamówienie jest niedostępne');continue;}
      try{files.push(await readLabel(i,shipments,key,fetcher));}catch(e){errors.push(sourceName(i)+' · '+(i._shopifyOrder?.number||i.allegroOrderId)+': '+e.message);}
    }
    if(errors.length){const e=Error('Nie zebrano kompletu etykiet:\n'+errors.join('\n'));e.errors=errors;throw e;}return files;
  }
  function download(file){const bytes=Uint8Array.from(atob(file.content),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  const ui={background:'#102336',color:'#deedf5',border:'1px solid #31506a',borderRadius:7,padding:'7px 10px',cursor:'pointer'};
  const shippingUi={background:'#0a1a0a',color:'#a0cfdf',border:'1px solid #2a4a2a',borderRadius:5,padding:'8px 10px',font:'inherit',cursor:'pointer'};
  function ShopLabelDialog({item,keyProvider,onForward,onRefresh,onCreated,status,onClose}){
    const R=root.React,h=R.createElement,[busy,setBusy]=R.useState(false),ref=R.useRef(null);
    R.useEffect(()=>{const previous=root.document?.activeElement;ref.current?.focus();return()=>previous?.focus?.();},[]);
    const close=()=>{if(!busy)onClose();};
    const panel=h('div',{style:{position:'fixed',inset:0,background:'rgba(0,0,0,.75)',zIndex:1990,display:'flex',alignItems:'center',justifyContent:'center',padding:12},onClick:e=>{if(e.target===e.currentTarget)close();}},
      h('div',{role:'dialog','aria-modal':true,'aria-label':'Generuj etykietę — '+sourceName(item)+' '+item._shopifyOrder.number,tabIndex:-1,ref,onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();close();}},style:{background:'#0c1a0c',border:'1px solid #3a7a3a',borderRadius:12,padding:24,width:'min(520px,100%)',fontFamily:'ui-monospace, SFMono-Regular, Consolas, monospace',fontSize:14,lineHeight:1.35,maxWidth:'95vw',maxHeight:'90vh',overflowY:'auto',boxSizing:'border-box',color:'#afdf7f'}},
        h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:16}},
          h('strong',null,'📦 Generuj etykietę'),h('button',{'aria-label':'Zamknij okno etykiety',disabled:busy,onClick:close,style:shippingUi},'✕')),
        h('p',{style:{fontSize:12,color:'#7a9a7a'}},sourceName(item)+' · '+item._shopifyOrder.number),
        h(ApaczkaControls,{item,keyProvider,onForward,onRefresh,onCreated,status,onBusy:setBusy}),
        h('button',{disabled:busy,onClick:close,style:{...shippingUi,marginTop:16,width:'100%'}},'Zamknij')));
    return root.ReactDOM?.createPortal&&root.document?.body?root.ReactDOM.createPortal(panel,root.document.body):panel;
  }
  function Pager({total,shown,pageKey,queue}){const h=root.React.createElement;return total>50&&h('div',{'aria-label':'Wyświetlanie zamówień',style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',padding:'12px 0'}},h('span',null,'Wyświetlono '+shown+' z '+total+' zamówień. Wyszukiwanie obejmuje całą listę.'),shown<total&&h('button',{style:ui,onClick:()=>queue.more(pageKey)},'Pokaż kolejne '+Math.min(50,total-shown)),shown>50&&h('button',{style:ui,onClick:()=>queue.less(pageKey)},'Pokaż pierwsze 50'));}
  function SourceBadge({item}){return root.React.createElement('span',{style:{...ui,cursor:'default',fontWeight:700,fontSize:12,whiteSpace:'nowrap',background:item._isShopify?'#123b36':'#2b2549'},title:item._isShopify?'Sklep internetowy':'Konto Allegro'},sourceName(item));}
  function LabelCheckbox({item,queue}){return root.React.createElement('input',{type:'checkbox','aria-label':'Zaznacz zamówienie: '+sourceName(item)+' '+(item._shopifyOrder?.number||item.allegroOrderId),title:'Zaznacz do usunięcia, pobrania etykiety lub przekazania',checked:queue.selection.includes(identity(item)),onChange:()=>queue.toggle(identity(item)),style:{width:18,height:18,accentColor:'#b59aff'}});}
  function Toolbar({queue,trash,all,shipments,keyProvider,onForward,tracking}){
    const R=root.React,h=R.createElement,[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState(''),[expanded,setExpanded]=R.useState(false);
    async function labels(forward){setBusy(true);setMessage('Pobieram etykiety…');try{const files=await collectLabels(queue.selection,all,shipments,keyProvider());const selected=all.filter(item=>queue.selection.includes(identity(item)));if(forward)onForward(files,packingNote(selected),labelFileRefs(selected),selected);else files.forEach(download);setMessage('Pobrano '+files.length+' etykiet.');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
    const selected=queue.selection.length;
    return h('section',{'aria-label':'Narzędzia zamówień',className:'msh-order-tools',style:{padding:'8px 10px',background:'#0e1b2a',border:'1px solid #284159',borderRadius:8,marginBottom:10}},
      h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}},
        h('button',{style:ui,disabled:queue.loading,onClick:queue.refresh},queue.loading?'Pobieram sklepy…':'Odśwież sklepy'),
        h('button',{type:'button',style:ui,'aria-expanded':expanded,onClick:()=>setExpanded(v=>!v)},(expanded?'▾ ':'▸ ')+'Status synchronizacji i nadań'),
        tracking&&h('span',{style:{fontSize:12,color:'#a3bccd'}},'Do nadania: '+tracking.counts.waiting+' · Częściowo: '+tracking.counts.partial+' · Niepotwierdzone: '+tracking.counts.unknown)),
      expanded&&h('div',{style:{marginTop:10}},
        h('div',{style:{display:'flex',gap:7,flexWrap:'wrap'}},...Object.entries(STORES).map(([s,c])=>{const info=queue.sources[s];return h('span',{key:s,style:{...ui,cursor:'default',fontSize:12,color:info?.ok===false?'#ffb99e':'#bddccf'}},'S · '+c.label+': '+(!info?'sprawdzam…':info.ok?info.count+' odebranych'+(!info.connected?' · import niepołączony':''):info.error+' · zachowano poprzednią listę'));})),
        h(root.MSHCarrierTracking.Panel,{tracking})),
      selected>0&&h('div',{className:'msh-batch-active',style:{display:'flex',gap:8,flexWrap:'wrap',marginTop:8,alignItems:'center'}},
        h('strong',null,'Zaznaczone: '+selected),
        h('button',{style:ui,disabled:busy,onClick:()=>labels(false)},'Pobierz zaznaczone PDF'),
        h('button',{style:ui,disabled:busy,onClick:()=>labels(true)},'Przekaż etykiety…'),
        h('button',{style:ui,disabled:busy,onClick:queue.clear},'Odznacz zamówienia')),
      trash&&h(root.MSHOrderTrash.Controls,{trash,queue,all}),
      message&&h('p',{role:'status',style:{whiteSpace:'pre-wrap',color:'#ffe0a3',fontSize:13}},message));
  }
  function ShopRow({item,queue,status,onStatus,keyProvider,onForward,onCreated,trackingResult}){
    const h=root.React.createElement,[labelOpen,setLabelOpen]=root.React.useState(false),o=item._shopifyOrder,cfg=STORES[item._store],opened=queue.opened===identity(item);
    return h('article',{className:'msh-order-card msh-shop-order',style:{border:'1px solid #31566a',borderRadius:9,margin:'8px 0',padding:12,background:'#102530'}},
      h('div',{style:{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}},h(LabelCheckbox,{item,queue}),h(SourceBadge,{item}),h('strong',null,o.number),h('span',null,item.klientImie||'Brak danych odbiorcy'),h('span',null,Number.isFinite(Number(o.amount))?Number(o.amount).toFixed(2)+' '+o.currency:'Brak kwoty'),h('span',null,o.cancelled?'Anulowane':status),h(root.MSHCarrierTracking.Badge,{result:trackingResult}),
        h('button',{style:ui,onClick:()=>queue.setOpened(opened?'':identity(item))},opened?'Zwiń obsługę':'Produkty, realizacja i etykiety'),
        h('button',{style:ui,onClick:()=>setLabelOpen(true)},'Etykieta'),
        !o.cancelled&&h('select',{'aria-label':'Status '+sourceName(item)+' '+o.number,value:status,onChange:e=>onStatus(item.allegroOrderId,e.target.value,true),style:ui},...['Nowe','W realizacji','Wstrzymano','Problem','Wysłano'].map(s=>h('option',{key:s,value:s},s)))),
      h('p',{style:{color:'#bdd1d8',fontSize:13}},item.offerNames),
      labelOpen&&h(ShopLabelDialog,{item,keyProvider,onForward,onRefresh:queue.refresh,onCreated,status,onClose:()=>setLabelOpen(false)}),
      opened&&h('div',null,
        h('a',{href:'https://admin.shopify.com/store/'+cfg.admin+'/orders/'+encodeURIComponent(o.id),target:'_blank',rel:'noopener noreferrer',style:{color:'#9de3ed'}},'Sprawdź bieżące zamówienie w Shopify ↗'),
        item._store!=='albama'&&h('iframe',{id:'shopify-store-frame',src:'./shopify-zamowienia.html?v=20261127-queue&store='+item._store+'&order='+encodeURIComponent(o.id)+'&work=1',title:'Obsługa '+sourceName(item)+' '+o.number,style:{width:'100%',height:'76vh',border:0,borderRadius:8,marginTop:10}})));
  }
  root.MosquitoUnified={STORES,sourceName,identity,normalize,matchesSource,pageRows,readInbox,readLabel,collectLabels,packingNote,useQueue,SourceBadge,LabelCheckbox,Toolbar,ShopRow,Pager,cosmeticCode,cosmeticLabel,apaczkaMissing,shouldStartProcessing,pendingInvoiceOrders,parcelReady,labelFileName,labelFileRefs,processingOrderIds};
})(typeof window!=='undefined'?window:globalThis);

// Allegro titles remain intact; packing codes never decide the product's identity.
(function(root){
  const fold=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
  function title(p){
    const name=p.nazwa||p.title||p.name||p.offer?.name||'';
    const variant=p.variantTitle||p.wariant||p.variant||'';
    const details=typeof variant==='string'&&variant!=='Default Title'?variant:'';
    return [name,details&&!fold(name).includes(fold(details))?details:''].filter(Boolean).join(' · ');
  }
  function lines(order){
    if(order.pozycje?.length)return order.pozycje.map(p=>({...p,title:title(p),quantity:Number(p.ilosc??p.quantity??1)}));
    if(order.lineItems?.length)return order.lineItems.map(p=>({...p,title:title(p),quantity:Number(p.quantity??1)}));
    return [{title:order.offerNames||'',quantity:Number(order.totalQuantity??order.quantity??1)}];
  }
  function kind(text){
    const n=fold(text);
    if(/moskitier/.test(n)&&!/worecz|worek|siatka do|uszczelk|naroznik/.test(n))return 'mosquito';
    if(/\b(?:mata|maty|podkladka)\b/.test(n)&&/poliwegl|polycarb|policarbon|\bpc\b|\bnie\s+pcv\b/.test(n)&&!/prysznic|lazienk|wann|kapiel|masaz/.test(n))return 'pc';
    if(/miekk\w*\s+szkl/.test(n))return 'pvc';
    if(!/mata|maty|podkladka/.test(n))return 'other';
    if(/prysznic|lazienk|wann|kapiel|masaz/.test(n))return 'shower';
    if(/\bpcv\b|\bpvc\b|polichlorek/.test(n))return 'pvc';
    if(/poliweglan|\bpc\b|krzes|fotel/.test(n))return 'pc';
    return 'mat';
  }
  function details(text){
    const n=fold(text),size=text.match(/\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*(?:mm|cm|m)?/i)?.[0];
    const thickness=text.match(/\d+(?:[.,]\d+)?\s*mm\b/i)?.[0];
    const colors=text.match(/\b(?:bia[łl][a-ząćęłńóśźż]*|czarn[a-ząćęłńóśźż]*|szar[a-ząćęłńóśźż]*|grafit[a-ząćęłńóśźż]*|antracyt[a-ząćęłńóśźż]*|niebies[a-ząćęłńóśźż]*|granat[a-ząćęłńóśźż]*|zielon[a-ząćęłńóśźż]*|be[żz][a-ząćęłńóśźż]*|br[ąa]z[a-ząćęłńóśźż]*|r[oó][żz][a-ząćęłńóśźż]*|czerwon[a-ząćęłńóśźż]*|transparent[a-ząćęłńóśźż]*|przezroczyst[a-ząćęłńóśźż]*|turkus[a-ząćęłńóśźż]*|kremow[a-ząćęłńóśźż]*|fiolet[a-ząćęłńóśźż]*|[żz][oó][łl]t[a-ząćęłńóśźż]*)\b/gi)||[];
    // Unknown colour/model is retained in the complete title, never silently dropped.
    return size&&colors.length?[...new Set([size,thickness,...colors].filter(Boolean))].join(' '):text;
  }
  function matDescription(order){
    const rows=lines(order);if(!rows.some(r=>['shower','pvc','pc','mat'].includes(kind(r.title))))return null;
    return rows.map(r=>{
      const k=kind(r.title),count=Number.isSafeInteger(r.quantity)&&r.quantity>0?r.quantity:'?';
      if(k==='pc'){
        const units=root.MosquitoShopify.matUnits(r);
        if(units.unknown)return count+' × '+r.title;
        return [units.small?units.small+' ss':'',units.large?units.large+' BS':''].filter(Boolean).join(' ');
      }
      if(k==='mosquito')return count+' × '+r.title;
      if(k==='shower')return count+' '+showerCode(r.title);
      if(k==='mat'&&/\bpiank\w*/.test(fold(r.title))){
        const n=fold(r.title),pack=n.match(/\b(\d+)\s*szt\w*\b/),units=pack?Number(pack[1]):1;
        const color=matColor(n);
        if(count!=='?'&&color&&Number.isInteger(units)&&units>0)return (count*units)+' MP. '+color;
      }
      if(k==='pvc'){
        const code=softGlassCode(r);
        return (count===1?'':count+'x ')+(code||'Miękkie szkło — '+r.title);
      }
      return count+' × '+({pvc:'PCV',mat:'MATA'}[k]||'')+' '+details(r.title);
    }).join('; ');
  }
  function softGlassCode(line){
    const text=title(line),variant=line.variantTitle||line.wariant||line.variant||'';
    const selected=typeof variant==='string'&&variant!=='Default Title'?variant:'';
    function finish(value){
      const n=fold(value),clear=/bezbarwn|przezroczyst|transparent|\bclear\b/.test(n),dark=/ciemn|dymion|smok/.test(n),mat=/matow|\bmatt?\b/.test(n);
      if(clear&&(dark||mat))return '';
      return dark?'C':mat?'M':clear?'B':'';
    }
    function dimensions(value){
      const n=fold(value).replace(/[×х*]/g,'x'),num='(\\d+(?:[.,]\\d+)?)',unit='(mm|cm|m)?';
      if(/\d\s*(?:mm|cm|m)?\s*x\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)?\s*x\s*\d/.test(n))return '';
      const cm=(v,u)=>{const a=Number(v.replace(',','.'))*(u==='m'?100:u==='mm'?0.1:1);return a>0&&a<=1000?String(Number(a.toFixed(4))):'';};
      const pairs=[...n.matchAll(new RegExp(num+'\\s*'+unit+'\\s*x\\s*'+num+'\\s*'+unit+'\\b','g'))].map(m=>[cm(m[1],m[2]||m[4]),cm(m[3],m[4]||m[2])]);
      if(pairs.some(p=>!p[0]||!p[1]))return '';
      const unique=[...new Set(pairs.map(p=>p.join('x')))];if(unique.length>1)return '';
      const round=/okrag|\bkolo\b|\bkola\b|srednic|\bfi\s*\d|[ø⌀]/.test(n);
      if(round){
        if(pairs.length&&pairs[0][0]!==pairs[0][1])return '';
        const diameter=n.match(new RegExp('(?:\\bfi|[ø⌀]|srednica|srednicy)\\s*[:=]?\\s*'+num+'\\s*'+unit+'\\b'));
        if(diameter){const d=cm(diameter[1],diameter[2]);return d?'fi'+d:'';}
        if(unique.length===1)return 'fi'+pairs[0][0];
        const sizes=[...n.matchAll(new RegExp(num+'\\s*(cm|m)\\b','g'))].map(m=>cm(m[1],m[2]));
        const values=[...new Set(sizes)];return values.length===1&&values[0]?'fi'+values[0]:'';
      }
      return unique[0]||'';
    }
    const type=finish(selected)||finish(text),size=dimensions(selected)||dimensions(text);
    return type&&size?'MS.'+type+'.'+size:'';
  }
  function parcel(order){
    const rows=lines(order),kinds=rows.map(r=>kind(r.title)),only=k=>kinds.length&&kinds.every(x=>x===k);
    if(only('shower'))return {length:50,width:8,height:8,weight:'',note:'Mata łazienkowa: kartonik około 50 × 8 × 8 cm. Sprawdź spakowane zamówienie i podaj wagę.'};
    if(only('pvc'))return {length:110,width:10,height:10,weight:2,note:'PCV: dotychczasowy karton jak SS. Sprawdź wagę i wymiary gotowej paczki.'};
    if(kinds.some(k=>['shower','pvc','mat'].includes(k)))return {length:'',width:'',height:'',weight:'',note:'Podaj wymiary i wagę całej paczki. Mat prysznicowych ani zamówienia mieszanego nie liczymy jak SS.'};
    return null;
  }
  function quantityCheck(order,production){
    const rows=lines(order).filter(r=>kind(r.title)==='mosquito');
    const valid=rows.length&&rows.every(r=>Number.isSafeInteger(r.quantity)&&r.quantity>0);
    const purchased=valid?rows.reduce((n,r)=>n+r.quantity,0):null;
    const manufactured=(production?.pozycje||[]).reduce((n,p)=>n+Number(p.ilosc??1),0);
    const ddz=rows.length>0&&rows.every(r=>/dopasuj|dotnij|\bddz\b/.test(fold(r.title)));
    return {purchased,manufactured,matches:!ddz||purchased===null||purchased===manufactured,ddz};
  }
  function matColor(n){
    const colors=[[/szar/,'szar'],[/krem|ecru/,'krem'],[/bial|biel/,'biel'],[/czarn/,'czar'],[/niebies/,'nieb'],[/bezow/,'bez'],[/zielon/,'ziel'],[/rozow/,'roz'],[/grafit/,'graf'],[/granat/,'gran'],[/turkus/,'turk'],[/braz/,'braz']];
    return colors.find(([pattern])=>pattern.test(n))?.[1]||'';
  }
  function showerCode(text){
    const n=fold(text),type=/masaz|masuj|\bmas\b/.test(n)?'MAS':/duz\w*\s+(?:dziur|otwor)|\bdd\b|\b36\s*[x×]\s*69\b/.test(n)?'DD':/(?:drobn|mal)\w*\s+(?:dziur|otwor)|\bm\b/.test(n.replace(/\d+\s*m\b/g,''))?'M':'';
    const color=matColor(n);
    return type&&color?type+'. '+color:'Mata łazienkowa - '+text;
  }
  function specialCode(text){
    const n=fold(text);
    if(/\bpomad\w*/.test(n)&&/\b(?:silver|silv)\b|srebrn/.test(n)&&!/brod|zestaw/.test(n))return 'p wł mocna';
    if(/ramk\w*.*\bowz\b/.test(n)&&/\ba4\b/.test(n))return 'OWZ A4';
    return '';
  }
  function ddzPositions(order,parse){
    if(!order.pozycje?.length)return [];
    const rows=lines(order);
    if(!rows.every(r=>kind(r.title)==='mosquito'&&/dopasuj|dotnij|\bddz\b/.test(fold(r.title))&&Number.isSafeInteger(r.quantity)&&r.quantity>0))return [];
    const parsed=rows.map(r=>{const p=parse(r.title);return p?{...p,ilosc:r.quantity}:null;});
    return parsed.every(Boolean)?parsed:[];
  }
  root.MSHOrderProducts={title,lines,kind,showerCode,specialCode,softGlassCode,matDescription,parcel,quantityCheck,ddzPositions,frameQuantity:order=>{const q=quantityCheck(order);return q.ddz?q.purchased||1:1;},display:order=>lines(order).map(r=>r.quantity+' × '+r.title).join('\n')};
})(typeof window!=='undefined'?window:globalThis);
