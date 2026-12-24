import {initializeApp,getApps} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDoc,updateDoc,setDoc,deleteDoc,getDocs,writeBatch,collection,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import cfg from './firebase-config.js';
import push from './push-config.js';
const db=getFirestore(getApps()[0]||initializeApp(cfg));
const el=(t,p,x,c)=>{const e=document.createElement(t);if(x)e.textContent=x;if(c)e.className=c;p&&p.append(e);return e};
/* Kártyaszám: a fiókazonosítóból képzett 9 jegyű szám (az oldalon és az adminban ugyanez a képlet). */
const cardNo=async id=>{const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('GY:'+id)));return String(h.slice(0,6).reduce((n,b)=>n*256+b,0)%1e9).padStart(9,'0')},showNo=n=>n.replace(/(...)(?=.)/g,'$1 ');
const P={scan:'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M7 8v8M11 8v8M14 8v8M17 8v8',users:'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 010 7M22 21c0-3-1-5-4-6',gift:'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C5 7 7 1 12 7c5-6 7 0 0 0',doc:'M6 3h9l4 4v14H6zM9 11h7M9 15h7',home:'M3 11l9-8 9 8M5 10v11h14V10',cog:'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3'};
el('style',document.head,`.gyt{display:flex;flex-direction:row;flex-wrap:wrap;gap:8px;width:100%;margin:0 0 14px}.gyt button{display:flex;align-items:center;gap:8px;border:0;border-radius:14px;padding:11px 16px;font-weight:700;cursor:pointer;background:color-mix(in srgb,var(--c) 14%,transparent);color:inherit}.gyt svg{width:20px;height:20px;color:var(--c)}.gyt .on{background:var(--c);color:#fff}.gyt .on svg{color:#fff}
.gyd{border:0;border-radius:22px;padding:22px;width:min(92vw,420px);box-shadow:0 20px 60px #0006;background:Canvas;color:CanvasText}.gyd::backdrop{background:#0008}.gyd label{display:block;margin:10px 0;font-weight:600}.gyd input,.gyp input,.gyp select{display:block;box-sizing:border-box;width:100%;margin:5px 0;padding:11px;border-radius:12px;border:1px solid #8886;font:inherit}.gyd div{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.gyd button,.gyp button{border:0;border-radius:99px;padding:11px 18px;font-weight:700;cursor:pointer;background:#1b6b2a;color:#fff}.gyd button.g,.gyp button.g{background:#8882;color:inherit}.gyp button:disabled{opacity:.4}.gyp section{border-radius:20px;padding:16px;margin:10px 0;background:#1b6b2a14;border:1px solid #1b6b2a40}.gyp video{width:100%;max-width:420px;border-radius:16px;display:block}[hidden]{display:none!important}`);
const dialog=(title,fields=[],buttons=[['OK',true]])=>new Promise(res=>{const d=el('dialog',document.body,'','gyd'),f=el('form',d),inp={};f.method='dialog';el('h3',f,title);
 fields.forEach(([k,l,v='',t='text'])=>{const i=el('input',el('label',f,l));i.type=t;i.value=v;inp[k]=i});const row=el('div',f);let out=null;
 buttons.forEach(([l,v,g])=>{const b=el('button',row,l,g?'g':'');b.type=v===null?'button':'submit';b.onclick=()=>{if(v===null)return d.close();out=v===true&&fields.length?Object.fromEntries(Object.entries(inp).map(([k,i])=>[k,i.value.trim()])):v}});
 d.onclose=()=>{d.remove();res(out)};d.showModal()});
