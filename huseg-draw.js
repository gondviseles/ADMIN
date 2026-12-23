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
 el('h4',box,'Nyeremények');el('p',box,'Gondoljon egy dobozra 100 cédulával. Írja be, hogy 100 pörgetésből hányszor jöjjön ki az adott sor; az összegnek pontosan 100-nak kell lennie. Példa: „10 pont” = 70, „Nem nyert” = 30 → minden 100 pörgetésben pontosan 70 pont-nyerés és 30 nem nyert, véletlen sorrendben. Ha egy sor napi korlátja elfogyott vagy lejárt, a helyét a többi kapja. A tárgy nem számít bele a 100-ba: véletlen időpontban az első pörgető nyeri meg.');
 const item=p=>p.type==='item',other=p=>!item(p),lbox=el('div',box),odds=el('p',box);odds.style.cssText='white-space:pre-line;font-weight:700';let list;
 const showOdds=()=>{const sum=list().filter(other).reduce((n,p)=>n+(+p.weight||0),0);odds.textContent='Kiosztva: '+sum+' / 100'+(sum<100?' – még '+(100-sum)+' hiányzik':sum>100?' – '+(sum-100)+' darabbal több':' ✓');odds.style.color=sum===100?'#1b6b2a':'#b3261e'};
 /* a régi arányszámok átszámítása 100-ra (legalább 1 marad mindegyiknek, ami eddig is kijöhetett) */
 const to100=a=>{const u=a.map(p=>({...p})),w=u.filter(p=>other(p)&&+p.weight>0),sum=w.reduce((n,p)=>n+ +p.weight,0);if(!sum||sum===100)return u;const ex=w.map(p=>p.weight*100/sum);w.forEach((p,i)=>p.weight=Math.max(1,Math.floor(ex[i])));let d=100-w.reduce((n,p)=>n+p.weight,0);const order=w.map((p,i)=>i).sort((a,b)=>(ex[b]%1)-(ex[a]%1));for(let k=0;d>0;k++,d--)w[order[k%w.length]].weight++;while(d<0){const p=w.reduce((a,b)=>b.weight>a.weight?b:a);if(p.weight<=1)break;p.weight--;d++}return u};
 list=rows(lbox,[{k:'name',label:'Nyeremény neve'},{k:'img',label:'Kép (elhagyható)',type:'image'},{k:'type',label:'Típus',type:'select',options:[['points','Pont'],['coupon','Kupon'],['item','Tárgy'],['respin','Újrapörgetés'],['none','Nem nyert']]},
  {k:'value',label:'Érték',type:'number',show:p=>p.type==='points'||p.type==='coupon'},{k:'weight',label:'100 pörgetésből ennyiszer',type:'number',show:other},
  {k:'daily',label:'Naponta legfeljebb (db, üres: korlátlan)',type:'number',show:other},{k:'qty',label:'Darabszám',type:'number',show:item},
  {k:'from',label:'Kezdőnap (tárgynál kötelező)',type:'date'},{k:'to',label:'Zárónap (tárgynál kötelező)',type:'date'},{k:'gap',label:'Legalább ennyi nap két nyerés között',type:'number',show:item}],
  to100(c.prizes).map(p=>({...p,daily:p.daily||'',from:day(p.from),to:day(p.to),gap:(p.minGapHours||0)/24})),{add:'Új nyeremény',blank:()=>({type:'points',weight:10}),onChange:()=>showOdds()});
 showOdds();
 const msg=el('p',box);msg.style.whiteSpace='pre-wrap';
 el('button',box,'Mentés').onclick=async()=>{try{const prizes=list().map(r=>{const name=(r.name||'').trim(),type=r.type;if(!name)throw 'Minden nyereménynek adjon nevet.';
    const p={id:(type+'-'+name).toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/g,'-'),name,type,value:+r.value||0,weight:+r.weight||0,qty:+r.qty||0,daily:type==='item'?0:Math.max(0,Math.floor(+r.daily||0)),from:ms(r.from),to:ms(r.to,1),minGapHours:Math.round((+r.gap||0)*24),img:r.img||''};if(type==='item'&&!(p.qty&&p.from&&p.to>p.from))throw 'Tárgynál darab és időszak kell: '+name;if(p.from&&p.to&&p.to<p.from)throw 'A zárónap nem lehet a kezdőnap előtt: '+name;return p});
   if(!prizes.some(p=>p.type!=='item'&&p.type!=='respin'&&p.weight>0&&!p.daily&&!p.from&&!p.to))throw 'Kell legalább egy mindig elérhető sor (napi korlát és dátum nélkül), pl. „Nem nyert” vagy „Pont”.';if(!rules.value.trim())throw 'A játékszabályzat kötelező.';
   const sum=prizes.filter(other).reduce((n,p)=>n+p.weight,0);if(prizes.some(p=>other(p)&&!Number.isInteger(p.weight)))throw 'A „100 pörgetésből” mezőbe egész számot írjon.';if(sum!==100)throw 'A „100 pörgetésből” számok összege '+sum+', de pontosan 100 kell.';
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

 el('h4',box,'Extra pörgetés (teszteléshez)');el('p',box,'A tag a várakozási idő alatt is pörgethet ennyiszer. A nyeremény valódi: a pont és a kupon jóváíródik.');
 const em=inp('Tag e-mail-címe','','email'),db1=inp('Hány extra pörgetés',1,'number'),xm=el('p',box);
 el('button',box,'Extra pörgetés adása').onclick=async()=>{const u=(c.url||'').replace(/\/$/,'');if(!u){xm.textContent='Előbb adja meg a Worker címét és mentse el.';return}xm.textContent='Küldés…';
  try{const r=await fetch(u+'/extra',{method:'POST',headers:{Authorization:'Bearer '+await au.currentUser.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({email:em.value,n:+db1.value})}),j=await r.json();
   xm.textContent=r.ok?'Kész. A tagnak most '+j.extra+' extra pörgetése van (nyissa meg újra a kereket).':j.error==='Nincs ilyen.'?'A Cloudflare-ben még a régi Worker fut: töltse fel az új worker.js-t.':j.error}
  catch{xm.textContent='Nem sikerült elérni a Workert.'}};

 el('button',box,'Utolsó 100 pörgetés').onclick=async()=>{const s=await getDocs(query(collection(db,'drawAudit'),orderBy('at','desc'),limit(100)));msg.style.whiteSpace='pre-wrap';msg.textContent=s.docs.map(d=>{const x=d.data();return x.at.toDate().toISOString()+' · '+x.uid+' · '+x.prize+(x.momentId?' · '+x.momentId:'')}).join('\n')||'Még nincs.'};
}
new MutationObserver(()=>{const h=document.querySelector('#huseg-mount .hs');if(!h||!h.children.length||h.querySelector('#hd'))return;const d=el('details',h);d.id='hd';el('summary',d,'Nyereményjáték ajánlat (Napi meglepetés)');build(el('div',d)).catch(()=>el('p',d,'Nem tölthető be.'))}).observe(document.body,{childList:true,subtree:true});
