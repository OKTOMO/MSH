(function(root){'use strict';
 const allowed=['title','images','description','parameters','ean','price','stock','producer','safety'];
 const clone=x=>x===undefined?null:JSON.parse(JSON.stringify(x));
 const text=x=>String(x??'').normalize('NFKC').trim();
 const fold=x=>text(x).toLocaleLowerCase('pl');
 function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x??null);}
 function normalize(raw,account){
  if(!raw||!/^\d{1,24}$/.test(String(raw.id||''))||!account)throw Error('Nieprawidłowa oferta.');
  const products=Array.isArray(raw.productSet)?raw.productSet:[];
  const params=raw.parameters||[];
  const eans=[...new Set(products.flatMap(p=>(p.product?.parameters||[]).filter(p=>String(p.id)==='225693').flatMap(p=>p.values||[])).map(text).filter(Boolean))].sort();
  const productIds=products.map(p=>({id:p.product?.id||null,quantity:p.quantity?.value??1}));
  const variant=products.map(p=>({id:p.product?.id||null,quantity:p.quantity?.value??1,parameters:(p.product?.parameters||[]).map(v=>({id:v.id,values:v.values||[],valuesIds:v.valuesIds||[]})).sort((a,b)=>String(a.id).localeCompare(String(b.id)))}));
  return {account,id:String(raw.id),title:text(raw.name),sku:text(raw.external?.id),category:String(raw.category?.id||''),status:raw.publication?.status||'UNKNOWN',
   images:(raw.images||[]).map(i=>typeof i==='string'?i:i.url).filter(Boolean),description:clone(raw.description||{sections:[]}),parameters:clone(params),ean:eans,productIds,variant,
   price:clone(raw.sellingMode?.price),stock:raw.stock?.available??null,
   producer:clone(products.map(p=>p.responsibleProducer??null)),safety:clone(products.map(p=>({responsiblePerson:p.responsiblePerson??null,safetyInformation:p.safetyInformation??null}))),
   policies:clone({delivery:raw.delivery,afterSalesServices:raw.afterSalesServices,location:raw.location,payments:raw.payments,taxSettings:raw.taxSettings}),updatedAt:raw.updatedAt||null,
   fetchedAt:raw._mshFetchedAt||null};
 }
 function identity(o){return o.account+':'+o.id;}
 function compatible(a,b){
  if(!a.category||a.category!==b.category)return false;
  // Only an identical catalogue composition can be matched automatically.
  // EAN/SKU alone are suggestions; they do not prove dimensions/colour/thickness.
  return a.productIds.length>0&&a.productIds.every(p=>p.id)&&canonical(a.productIds)===canonical(b.productIds)&&canonical(a.variant)===canonical(b.variant);
 }
 function matchOffers(sources,targets,manual={}){
  if(new Set(sources.map(identity)).size!==sources.length||new Set(targets.map(identity)).size!==targets.length)throw Error('Powtórzone oferty w odczycie.');
  if(sources.some(s=>targets.some(t=>identity(s)===identity(t))))throw Error('Źródło i cel muszą być na różnych kontach.');
  const rows=sources.map(s=>{
   const chosen=manual[identity(s)];
   if(chosen){const t=targets.find(t=>identity(t)===chosen);return {source:s,target:t||null,candidates:t?[t]:[],method:'manual',state:t?'review':'invalid',reason:t?'Ręczne przypisanie — sprawdź wariant.':'Brak wskazanej oferty docelowej.'};}
   const catalog=targets.filter(t=>compatible(s,t));
   if(catalog.length===1)return {source:s,target:catalog[0],candidates:catalog,method:'catalog',state:'matched',reason:'Zgodna kategoria i skład produktów katalogowych.'};
   if(catalog.length>1)return {source:s,target:null,candidates:catalog,method:'catalog',state:'ambiguous',reason:'Kilka ofert tego samego produktu, w tym możliwe szkice lub zakończone.'};
   const ean=targets.filter(t=>s.ean.length&&canonical(s.ean)===canonical(t.ean));
   const sku=targets.filter(t=>s.sku&&fold(s.sku)===fold(t.sku));
   const candidates=[...new Map([...ean,...sku].map(t=>[identity(t),t])).values()];
   return {source:s,target:null,candidates,method:ean.length?'ean':sku.length?'sku':'none',state:candidates.length?'review':'missing',reason:candidates.length?'EAN lub SKU wymaga potwierdzenia wariantu.':'Nie znaleziono odpowiednika; nowa oferta nie zostanie utworzona.'};
  });
  const used=new Map();for(const r of rows)if(r.target)used.set(identity(r.target),(used.get(identity(r.target))||0)+1);
  for(const r of rows)if(r.target&&used.get(identity(r.target))>1){r.state='ambiguous';r.reason='Kilka źródeł wskazuje ten sam cel.';}
  return rows;
 }
 function differences(source,target,fields){return fields.filter(f=>canonical(source[f])!==canonical(target[f])).map(field=>({field,before:clone(target[field]),after:clone(source[field])}));}
 function preparePlan(rows,fields=['images','description'],now=new Date().toISOString()){
  if(!Array.isArray(fields)||!fields.length||fields.some(f=>!allowed.includes(f))||new Set(fields).size!==fields.length)throw Error('Wybierz prawidłowe pola.');
  const operations=[],blocked=[],usedTargets=new Set();
  for(const r of rows){
   if(!r.target||r.state!=='matched'){blocked.push({sourceId:identity(r.source),state:r.state,reason:r.reason});continue;}
   if(r.source.account===r.target.account)throw Error('Źródło i cel muszą być różnymi kontami.');
   if(usedTargets.has(identity(r.target)))throw Error('Plan wskazuje ten sam cel więcej niż raz.');usedTargets.add(identity(r.target));
   const changes=differences(r.source,r.target,fields);
   operations.push({source:{account:r.source.account,id:r.source.id,title:r.source.title},target:{account:r.target.account,id:r.target.id,title:r.target.title,status:r.target.status},
    state:changes.length?'proposed':'unchanged',changes,
    baseline:canonical(r.target),sourceBaseline:canonical(r.source),protectedPolicies:clone(r.target.policies),matchMethod:r.method});
  }
  return {schemaVersion:1,kind:'MSH_LOCAL_OFFER_PROPOSAL',createdAt:now,executable:false,notice:'Podgląd lokalny. Wykonanie wymaga świeżej weryfikacji i zatwierdzenia na serwerze.',fields:[...fields],operations,blocked};
 }
 const api={allowed,canonical,normalize,identity,compatible,matchOffers,differences,preparePlan};
 root.MSHOfferCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='object'?window:globalThis);