export const msg=t=>dialog(t);
export const yes=t=>dialog(t,[],[['Mégse',null,1],['Igen',true]]);
export const form=(t,f)=>dialog(t,f,[['Mégse',null,1],['Mentés',true]]);
window.gyForm=form;
export const DEF=['Jóváírtunk Önnek {pont} pontot. Köszönjük a vásárlást!','Feladatát jóváhagytuk: +{pont} pont.','Elég pontja gyűlt egy hűségajánlathoz, nézze meg az appban!'];
export const templates=async()=>{try{const d=await getDoc(doc(db,'legal','sablonok'));if(d.exists())return d.data().list}catch{}return DEF};
export const PUSH_TEXT='Új értesítése érkezett a hűségprogramból.';
export const MODES=[['in','Csak az appban'],['push','Csak telefonos értesítés'],['both','Mindkettő']];
/* mode: in | push | both. Az appon belüli szöveg SOHA nem kerül a telefonos értesítésbe. */
export async function send({ids,all,mode,text,title,pushText}){const out=[];
 if(mode!=='push'){if(!text)throw new Error('Írja be az appban megjelenő szöveget.');for(let i=0;i<ids.length;i+=400){const b=writeBatch(db);ids.slice(i,i+400).forEach(id=>b.set(doc(collection(db,'members',id,'notifs')),{text,link:'',read:false,at:serverTimestamp()}));await b.commit()}out.push('Appban elküldve: '+ids.length)}
 if(mode!=='in'){if(!push.url)throw new Error('A push küldő címe nincs beállítva (push-config.js).');const idToken=await getAuth(getApps()[0]).currentUser.getIdToken(),list=all?['all']:ids;
  for(let i=0;i<list.length;i+=200){const r=await(await fetch(push.url,{method:'POST',body:JSON.stringify({action:'send',idToken,uids:all?'all':list.slice(i,i+200),title,body:pushText||PUSH_TEXT})})).json();if(!r.ok)throw new Error(r.error);out.push(all?'Push elküldve a feliratkozott eszközöknek.':'Push: '+r.sent+' eszköz, hibás: '+r.failed+', törölt: '+r.pruned)}}
 return out.join(' · ')}
export async function pickText(title,pont='',withMode=true){const list=await templates();return new Promise(res=>{const d=el('dialog',document.body,'','gyd');el('h3',d,title);const s=el('select',d),t=el('textarea',d);s.style.cssText=t.style.cssText='width:100%;box-sizing:border-box;margin:5px 0;padding:10px;border-radius:12px;font:inherit';t.rows=4;t.maxLength=300;
 el('option',s,'Sablon választása…').value='';list.forEach(x=>el('option',s,x.slice(0,60)).value=x);const put=v=>t.value=v.replaceAll('{pont}',pont);s.onchange=()=>put(s.value);if(pont!==''&&list[0])put(list[0]);
 const mo=el('select',d);mo.style.cssText=s.style.cssText;MODES.forEach(([v,l])=>el('option',mo,l).value=v);mo.hidden=!withMode;
 const row=el('div',d);let out=null;el('button',row,'Nem küldök','g').onclick=()=>d.close();el('button',row,'Küldés').onclick=()=>{out=t.value.trim()?{text:t.value.trim(),mode:mo.value}:null;d.close()};d.onclose=()=>{d.remove();res(out)};d.showModal()})}
export async function notify(uid,pont){const v=await pickText('Értesítés a tagnak',pont);if(!v)return;try{await msg(await send({ids:[uid],...v}))}catch(e){await msg('Nem sikerült: '+e.message)}}
let set={per:100,cur:'HUF',rate:400};
const per=()=>set.cur==='EUR'?set.per/set.rate:set.per;
const pos=el('div',null,'','gyp');
const top=el('section',pos);el('h3',top,'Olvassa be a kártyát vagy kupont');el('p',top,'USB / Bluetooth olvasóval csak olvassa be, nem kell gombot nyomni.');
const cam=el('button',top,'Kamera használata','g'),vid=el('video',top);vid.hidden=true;vid.playsInline=true;
const hand=el('div',top),hin=el('input',hand),hbt=el('button',hand,'Tag megnyitása');hin.inputMode='numeric';hin.maxLength=11;hin.placeholder='Kártyaszám kézi beírása';hbt.type='button';
const byNo=async()=>{const n=hin.value.replace(/\D/g,'');if(n.length!==9)return msg('A kártyaszám 9 számjegy.');hbt.disabled=true;
 try{const hits=[];for(const d of (await getDocs(collection(db,'members'))).docs)if(await cardNo(d.id)===n)hits.push(d);
  if(!hits.length)msg('Nincs ilyen kártyaszámú tag.');else if(hits.length>1){msg('Két tagnak is ez a száma, keressen név szerint.');go('tagok')}else{await member(hits[0].id);hin.value=''}}catch(e){msg('Hiba: '+(e.message||e))}hbt.disabled=false};
