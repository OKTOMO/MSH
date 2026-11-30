(function(root){
  'use strict';
  const BASE='https://allegro-autoresponder.favour-biuro.workers.dev';
  function candidates(items,shipments,statuses,isExcluded=()=>false){
    const seen=new Set();return items.filter(item=>{
      const id=item.allegroOrderId,sh=shipments[id];
      if(!id||seen.has(id)||isExcluded(item)||item._isManual||item._shopifyOrder?.cancelled||item.fulfillmentStatus==='CANCELLED'||statuses[id]==='Wysłano')return false;
      seen.add(id);
      if(!statuses[id]&&['SENT','DELIVERED'].includes(item.fulfillmentStatus))return false;
      return item._isShopify||!!(sh?.shipmentId&&sh.kontoId===item.kontoId);
    });
  }
  async function readTracking(item,shipments,key,fetcher=fetch){
    if(!key)throw Error('Brak klucza połączenia.');
    const query=new URLSearchParams();
    if(item._isShopify){query.set('source','shopify');query.set('store',item._store);query.set('id',item._shopifyOrder.id);}
    else{
      const sh=shipments[item.allegroOrderId];if(!sh?.shipmentId||sh.kontoId!==item.kontoId)throw Error('Brak etykiety tego konta.');
      query.set('source','allegro');query.set('account',item.kontoId);
      for(const id of [sh.shipmentId,...(sh.extraShipmentIds||[])])query.append('shipmentId',id);
    }
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    try{
      const response=await fetcher(BASE+'/integrations/shipping/tracking?'+query,{headers:{'x-api-key':key},cache:'no-store',signal:controller.signal});
      const result=await response.json();
      if(!response.ok||result.ok!==true)throw Error('Brak potwierdzenia przewoźnika.');
      if(!['no_label','unknown','waiting','partial','dispatched'].includes(result.state)||result.dispatched!==(result.state==='dispatched')||!Number.isInteger(result.total)||!Number.isInteger(result.accepted)||result.accepted<0||result.accepted>result.total||(result.dispatched&&(result.total<1||result.accepted!==result.total)))throw Error('Niepełny status przesyłki.');
      return result;
    }finally{clearTimeout(timer);}
  }
  function useTracking(props){
    const R=root.React,[results,setResults]=R.useState({}),[progress,setProgress]=R.useState(null),[lastCheck,setLastCheck]=R.useState('');
    const latest=R.useRef(props),busy=R.useRef(false),alive=R.useRef(true),cache=R.useRef(new Map());latest.current=props;
    const list=candidates(props.items,props.shipments,props.statuses,props.isExcluded);
    const signature=list.map(item=>item.allegroOrderId+'|'+(props.statuses[item.allegroOrderId]||'')+'|'+item.updatedAt+'|'+JSON.stringify(props.shipments[item.allegroOrderId]||{})).join(';');
    async function refresh(force=false){
      if(busy.current||document.hidden||!latest.current.keyProvider())return;
      busy.current=true;
      const current=latest.current,work=candidates(current.items,current.shipments,current.statuses,current.isExcluded).filter(item=>force||Date.now()-(cache.current.get(item.allegroOrderId+'|'+(current.statuses[item.allegroOrderId]||''))||0)>300000);
      let next=0,done=0;
      if(alive.current)setProgress({done,total:work.length});
      async function worker(){
        while(alive.current&&!document.hidden&&next<work.length){
          const item=work[next++],id=item.allegroOrderId;
          let result;try{result=await readTracking(item,current.shipments,latest.current.keyProvider());}catch{result={state:'unknown',dispatched:false,total:0,accepted:0,checkedAt:new Date().toISOString()};}
          cache.current.set(id+'|'+(current.statuses[id]||''),Date.now());
          if(!alive.current)break;
          setResults(old=>({...old,[id]:result}));
          if(result.dispatched&&!['Wstrzymano','Problem','Wysłano'].includes(latest.current.statuses[id]))latest.current.onDispatched(id);
          done++;setProgress({done,total:work.length});
        }
      }
      try{await Promise.all([worker(),worker(),worker()]);if(alive.current)setLastCheck(new Date().toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}));}
      finally{busy.current=false;if(alive.current)setProgress(null);}
    }
    R.useEffect(()=>{alive.current=true;const tick=()=>refresh(),timer=setInterval(tick,300000);document.addEventListener('visibilitychange',tick);return()=>{alive.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',tick);};},[]);
    R.useEffect(()=>{const timer=setTimeout(()=>refresh(),900);return()=>clearTimeout(timer);},[signature]);
    const active=new Set(list.map(item=>item.allegroOrderId)),counts={waiting:0,partial:0,unknown:0};
    for(const [id,result] of Object.entries(results))if(active.has(id)&&Object.hasOwn(counts,result.state))counts[result.state]++;
    return {results,counts,progress,lastCheck,refresh:()=>refresh(true)};
  }
  function Panel({tracking}){
    const h=root.React.createElement;if(!tracking)return null;
    return h('div',{'aria-label':'Przyjęcie paczek przez przewoźnika',style:{marginTop:10,paddingTop:10,borderTop:'1px solid #284159',fontSize:13}},
      h('strong',null,'Nadania u przewoźników'),
      h('span',{style:{marginLeft:8}},'Czekają na nadanie: '+tracking.counts.waiting+' · Częściowo nadane: '+tracking.counts.partial+' · Brak potwierdzenia: '+tracking.counts.unknown),
      h('button',{type:'button',disabled:!!tracking.progress,onClick:tracking.refresh,style:{marginLeft:8,padding:'6px 9px',cursor:'pointer'}},tracking.progress?'Sprawdzam '+tracking.progress.done+'/'+tracking.progress.total:'Sprawdź nadania'),
      h('p',{style:{margin:'6px 0',color:'#a3bccd'}},'Po przyjęciu wszystkich paczek zamówienie przechodzi do Zrealizowane. Automatyczna kontrola przy otwartej aplikacji co 5 minut.'+(tracking.lastCheck?' Ostatnie sprawdzenie: '+tracking.lastCheck+'.':'')));
  }
  function Badge({result}){if(!result)return null;const h=root.React.createElement,text={waiting:'Czeka na nadanie',partial:'Nadano '+result.accepted+'/'+result.total+' paczek',unknown:'Nadanie niepotwierdzone',dispatched:'Przyjęte przez przewoźnika',no_label:'Bez etykiety'}[result.state];return h('span',{style:{fontSize:12,color:result.dispatched?'#9bddbd':'#ffd18b'},title:'Ostatnie sprawdzenie: '+(result.checkedAt||'')},text);}
  root.MSHCarrierTracking={candidates,readTracking,useTracking,Panel,Badge};
})(typeof window==='object'?window:globalThis);
