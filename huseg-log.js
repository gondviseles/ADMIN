/* Pontelőzmények: külön nézet a tagoktól és a promócióktól */
import {getApps,initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getFirestore,collection,doc,getDoc,getDocs,setDoc,deleteDoc} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import cfg from './firebase-config.js';
const db=getFirestore(getApps()[0]||initializeApp(cfg));
const el=(t,p,x)=>{const e=document.createElement(t);if(x!==undefined)e.textContent=x;p.append(e);return e};
const css=el('style',document.head,'#hl-tabs{display:flex;gap:8px;margin:10px 0}#hl-tabs button,#hl button{border-radius:99px;padding:10px 18px;cursor:pointer}#hl-tabs .on{background:#17523d;color:#fff}#huseg-mount.hl-on>:not(#hl-tabs):not(#hl){display:none!important}#huseg-mount:not(.hl-on)>#hl{display:none}#hl .f{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:10px 0}#hl input,#hl select{box-sizing:border-box;width:100%}#hl .r{border:1px solid #8884;border-radius:16px;padding:10px 14px;margin:8px 0;overflow-wrap:anywhere}#hl .b{display:inline-block;border-radius:99px;padding:2px 10px;font-size:.8rem;font-weight:700;background:#e3f2fd;color:#0d47a1}#hl .b.a{background:#e8f5e9;color:#1b5e20}');
const source=id=>id==='hirlevel'?[true,'Automatikus – hírlevél']:/^[A-Z0-9]{4,20}$/.test(id)?[true,'Automatikus – kód']:[false,'Kézi jóváhagyás / rögzítés'];
let rows=[];
function build(mount){
 const tabs=document.createElement('div');tabs.id='hl-tabs';const box=document.createElement('div');box.id='hl';mount.prepend(tabs,box);
 const a=el('button',tabs,'Kezelés'),b=el('button',tabs,'Pontelőzmények');a.type=b.type='button';a.className='on';
 const show=h=>{mount.classList.toggle('hl-on',h);b.className=h?'on':'';a.className=h?'':'on';if(h)load()};a.onclick=()=>show(false);b.onclick=()=>show(true);
 const auto=el('div',box);auto.className='r';el('b',auto,'Automatikus hírlevélpont');
 const pts=el('input',auto);pts.type='number';pts.min=1;pts.placeholder='Hány pont járjon? (üresen: kikapcsolva)';
 const save=el('button',auto,'Mentés'),st=el('p',auto,'');save.type='button';
 getDoc(doc(db,'tasks','hirlevel')).then(d=>{if(d.exists())pts.value=d.data().points}).catch(()=>{});
 save.onclick=async()=>{const n=Number(pts.value),r=doc(db,'tasks','hirlevel');try{
   if(!pts.value){await deleteDoc(r);st.textContent='Kikapcsolva.';return}
   if(!Number.isInteger(n)||n<1){st.textContent='Pozitív egész számot adjon meg.';return}
   await setDoc(r,{title:'Hírlevél-feliratkozás',points:n,link:'/#hirlevel',linkText:'Feliratkozom',order:0});st.textContent='Mentve.'}catch{st.textContent='Nem sikerült. Közzétette az új szabályokat?'}};
 const f=el('div',box);f.className='f';
 const field=(label,type)=>{const l=el('label',f,label),i=el(type==='select'?'select':'input',l);if(type!=='select')i.type=type;i.oninput=draw;return i};
 const q=field('Név, e-mail vagy megjegyzés','search'),from=field('Ettől','date'),to=field('Eddig','date'),kind=field('Jóváírás módja','select');
 [['','Mind'],['1','Automatikus'],['0','Kézi']].forEach(([v,t])=>el('option',kind,t).value=v);
 const re=el('button',box,'Frissítés');re.type='button';re.onclick=load;
 const info=el('p',box,''),list=el('div',box);
 function draw(){const s=q.value.trim().toLowerCase(),lo=from.value?new Date(from.value+'T00:00'):null,hi=to.value?new Date(to.value+'T23:59:59'):null;
  const out=rows.filter(x=>(!s||x.find.includes(s))&&(!lo||x.at>=lo)&&(!hi||x.at<=hi)&&(!kind.value||x.auto===(kind.value==='1')));
  info.textContent=out.length+' tétel'+(out.length>300?' (az első 300 látszik, szűkítse a keresést)':'');list.textContent='';
  out.slice(0,300).forEach(x=>{const r=el('div',list);r.className='r';el('b',r,x.name+' · '+(x.delta>0?'+':'')+x.delta+' pont');el('div',r,x.at.toLocaleString('hu-HU')+' · '+x.email);if(x.note)el('div',r,x.note);el('span',r,x.label).className='b'+(x.auto?' a':'')})}
 async function load(){info.textContent='Betöltés…';try{
  const m=(await getDocs(collection(db,'members'))).docs;
  const all=await Promise.all(m.map(async d=>{const u=d.data(),name=((u.last||'')+' '+(u.first||'')).trim();
   return(await getDocs(collection(d.ref,'log'))).docs.map(l=>{const x=l.data(),[au,label]=source(l.id);return{name,email:u.email||'',note:x.note||'',delta:x.delta||0,at:x.at?.toDate?.()||new Date(0),auto:au,label,find:(name+' '+(u.email||'')+' '+(x.note||'')).toLowerCase()}})}));
  rows=all.flat().sort((a,b)=>b.at-a.at);draw()}catch{info.textContent='Az előzmények nem tölthetők be (jogosultság vagy kapcsolat).'}}
}
new MutationObserver(()=>{const m=document.getElementById('huseg-mount');if(m&&!m.querySelector(':scope>#hl'))build(m)}).observe(document.body,{childList:true,subtree:true});