hbt.onclick=byNo;hin.onkeydown=e=>{if(e.key==='Enter')byNo()};
const res=el('div',pos),conf=el('section',pos);el('h3',conf,'Pontszámítás');
const lab=(t,tag)=>el(tag,el('label',conf,t));
const iPer=lab('Hány Ft-onként jár 1 pont','input'),iCur=lab('A pénztár pénzneme','select'),iRate=lab('Árfolyam (1 € = ? Ft)','input'),info=el('p',conf);
iPer.type=iRate.type='number';[['HUF','Forint'],['EUR','Euró']].forEach(([v,l])=>el('option',iCur,l).value=v);
const iDays=lab('A pontok érvényessége a jóváírástól (nap)','input');iDays.type='number';iDays.min=1;
const show=()=>{iDays.value=set.lejarat?.at(-1)?.days||730;iPer.value=set.per;iCur.value=set.cur;iRate.value=set.rate;iRate.parentNode.hidden=set.cur!=='EUR';info.textContent='1 pont / '+per().toLocaleString('hu-HU',{maximumFractionDigits:2})+(set.cur==='EUR'?' €':' Ft')};
el('button',conf,'Beállítás mentése').onclick=async()=>{const p=+iPer.value,r=+iRate.value,n=+iDays.value;if(!(p>0&&r>0&&Number.isInteger(n)&&n>0))return msg('Adjon meg pozitív számokat (a napok száma egész).');
 try{const old=(await getDoc(doc(db,'legal','pont'))).data()?.lejarat||[],lejarat=(old.at(-1)?.days||730)===n?old:[...old,{from:Date.now(),days:n}];await setDoc(doc(db,'legal','pont'),set={per:p,cur:iCur.value,rate:r,lejarat});show();msg('Mentve.')}catch{msg('Nem sikerült menteni.')}};
iCur.onchange=()=>iRate.parentNode.hidden=iCur.value!=='EUR';show();
const load=async()=>{try{const d=await getDoc(doc(db,'legal','pont'));if(d.exists())set=d.data();show()}catch{}};
async function move(ref,delta,note){await runTransaction(db,async t=>{const p=(await t.get(ref)).data().points+delta;if(p<0)throw new Error('Nincs elég pont.');t.update(ref,{points:p});t.set(doc(collection(ref,'log')),{delta,note,at:serverTimestamp()})})}
/* Ugyanaz a számítás, mint a weboldal huseg-lejarat.js fájljában. */
const NAP=864e5;
function tetelek(logs, hist = []) {
  const days = t => hist.reduce((d, h) => t >= h.from ? h.days : d, 730);
  const all = logs.map(x => ({ ...x, at: x.at?.toMillis?.() ?? Date.now() })).sort((a, b) => a.at - b.at || b.delta - a.delta);
  for (const x of all) {
    if (x.delta > 0) { x.left = x.delta; x.lost = 0; x.exp = (Math.floor((x.at + 36e5) / NAP) + days(x.at) + 1) * NAP - 36e5 - 1; continue; }
    let need = -x.delta;
    for (const l of all.filter(l => l.left > 0 && l.at <= x.at).sort((a, b) => a.exp - b.exp)) {
      const n = Math.min(need, l.left); l.left -= n; need -= n; if (x.id.startsWith('lej-')) l.lost += n; if (!need) break;
    }
  }
  return all;
}
const lejartPont = (all, now = Date.now()) => all.reduce((s, x) => s + (x.left > 0 && x.exp < now ? x.left : 0), 0);
const lejar=async uid=>{const ref=doc(db,'members',uid),h=(await getDoc(doc(db,'legal','pont'))).data()?.lejarat;
 const e=lejartPont(tetelek((await getDocs(collection(ref,'log'))).docs.map(d=>({id:d.id,...d.data()})),h));if(e<=0)return;const l=doc(ref,'log','lej-'+new Date().toISOString().slice(0,10));
 await runTransaction(db,async t=>{const p=(await t.get(ref)).data().points;if((await t.get(l)).exists())return;const n=Math.min(e,p);if(n<1)return;t.update(ref,{points:p-n});t.set(l,{delta:-n,note:'Lejárt pontok',at:serverTimestamp()})})};
