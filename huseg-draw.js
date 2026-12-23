/* Nyereményjáték beállítása (Hűségprogram → Ajánlatok) */
import {getApps,initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDoc,setDoc,getDocs,collection,query,orderBy,limit} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import cfg from './firebase-config.js';
const app=getApps()[0]||initializeApp(cfg),au=getAuth(app),db=getFirestore(app);
const el=(t,p,x)=>{const e=document.createElement(t);if(x)e.textContent=x;p.append(e);return e};
const day=ms=>ms?new Date(ms-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10):'',ms=(d,end)=>{if(!d)return 0;const m=d.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/);if(!m)throw 'Hibás dátum: '+d+' (helyesen: 2026-12-22)';return new Date(m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')+(end?'T23:59:59':'T00:00')).getTime()};
async function build(box){
 const c=(await getDoc(doc(db,'draw','config'))).data()||{mode:'off',title:'Napi meglepetés',cooldownHours:24,validDays:30,rulesVersion:1,rules:'',url:'',prizes:[]};
 const inp=(l,v,type='text')=>{const w=el('label',box,l),i=el(type==='area'?'textarea':'input',w);if(type==='area')i.rows=6;else i.type=type;i.value=v??'';return i};
 const mode=el('select',el('label',box,'Állapot'));[['off','Rejtett'],['timed','Időszakos'],['permanent','Tartós']].forEach(([v,l])=>el('option',mode,l).value=v);mode.value=c.mode;
 const title=inp('Játék neve',c.title),from=inp('Időszak kezdete',day(c.from),'date'),to=inp('Időszak vége',day(c.to),'date'),cd=inp('Pörgetés ennyi óránként',c.cooldownHours,'number'),vd=inp('Nyert kupon érvényes (nap)',c.validDays,'number'),url=inp('Sorsoló Worker címe',c.url,'url'),rules=inp('Játékszabályzat',c.rules,'area');
 el('p',box,'Nyeremények, soronként: név | típus (targy, kupon, pont, semmi) | érték | súly | darab | kezdőnap | zárónap | min. időköz (nap). Tárgynál a darab, a napok és az időköz számít, a többinél az érték és a súly.');
 const T={item:'targy',coupon:'kupon',points:'pont',none:'semmi'},list=inp('',c.prizes.map(p=>[p.name,T[p.type],p.value,p.weight,p.qty,day(p.from),day(p.to),(p.minGapHours||0)/24].join(' | ')).join('\n'),'area');
 const msg=el('p',box);
 el('button',box,'Mentés').onclick=async()=>{try{const prizes=list.value.split('\n').filter(x=>x.trim()).map(line=>{const[name,t,v,w,q,f,u,g]=line.split('|').map(x=>x.trim()),type=Object.keys(T).find(k=>T[k]===t);if(!name||!type)throw 'Hibás sor: '+line;
    const p={id:(type+'-'+name).toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/g,'-'),name,type,value:+v||0,weight:+w||0,qty:+q||0,from:ms(f),to:ms(u,1),minGapHours:Math.round((+g||0)*24)};if(type==='item'&&!(p.qty&&p.from&&p.to>p.from))throw 'Tárgynál darab és időszak kell: '+name;return p});
   if(!prizes.some(p=>p.type!=='item'&&p.weight>0))throw 'Kell legalább egy súlyozott, nem tárgy nyeremény.';if(!rules.value.trim())throw 'A játékszabályzat kötelező.';
   const version=rules.value===c.rules?c.rulesVersion:c.rulesVersion+1;Object.assign(c,{mode:mode.value,title:title.value.trim(),from:ms(from.value),to:ms(to.value,1),cooldownHours:Math.max(1,+cd.value||24),validDays:+vd.value||30,url:url.value.trim(),rules:rules.value,rulesVersion:version,prizes});
   await setDoc(doc(db,'draw','config'),c);msg.textContent='Mentve, azonnal él.'}catch(e){msg.textContent=typeof e==='string'?e:'Nem sikerült menteni (frissítette a szabályokat?).'}};
 el('button',box,'Nyerő időpontok generálása').onclick=async()=>{const u=url.value.trim().replace(/\/$/,'');if(!u){msg.textContent='Adja meg a Worker címét.';return}if(u!==(c.url||'').replace(/\/$/,'')){msg.textContent='Előbb nyomja meg a Mentés gombot.';return}
  try{const r=await fetch(u+'/init',{method:'POST',headers:{Authorization:'Bearer '+await au.currentUser.getIdToken()}}),j=await r.json();msg.textContent=r.ok?j.created+' új időpont készült.':j.error}catch{msg.textContent='A Worker nem érhető el. Ellenőrizze a Cloudflare-ben, hogy az ORIGINS tartalmazza-e: '+location.origin}};
 el('button',box,'Utolsó 100 pörgetés').onclick=async()=>{const s=await getDocs(query(collection(db,'drawAudit'),orderBy('at','desc'),limit(100)));msg.style.whiteSpace='pre-wrap';msg.textContent=s.docs.map(d=>{const x=d.data();return x.at.toDate().toISOString()+' · '+x.uid+' · '+x.prize+(x.momentId?' · '+x.momentId:'')}).join('\n')||'Még nincs.'};
}
new MutationObserver(()=>{const h=document.querySelector('#huseg-mount .hs');if(!h||!h.children.length||h.querySelector('#hd'))return;const d=el('details',h);d.id='hd';el('summary',d,'Nyereményjáték ajánlat (Napi meglepetés)');build(el('div',d)).catch(()=>el('p',d,'Nem tölthető be.'))}).observe(document.body,{childList:true,subtree:true});
