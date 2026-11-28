// Lineup montage for the Lamar Valley models lane (2026-11-27; not part of the client). On client/lineup_animals.html
// (?tile=...&only=...&all=1&fit=1): one still a species from __animalLineup.film, laid out with names, posted to
// scratch/lamar-models/receiver.py as <name>.jpg.
window.__montage = async (name, species, { cols = 4, view = null, motion = null, cellW = 480 } = {}) => {
  const L = window.__animalLineup;
  if (view || motion) { L.set({ ...(view ? { view } : {}), ...(motion ? { motion } : {}) }); }
  await L.loadAll();
  const stills = [];
  for (const sp of species) {
    const row = L.rows.find(r => r.species === sp); if (!row || row.drawn?.state !== 'ok') { stills.push([sp, null]); continue; }
    stills.push([sp, L.film(sp, { n: 1, cols: 1, raw: true, show: false, warm: 30, crop: 1.5 }), row]);
  }
  const ok = stills.filter(s => s[1]); if (!ok.length) return 'nothing drawn';
  const ar = ok[0][1].height / ok[0][1].width, cellH = Math.round(cellW * ar), rowsN = Math.ceil(stills.length / cols);
  const out = document.createElement('canvas'); out.width = cellW * cols; out.height = (cellH + 26) * rowsN;
  const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height);
  stills.forEach(([sp, c, row], i) => {
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * (cellH + 26);
    if (c) g.drawImage(c, 0, 0, c.width, c.height, x, y, cellW, cellH);
    g.fillStyle = '#000'; g.font = '15px sans-serif';
    g.fillText(`${row?.cfg?.label || sp}${c ? '' : ' (not drawn)'}`, x + 6, y + cellH + 18);
  });
  const r = await fetch(`http://127.0.0.1:8796/?name=${encodeURIComponent(name)}`, { method: 'POST', body: out.toDataURL('image/jpeg', 0.88) });
  return (await r.text()) + ' ' + stills.map(s => s[0] + (s[1] ? '' : '!')).join(',');
};