async function member(id){await lejar(id).catch(()=>{});const ref=doc(db,'members',id),m=await getDoc(ref);if(!m.exists())return false;await load();const x=m.data(),offers=(await getDocs(collection(db,'rewards'))).docs.map(d=>d.data()).sort((a,b)=>a.points-b.points);
 res.textContent='';const s=el('section',res);el('h3',s,x.last+' '+x.first+' · '+x.points+' pont');
 const a=el('input',el('label',s,'Vásárolt összeg ('+(set.cur==='EUR'?'€':'Ft')+')'));a.type='number';a.step='any';a.min=0;const n=el('input',el('label',s,'Jóváírandó pont (módosítható)'));n.type='number';
 a.oninput=()=>n.value=Math.floor(+a.value/per()+1e-9)||'';
 const add=el('button',s,'Pont jóváírása');add.onclick=async()=>{const v=+n.value;if(!Number.isInteger(v)||v<1)return msg('Írjon be összeget vagy pontot.');add.disabled=true;
  try{await move(ref,v,a.value?'Vásárlás: '+a.value+(set.cur==='EUR'?' €':' Ft'):'Vásárlás');await member(id);await notify(id,v)}catch{msg('Nem sikerült.');add.disabled=false}};
 if(x.suspended){el('p',s,'⛔ Felfüggesztett tag: pont nem írható jóvá és nem váltható be.');add.disabled=true}el('h4',s,'Beváltható ajánlatok');if(!offers.length)el('p',s,'Nincs felvett ajánlat.');
 offers.forEach(o=>{const b=el('button',el('p',s,o.title+' · '+o.points+' pont '),'Beváltás');b.disabled=x.suspended||x.points<o.points;
  b.onclick=async()=>{if(!await yes(o.title+': levonunk '+o.points+' pontot?'))return;b.disabled=true;try{await move(ref,-o.points,'Beváltás: '+o.title);await member(id);msg('Beváltva.')}catch(e){msg(e.message||'Nem sikerült.')}}});return true}
async function coupon(uid,code){const cl=doc(db,'members',uid,'claims',code),x=(await getDoc(cl)).data(),c=(await getDoc(doc(db,'coupons',code))).data();if(!x||!c)return false;
 if(x.redeemed)await msg('Ezt a kupont MÁR BEVÁLTOTTÁK.');else if(Date.now()>c.to.toMillis())await msg('Lejárt kupon.');
 else if(await yes('Érvényesíti? '+x.title))await runTransaction(db,async t=>{if((await t.get(cl)).data().redeemed)throw new Error('Már beváltották.');t.update(cl,{redeemed:true,redeemedAt:serverTimestamp()})}).then(()=>msg('Érvényesítve.'));return true}
async function handle(list){if(!can('penztar'))return;go('penztar');try{for(const c of list){const[t,u,k]=c.trim().split(':');if(t==='GY'&&u&&await member(u))return;if(t==='KP'&&k&&await coupon(u,k))return}}catch(e){return msg('Hiba: '+(e.message||e))}
 const r=await dialog('Ismeretlen kód',[],[['Bezárás',null,1],['Keresés a tagok között','find',1],['Kamera','cam']]);if(r==='cam')cam.onclick();if(r==='find')go('tagok')}
let stopCam;
cam.onclick=async()=>{if(stopCam)return stopCam();try{if(!window.jsQR)await new Promise((ok,no)=>{const j=el('script',document.head);j.onload=ok;j.onerror=no;j.src='qr-scan.min.js'});
 const m=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}),cv=document.createElement('canvas'),cx=cv.getContext('2d');vid.srcObject=m;vid.hidden=false;await vid.play();cam.textContent='Kamera leállítása';
 stopCam=()=>{m.getTracks().forEach(t=>t.stop());vid.hidden=true;cam.textContent='Kamera használata';stopCam=null};
 const tick=()=>{if(!stopCam)return;if(!vid.isConnected||pos.hidden)return stopCam();if(vid.videoWidth){cv.width=vid.videoWidth;cv.height=vid.videoHeight;cx.drawImage(vid,0,0);const r=jsQR(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height);if(r){stopCam();return handle([r.data])}}requestAnimationFrame(tick)};tick()}catch{msg('A kamera nem indítható.')}};
/* USB/Bluetooth olvasó: gyors billentyűsorozat. A fizikai gombkódot (amerikai kiosztás) és a beírt karaktert is kipróbáljuk. */
let us='',typed='',last=0,timer,field,before;
const flush=()=>{clearTimeout(timer);const l=[us,typed].filter(c=>/^(GY:|KP:)/.test(c));us=typed='';if(!l.length)return false;if(field)field.value=before;handle(l);return true};
document.addEventListener('keydown',e=>{if(!document.getElementById('huseg-mount')||document.querySelector('dialog.gyd'))return;
 if(e.key==='Enter'||e.key==='Tab'){if(flush()){e.preventDefault();e.stopPropagation()}return}
 if(e.key==='Shift'||e.key==='AltGraph')return;
 if(e.timeStamp-last>100){us=typed='';field=e.target.matches('input,textarea')?e.target:null;before=field?.value}last=e.timeStamp;
 const k=e.code.match(/^(?:Key|Digit|Numpad)(\w)$/);us+=e.code==='Semicolon'?':':k?(e.shiftKey?k[1].toUpperCase():k[1].toLowerCase()):'';if(e.key.length===1)typed+=e.key;
 clearTimeout(timer);timer=setTimeout(flush,200)},true);
