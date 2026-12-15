(function(root){'use strict';
 const cosmetic=/zestaw.*(?:włos|wlos|brod)|olej(?:ek|ki)\b|pomad|szampon|odżyw|odzyw|balsam|mgiełk|mgielk|tattoo|tatuaż|tatuaz|krem|pre.?styl|perfum|dezodorant|(?:żel|zel|pasta|wosk|peeling).*(?:włos|wlos|brod|twarz|ciał|cial)/iu;
 function names(item){
  if(item?._shopifyOrder?.items?.length)return item._shopifyOrder.items.map(p=>p.title||'');
  if(item?.offerNames)return String(item.offerNames).split(/,\s+/);
  const rows=item?.pozycje||item?._linkedOrder?.pozycje||[];
  return rows.map(p=>p.nazwa||p.name||p.title||(p.szerokosc||p.wysokosc?'moskitiera':'' )).filter(Boolean);
 }
 function kind(item){const n=names(item);if(!n.length)return 'other';const flags=n.map(n=>cosmetic.test(n));return flags.every(Boolean)?'cosmetics':flags.some(Boolean)?'mixed':'other';}
 function select(items,cfg={}){
  const kinds=new Set(items.map(kind));
  if(!items.length||kinds.has('mixed')||kinds.size>1)return{to:'',hint:'Różne grupy produktów — wybierz odbiorcę etykiet.'};
  if(kinds.has('cosmetics'))return{to:cfg.emailKosmetyki||'',hint:cfg.emailKosmetyki?'':'Brak zapisanego odbiorcy etykiet kosmetyków.'};
  return{to:cfg.emailProdukcji||'biuro@superis.pl',hint:''};
 }
 function preview(next,cfg,imports=[]){
  if(!next?.imp)return next;
  const items=next._labelItems||next._batchImps||next._batchOrders?.map(o=>imports.find(i=>i.allegroOrderId===o.allegroOrderId)||o)||[next.imp];
  const selected=select(items,cfg);
  return{...next,to:selected.to,_recipientHint:selected.hint};
 }
 root.MSHLabelRecipients={kind,select,preview};
 if(typeof module!=='undefined')module.exports=root.MSHLabelRecipients;
})(typeof window==='object'?window:globalThis);

