/* Soronkénti űrlap: minden adat külön mezőben (fiókok, rendszerüzenetek, nyeremények). */
const el = (t, p, x) => { const e = document.createElement(t); if (x) e.textContent = x; p.append(e); return e; };

/* Oldalak a legördülő menühöz */
export const LINKS = [['', '– nincs –'], ['/', 'Főoldal'], ['/receptek', 'Receptek'], ['/web-gyogyszeresz', 'Web gyógyszerész'], ['/tunetek-kereso', 'Tünetkereső'], ['/gyogyszer-labirintus', 'Gyógyszer-labirintus'], ['/dokumentumtar', 'Dokumentumtár'], ['/szinezok', 'Színezők'], ['/jatekok', 'Játékok'], ['/husegpontok', 'Hűségpontok'], ['/porgetes', 'Napi meglepetés'], ['/blog-tortenelem', 'Blog – történelem'], ['/tortenelmunk-galeria', 'Történelmünk galéria'], ['/#nyitvatartas', 'Nyitvatartás'], ['/#kapcsolat', 'Kapcsolat']];

const isoDate = v => { const m = String(v || '').match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : ''; };
/* legfeljebb 640 px; ha túl nagy (a beállítás-dokumentum mérete korlátos), fokozatosan tömörít, majd kicsinyít */
const shrink = async file => { const b = await createImageBitmap(file), c = document.createElement('canvas'); let out = '';
  for (let max = 640; max >= 400; max -= 80) { const k = Math.min(1, max / Math.max(b.width, b.height)); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height);
    for (const q of [.9, .84, .78]) { out = c.toDataURL('image/jpeg', q); if (out.length < 130000) return out; } }
  return out; };
const options = (s, list, v) => { for (const [val, label] of list) el('option', s, label).value = val; s.value = v; };

/* fields: [{k, label, type: 'text'|'area'|'date'|'number'|'select'|'link', options, show(row)}]; visszaadja: () => sorok */
export function rows(box, fields, data, { add = 'Új sor', blank = () => ({}), onChange = () => {} } = {}) {
  const list = (data || []).map(o => ({ ...o }));
  const wrap = el('div', box);
  const addBtn = el('button', box, '+ ' + add); addBtn.type = 'button';
  function draw() {
    wrap.textContent = '';
    list.forEach((row, i) => {
      const card = el('div', wrap); card.style.cssText = 'border:1px solid #dde5df;border-radius:12px;padding:10px;margin:8px 0';
      const grid = el('div', card); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 10px';
      for (const f of fields) {
        if (f.show && !f.show(row)) continue;
        const w = el(f.type === 'image' ? 'div' : 'label', grid, f.label);
        const set = v => { row[f.k] = v; onChange(); };
        if (f.type === 'select') {
          if (row[f.k] === undefined) row[f.k] = f.options[0][0];
          const s = el('select', w); options(s, f.options, row[f.k]);
          s.onchange = () => { set(s.value); draw(); };
        } else if (f.type === 'image') {
          if (row[f.k]) { const im = el('img', w); im.src = row[f.k]; im.alt = ''; im.style.cssText = 'display:block;max-width:90px;max-height:90px;border-radius:8px;margin:4px 0'; const rm = el('button', w, 'Kép törlése'); rm.type = 'button'; rm.onclick = e => { e.preventDefault(); set(''); draw(); }; }
          const inp = el('input', w); inp.type = 'file'; inp.accept = 'image/*';
          inp.onchange = async () => { if (!inp.files[0]) return; try { set(await shrink(inp.files[0])); draw(); } catch (e) { inp.value = ''; alert('A kép nem olvasható.'); } };
        } else if (f.type === 'link') {
          const cur = row[f.k] || '', known = LINKS.some(([v]) => v === cur), s = el('select', w);
          options(s, [...LINKS, ['*', 'Egyéni cím…']], known ? cur : '*');
          const own = el('input', w); own.value = known ? '' : cur; own.placeholder = 'https://… vagy tel:…'; own.hidden = known;
          s.onchange = () => { own.hidden = s.value !== '*'; if (s.value === '*') own.focus(); else { own.value = ''; set(s.value); } };
          own.onchange = () => set(own.value.trim());
        } else {
          const inp = el(f.type === 'area' ? 'textarea' : 'input', w);
          if (f.type === 'area') inp.rows = 2; else inp.type = f.type || 'text';
          if (f.type === 'number') inp.min = 0;
          inp.value = f.type === 'date' ? isoDate(row[f.k]) : (row[f.k] ?? '');
          inp.onchange = () => set(inp.value.trim());
        }
      }
      const del = el('button', card, 'Sor törlése'); del.type = 'button'; del.className = 'danger';
      del.onclick = () => { list.splice(i, 1); draw(); onChange(); };
    });
  }
  addBtn.onclick = () => { list.push(blank()); draw(); };
  draw();
  return () => list.filter(r => fields.some(f => f.type !== 'select' && f.type !== 'image' && String(r[f.k] ?? '').trim() !== '')).map(r => ({ ...r }));
}