const TABS=[['penztar','Pénztár','scan','#1b6b2a'],['tagok','Tagok','users','#1565c0'],['ajanlat','Ajánlatok','gift','#c25e00'],['aff','Szabályzat','doc','#6a3fb5'],['fooldal','Főoldal','home','#00796b'],['rendszer','Beállítások','cog','#546e7a']];
const adm=el('div',null,'','card gyp');el('h3',adm,'Értesítések az adminnak');
el('p',adm,'E-mail új extrapontos kérésnél. A feladó a küldő szkript Google-fiókja.');
const fld=(l,t='input')=>el(t,el('label',adm,l));
const mTo=fld('Címzett e-mail-cím'),mSub=fld('Tárgy'),mBody=fld('Üzenet ({nev}, {feladat}, {valasz} behelyettesítődik)','textarea');mTo.type='email';mBody.rows=5;mBody.style.cssText='width:100%;box-sizing:border-box';
async function loadAdm(){try{const x=(await getDoc(doc(db,'private','mail'))).data()||{};mTo.value=x.to||'';mSub.value=x.subject||'Jóváhagyásra vár: {feladat}';mBody.value=x.body||'{nev} beküldte: {feladat}\nVálasz: {valasz}'}catch{msg('Az e-mail beállítás nem tölthető be (közzétette az új szabályt?).')}}
el('button',adm,'Mentés').onclick=async()=>{try{await setDoc(doc(db,'private','mail'),{to:mTo.value.trim(),subject:mSub.value.trim(),body:mBody.value});msg('Mentve.')}catch{msg('Nem sikerült menteni.')}};
el('button',adm,'Próba e-mail','g').onclick=async()=>{try{const r=await(await fetch(push.url,{method:'POST',body:JSON.stringify({action:'testmail',idToken:await getAuth(getApps()[0]).currentUser.getIdToken()})})).json();msg(r.ok?'Próba e-mail elküldve.':'Hiba: '+r.error)}catch{msg('A küldő szkript nem érhető el.')}};
el('h4',adm,'Telefonos értesítés ezen az eszközön');el('p',adm,'iPhone-on előbb: Megosztás → Főképernyőhöz adás, és onnan nyissa meg az admint.');
const M=import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');let fm=null;M.then(m=>fm=m).catch(()=>{});
el('button',adm,'Bekapcsolás').onclick=async()=>{if(!window.Notification||!('PushManager' in window))return msg('Ezen az eszközön nem érhető el.');if(!push.vapidKey)return msg('Hiányzik a vapidKey az admin push-config.js fájljából.');
 if(await Notification.requestPermission()!=='granted')return msg('Az értesítés nincs engedélyezve.');
 try{const base=getApps()[0].options,app=getApps().find(a=>a.name==='push')||initializeApp({...base,messagingSenderId:base.appId.split(':')[1]},'push');
  await navigator.serviceWorker.register('sw.js');const token=await fm.getToken(fm.getMessaging(app),{vapidKey:push.vapidKey,serviceWorkerRegistration:await navigator.serviceWorker.ready});
  const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  await setDoc(doc(db,'adminTokens',id),{token,email:getAuth(getApps()[0]).currentUser.email,at:serverTimestamp()});localStorage.setItem('gy_admin_token',id);localStorage.setItem('gy_admin_fcm',token);msg('Bekapcsolva ezen az eszközön.')}catch(e){msg('Nem sikerült: '+e.message)}};
el('button',adm,'Próba értesítés','g').onclick=async()=>{const id=localStorage.getItem('gy_admin_token');try{const token=localStorage.getItem('gy_admin_fcm');if(!id||!token)return msg('Előbb nyomja meg a Bekapcsolás gombot ezen az eszközön.');
  const r=await(await fetch(push.url,{method:'POST',body:JSON.stringify({action:'testpush',token,idToken:await getAuth(getApps()[0]).currentUser.getIdToken()})})).json();msg(r.ok?'Elküldve. Pár másodpercen belül meg kell érkeznie.':'Hiba: '+r.error)}catch(e){msg('Nem sikerült: '+e.message)}};
