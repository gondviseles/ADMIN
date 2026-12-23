/* Nyereményjáték beállítása (Hűségprogram → Ajánlatok) */
import {getApps,initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDoc,setDoc,getDocs,collection,query,orderBy,limit} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import cfg from './firebase-config.js';
import {rows} from './sorok.js';
const app=getApps()[0]||initializeApp(cfg),au=getAuth(app),db=getFirestore(app);
const el=(t,p,x)=>{const e=document.createElement(t);if(x)e.textContent=x;p.append(e);return e};
const day=ms=>ms?new Date(ms-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10):'',ms=(d,end)=>d?new Date(d+(end?'T23:59:59':'T00:00')).getTime():0;
async function build(box){
 const c=(await getDoc(doc(db,'draw','config'))).data()||{mode:'off',title:'Napi meglepetés',cooldownHours:24,validDays:30,rulesVersion:1,rules:'',url:'',prizes:[]};
 const inp=(l,v,type='text')=>{const w=el('label',box,l),i=el(type==='area'?'textarea':'input',w);if(type==='area')i.rows=6;else i.type=type;i.value=v??'';return i};
 const mode=el('select',el('label',box,'Állapot'));[['off','Rejtett'],['timed','Időszakos'],['permanent','Tartós']].forEach(([v,l])=>el('option',mode,l).value=v);mode.value=c.mode;
 const title=inp('Játék neve',c.title),from=inp('Időszak kezdete',day(c.from),'date'),to=inp('Időszak vége',day(c.to),'date'),cd=inp('Pörgetés ennyi óránként',c.cooldownHours,'number'),vd=inp('Nyert kupon érvényes (nap)',c.validDays,'number'),url=inp('Sorsoló Worker címe',c.url,'url'),rules=inp('Játékszabályzat',c.rules,'area');
 el('h4',box,'Nyeremények');el('p',box,'Az „Esély-arányszám” nem százalék: minél nagyobb, annál gyakrabban jön ki. Példa: Pont = 9 és Nem nyert = 1 esetén 10 pörgetésből kb. 9 pont. A százalékos esélyt a lista alatt látja. A tárgyat nem az esély dönti el: véletlen időpontban az első pörgető nyeri meg.');
 const item=p=>p.type==='item',other=p=>!item(p),lbox=el('div',box),odds=el('p',box);odds.style.whiteSpace='pre-line';let list;
 const showOdds=()=>{const a=list().filter(p=>p.type!=='item'&&+p.weight>0),sum=a.reduce((n,p)=>n+ +p.weight,0);odds.textContent=a.length?'Esélyek (ha minden elérhető):\n'+a.map(p=>(p.name||'(név nélkül)')+': kb. '+Math.round(+p.weight/sum*1000)/10+'%').join('\n'):''};
 list=rows(lbox,[{k:'name',label:'Nyeremény neve'},{k:'img',label:'Kép (elhagyható)',type:'image'},{k:'type',label:'Típus',type:'select',options:[['points','Pont'],['coupon','Kupon'],['item','Tárgy'],['respin','Újrapörgetés'],['none','Nem nyert']]},
  {k:'value',label:'Érték',type:'number',show:p=>p.type==='points'||p.type==='coupon'},{k:'weight',label:'Esély-arányszám',type:'number',show:other},
  {k:'daily',label:'Naponta legfeljebb (db, üres: korlátlan)',type:'number',show:other},{k:'qty',label:'Darabszám',type:'number',show:item},
  {k:'from',label:'Kezdőnap (tárgynál kötelező)',type:'date'},{k:'to',label:'Zárónap (tárgynál kötelező)',type:'date'},{k:'gap',label:'Legalább ennyi nap két nyerés között',type:'number',show:item}],
  c.prizes.map(p=>({...p,daily:p.daily||'',from:day(p.from),to:day(p.to),gap:(p.minGapHours||0)/24})),{add:'Új nyeremény',blank:()=>({type:'points',weight:10}),onChange:()=>showOdds()});
 showOdds();
 const msg=el('p',box);msg.style.whiteSpace='pre-wrap';
 el('button',box,'Mentés').onclick=async()=>{try{const prizes=list().map(r=>{const name=(r.name||'').trim(),type=r.type;if(!name)throw 'Minden nyereménynek adjon nevet.';
    const p={id:(type+'-'+name).toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/g,'-'),name,type,value:+r.value||0,weight:+r.weight||0,qty:+r.qty||0,daily:type==='item'?0:Math.max(0,Math.floor(+r.daily||0)),from:ms(r.from),to:ms(r.to,1),minGapHours:Math.round((+r.gap||0)*24),img:r.img||''};if(type==='item'&&!(p.qty&&p.from&&p.to>p.from))throw 'Tárgynál darab és időszak kell: '+name;if(p.from&&p.to&&p.to<p.from)throw 'A zárónap nem lehet a kezdőnap előtt: '+name;return p});
   if(!prizes.some(p=>p.type!=='item'&&p.type!=='respin'&&p.weight>0&&!p.daily&&!p.from&&!p.to))throw 'Kell legalább egy mindig elérhető sor (napi korlát és dátum nélkül), pl. „Nem nyert” vagy „Pont”.';if(!rules.value.trim())throw 'A játékszabályzat kötelező.';
   const version=rules.value===c.rules?c.rulesVersion:c.rulesVersion+1;Object.assign(c,{mode:mode.value,title:title.value.trim(),from:ms(from.value),to:ms(to.value,1),cooldownHours:Math.max(1,+cd.value||24),validDays:+vd.value||30,url:url.value.trim(),rules:rules.value,rulesVersion:version,prizes});
   await setDoc(doc(db,'draw','config'),c);msg.textContent=c.mode==='off'?'Mentve. FIGYELEM: az Állapot „Rejtett”, ezért a kerék nem látszik az appban.':'Mentve. A kerék a Hűségpontok oldalon látszik'+(c.mode==='timed'?' a megadott időszakban.':'.')}catch(e){msg.textContent=typeof e==='string'?e:'Nem sikerült menteni (frissítette a szabályokat?).'}};
 el('button',box,'Nyerő időpontok generálása').onclick=async()=>{const u=url.value.trim().replace(/\/$/,'');if(!u){msg.textContent='Adja meg a Worker címét.';return}if(u!==(c.url||'').replace(/\/$/,'')){msg.textContent='Előbb nyomja meg a Mentés gombot.';return}
  let step='belépési azonosító lekérése';
  try{const token=await au.currentUser.getIdToken();step='kérés küldése';
   const r=await fetch(u+'/idopontok',{method:'POST',headers:{Authorization:'Bearer '+token}});step='válasz feldolgozása (HTTP '+r.status+')';
   const body=await r.text();let j;try{j=JSON.parse(body)}catch{throw new Error(body.slice(0,150))}
   msg.textContent=r.ok?j.created+' új időpont készült.':'A Worker válasza (HTTP '+r.status+'): '+j.error}
  catch(e){let info;try{const g=await(await fetch(u,{cache:'no-store'})).json();info='Worker verzió: '+g.verzio+', SA: '+(g.SA?'rendben':'HIÁNYZIK')+', ORIGINS: '+(g.engedelyezett?'rendben':'nincs benne '+location.origin)}catch{info='A Worker címe GET kéréssel sem válaszol.'}
   msg.textContent='Hiba – '+step+': '+e.message+'\n'+info}};

 el('button',box,'Utolsó 100 pörgetés').onclick=async()=>{const s=await getDocs(query(collection(db,'drawAudit'),orderBy('at','desc'),limit(100)));msg.style.whiteSpace='pre-wrap';msg.textContent=s.docs.map(d=>{const x=d.data();return x.at.toDate().toISOString()+' · '+x.uid+' · '+x.prize+(x.momentId?' · '+x.momentId:'')}).join('\n')||'Még nincs.'};
}
new MutationObserver(()=>{const h=document.querySelector('#huseg-mount .hs');if(!h||!h.children.length||h.querySelector('#hd'))return;const d=el('details',h);d.id='hd';el('summary',d,'Nyereményjáték ajánlat (Napi meglepetés)');build(el('div',d)).catch(()=>el('p',d,'Nem tölthető be.'))}).observe(document.body,{childList:true,subtree:true});
