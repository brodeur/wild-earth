// The nearby-animals bar (owner, 2026-10-27): in spirit form, the species within reach of the spirit (animals.js
// describe: within NEAR_R m, the counts the HUD's "animals near" line reads) as a small toolbar at the bottom of the
// screen, about an action bar's height. Each species is a slot: the animal's still (stills.js stillOf: its own, its
// stand-in's, its kin's, else a neutral glyph; fitted to the slot rather than to scale) standing on a disc of its
// soul's glow (the species' rarity colour, animals.js rarityColor, as its soul is lit in the world), with a count pill. The
// slots are ordered by the species' rarity on the tile (animals.js rarity), the abundant left and the rare right, as the
// souls' spectrum runs from purple to red. Hidden while the player is in a body. The slots are rebuilt only when the
// set or a count changes; the bar's own element is the page's (index.html #nearBar), its slots a world's (torn down
// with it).
// 2026-11-06: a chip is a button (onPick(k): quarry.js pickSpecies, the nearest of that species selected and, for the
// spirit, flown to: pilot.js) and the bar shows in a body too (a click there selects one the camera can see); the
// selection's species' chip is marked (`sel`).
// 2026-11-27 (Aaron): "Right now when in animal form I continue to see the animals around as if I was in spirit form.
// Instead, only show the picture of an animal down there if I'm actively smelling it. Don't show a count." So in a body
// the bar holds only the species its nose has on the air now (scent.js `smelled`: live animals, not carrion or plants),
// with no count pill; a body that does not smell (the birds) shows none. The spirit's bar is as before, counts and all.
// A slot fades in and, when its species leaves the bar, fades out before it is removed (index.html .nb-slot, .out).
import { rarityColor } from './animals.js';
import { loadStills, stillsReady, setStill } from './stills.js';

const OUT_MS = 500;   // a slot's fade out before it is removed (index.html .nb-slot.out)

export class NearBar {
  constructor({ el, animals, onPick = null }) {
    this.el = el; this.animals = animals; this.species = animals.speciesList(); this.slots = new Map(); this.last = ''; this.onPick = onPick; this.selK = -1;
    loadStills().then(() => { this.last = ''; });
  }
  // counts: per species index (animals.counts, filled by describe each HUD tick); on: the bar is up (no screen over the
  // world); smelled: null for the spirit (every species near, counted), else the body's scent.smelled (only those, no count)
  update(counts, on, selK = -1, smelled = null) {
    this.el.hidden = !on;
    if (!on || !stillsReady()) return;
    if (selK !== this.selK) { this.slots.get(this.selK)?.classList.remove('sel'); this.selK = selK; this.slots.get(selK)?.classList.add('sel'); }
    const rar = this.animals.rarity, show = [], body = !!smelled;
    if (body) { for (const e of smelled) { const k = e.animal?.sp; if (!e.plant && !e.carrion && this.species[k] && !show.includes(k)) show.push(k); } }   // (scent.js drops an entry's own k: the source's species is its animal's)
    else for (let k = 0; k < counts.length; k++) if (counts[k] > 0) show.push(k);
    show.sort((a, b) => (rar[a] - rar[b]) || (a - b));
    const key = body ? `b${show.join(',')}` : show.map(k => `${k}:${counts[k]}`).join(',');
    if (key === this.last) return;
    this.last = key;
    this.el.classList.toggle('nb-body', body);
    for (const [k, slot] of this.slots) if (!show.includes(k)) { this.slots.delete(k); slot.classList.add('out'); setTimeout(() => slot.remove(), OUT_MS); }
    let prev = null;
    for (const k of show) {
      let slot = this.slots.get(k);
      if (!slot) { slot = this.makeSlot(k); this.slots.set(k, slot); if (k === this.selK) slot.classList.add('sel'); }
      slot.lastChild.textContent = body ? '' : counts[k];
      let want = prev ? prev.nextSibling : this.el.firstChild;
      while (want && want !== slot && want.classList.contains('out')) want = want.nextSibling;   // a slot fading out keeps its place; moving a slot past it would start that slot's fade in again
      if (want !== slot) this.el.insertBefore(slot, want);
      prev = slot;
    }
  }
  makeSlot(k) {
    const sp = this.species[k];
    const slot = document.createElement('div'); slot.className = 'nb-slot'; slot.title = sp.common || sp.many;
    slot.style.setProperty('--soul', `#${rarityColor(this.animals.rarity[k]).getHexString()}`);   // the disc's glow: the species' soul colour
    const disc = document.createElement('i'); disc.className = 'nb-disc';
    const img = document.createElement('img'); img.className = 'nb-img'; img.alt = sp.one; img.decoding = 'async';
    setStill(img, sp);
    const n = document.createElement('b'); n.className = 'nb-n';
    slot.append(disc, img, n);
    slot.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.onPick?.(k); });
    return slot;
  }
}