el('button',adm,'Kikapcsolás','g').onclick=async()=>{const id=localStorage.getItem('gy_admin_token');try{if(id)await deleteDoc(doc(db,'adminTokens',id));localStorage.removeItem('gy_admin_token');msg('Kikapcsolva.')}catch{msg('Nem sikerült.')}};
let tab='penztar',nav,me={owner:false,appr:[]};
TABS.push(['jog','Jogosultság','users','#b3261e']);
const can=k=>me.owner||me.appr.includes(k);
const jog=el('div',null,'','gyp'),ref=()=>doc(db,'site','hozzaferesek');
async function drawJog(){jog.textContent='';const u=(await getDoc(ref())).data()?.users||{};if(!Object.keys(u).length)el('p',jog,'Még nincs szerkesztő. A „Felhasználók és jogosultságok” oldalon vehet fel.');
 Object.entries(u).forEach(([mail,x])=>{const s=el('section',jog);el('h3',s,(x.name||mail));el('small',s,mail);const boxes=TABS.filter(t=>t[0]!=='jog').map(([k,l])=>{const lb=el('label',s),c=el('input',lb);c.type='checkbox';c.style.cssText='display:inline;width:auto;margin-right:8px';c.checked=(x.appr||[]).includes(k);lb.append(l);return[k,c]});
  /* A Pontszámítás alapból engedélyezett; a tiltást a 'nopont' jelzi. */
  const pl=el('label',s),pc=el('input',pl);pc.type='checkbox';pc.style.cssText='display:inline;width:auto;margin-right:8px';pc.checked=!(x.appr||[]).includes('nopont');pl.append('Pénztár – Pontszámítás módosítása');boxes[0][1].parentNode.after(pl);
  el('button',s,'Mentés').onclick=async()=>{try{const users=(await getDoc(ref())).data().users;users[mail].appr=boxes.filter(b=>b[1].checked).map(b=>b[0]).concat(pc.checked?[]:['nopont']);await updateDoc(ref(),{users});msg('Mentve.')}catch{msg('Nem sikerült menteni.')}}})}
onAuthStateChanged(getAuth(getApps()[0]),async u=>{if(!u)return;load();try{const d=(await getDoc(ref())).data(),mail=u.email.toLowerCase();me={owner:!d||(d.owners||[]).map(o=>o.toLowerCase()).includes(mail),appr:d?.users?.[mail]?.appr||[]};apply()}catch{}});
function go(t){tab=t;apply()}
const inner=s=>/Szabályzat/.test(s)?'aff':/ajánlat|kupon|Extra/i.test(s)?'ajanlat':'tagok';
function apply(){const mount=document.getElementById('huseg-mount');if(!mount)return;const card=mount.closest('.card'),main=card.parentNode;
 if(!nav||!nav.isConnected){nav=el('div',null,'','gyt');TABS.forEach(([k,l,i,c])=>{const b=el('button',nav);b.type='button';b.dataset.k=k;b.style.setProperty('--c',c);b.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[i]}"/></svg>`;el('span',b,l);b.onclick=()=>{go(k);if(k==='rendszer')loadAdm();if(k==='jog')drawJog().catch(()=>msg('Nem tölthető be.'))}});main.querySelector('.card').before(nav);load()}
 if(!adm.isConnected)main.append(adm);if(!pos.isConnected)mount.before(pos);if(!jog.isConnected)mount.before(jog);
 const ok=k=>k==='jog'?me.owner:can(k);[...nav.children].forEach(b=>b.hidden=!ok(b.dataset.k));if(!ok(tab))tab=TABS.map(t=>t[0]).find(ok)||'';[...nav.children].forEach(b=>b.classList.toggle('on',b.dataset.k===tab));
 const loy=['penztar','tagok','ajanlat','aff','jog'].includes(tab);jog.hidden=tab!=='jog';
 main.querySelectorAll(':scope>.card').forEach(c=>{const h=c.querySelector('h3')?.textContent||'';c.hidden=/Értesítő e-mail/.test(h)||(c===card?!loy:tab!==(/Fiókok|Hirdetés|Rendszerüzen/.test(h)?'fooldal':'rendszer'))});
 card.querySelector(':scope>h3')?.setAttribute('hidden','');pos.hidden=tab!=='penztar';conf.hidden=!me.owner&&me.appr.includes('nopont');mount.hidden=tab==='penztar'||tab==='jog';
 mount.querySelectorAll('.hs>*').forEach(e=>{const d=e.tagName==='DETAILS';e.hidden=(d?inner(e.querySelector('summary').textContent):'tagok')!==tab})}
let q;new MutationObserver(()=>{q||(q=requestAnimationFrame(()=>{q=0;apply()}))}).observe(document.body,{childList:true,subtree:true});
