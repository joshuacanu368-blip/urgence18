// Argent et achat d'unités : chaque affaire bien traitée rapporte de l'argent au centre,
// qui permet d'acheter de nouveaux engins (ils rejoignent la caserne / le commissariat / le SMUR choisi, et restent d'une partie à l'autre).
import { bus, el, toast } from './util.js';
import { G } from './game.js';
import { VEHICLE_TYPES, makeVehicle, serviceOf, SERVICES } from './data/stations.js';
import * as P from './progress.js';

export const START_MONEY = 1000;
export const PRICES = {
  VSAV: 400, FPT: 700, FPTL: 550, EPA: 900, VSR: 600, CCF: 650, VL: 200, VTU: 300, VPL: 700,
  SMUR: 800, AMBU: 350, HELI: 3000,
  PS: 300, BAC: 450, GEND: 300, PSIG: 600,
};
export const money = () => P.profile.money ?? START_MONEY;
export const fmtMoney = (n) => `${Math.round(n).toLocaleString('fr-FR')} €`;

// Où peut-on affecter ce type d'engin ?
export function stationsFor(type) {
  const svc = serviceOf(type);
  let list = G.stations.filter((s) => (s.service || 'pompiers') === svc && s.vehicleIds && s.id !== 'RAI');
  if (type === 'GEND' || type === 'PSIG') list = list.filter((s) => /gendarmerie/i.test(s.nom));
  if (type === 'PS' || type === 'BAC') list = list.filter((s) => /commissariat/i.test(s.nom));
  return list;
}

function addToFleet(type, stationId) {
  const st = G.stations.find((s) => s.id === stationId);
  if (!st || !VEHICLE_TYPES[type]) return null;
  let n = 1;
  while (G.vehicles.some((v) => v.id === `${type} ${n} ${st.id}`)) n++;
  const v = makeVehicle(type, st);
  v.id = `${type} ${n} ${st.id}`; v.bought = true;
  G.vehicles.push(v); st.vehicleIds.push(v.id);
  bus.emit('vehicle:update', v);
  return v;
}
// Au démarrage : on remet les engins achetés lors des parties précédentes
export function applyPurchases() {
  // V3 : après un changement de ville, un engin acheté rejoint la première base de son service dans la nouvelle ville
  for (const b of P.profile.purchases || []) addToFleet(b.type, G.stations.some((s) => s.id === b.station) ? b.station : stationsFor(b.type)[0]?.id);
  bus.emit('fleet:update');
}

// Bons cadeaux du calendrier de présence : « engin » (VSAV, VL ou ambulance) et « HELI » (hélicoptère)
export const voucherFor = (type) => { const v = P.profile.vouchers || {}; return type === 'HELI' ? (v.HELI > 0 ? 'HELI' : null) : ['VSAV', 'VL', 'AMBU'].includes(type) && v.engin > 0 ? 'engin' : null; };
export function buy(type, stationId, { free = false } = {}) {
  const price = free ? 0 : PRICES[type];
  const voucher = free ? voucherFor(type) : null;
  if (free && !voucher) return null;
  if (!free && !price) return null;
  if (money() < price) { toast(`Pas assez d'argent : il manque ${fmtMoney(price - money())}.`, 'warn'); return null; }
  const v = addToFleet(type, stationId);
  if (!v) return null;
  P.profile.money = money() - price;
  if (voucher) P.profile.vouchers[voucher]--;
  (P.profile.purchases ||= []).push({ type, station: stationId, at: Date.now(), ...(voucher ? { gift: true } : {}) });
  P.saveProfile();
  bus.emit('money', money());
  bus.emit('fleet:update');
  return v;
}

// Gain d'une affaire clôturée, selon la note
export function earn(note) {
  // une affaire mal traitée ne rapporte presque rien ; une affaire excellente rapporte beaucoup
  const gain = note < 5 ? 10 : Math.round(note * note * 1.5 + (note >= 16 ? 150 : note >= 12 ? 50 : 0));
  P.profile.money = money() + gain;
  P.saveProfile();
  bus.emit('money', money());
  return gain;
}

// Fenêtre « Acheter des unités »
export function shopView(onChange) {
  const box = el('div', { class: 'shop' });
  const draw = () => {
    box.innerHTML = '';
    box.append(el('h2', {}, '🛒 Acheter des unités'),
      el('div', { class: 'shop-money' }, 'Budget du centre : ', el('b', {}, fmtMoney(money()))),
      (P.profile.vouchers?.engin > 0 || P.profile.vouchers?.HELI > 0) ? el('p', { class: 'ok-txt' }, `🎁 Bon cadeau du calendrier : ${[P.profile.vouchers.engin > 0 ? 'un VSAV, un VL ou une ambulance offert' : '', P.profile.vouchers.HELI > 0 ? 'un hélicoptère offert' : ''].filter(Boolean).join(' et ')}. Choisissez la caserne puis « Prendre avec le bon cadeau ».`) : null,
      el('p', { class: 'muted small' }, 'Chaque affaire clôturée rapporte de l\'argent (plus la note est bonne, plus elle rapporte). Les engins achetés rejoignent la caserne choisie et restent pour les parties suivantes.'));
    for (const svc of Object.keys(SERVICES)) {
      const types = Object.keys(PRICES).filter((t) => serviceOf(t) === svc);
      box.append(el('h3', {}, `${SERVICES[svc].icon} ${SERVICES[svc].label}`));
      const grid = el('div', { class: 'shop-grid' });
      for (const t of types) {
        const sts = stationsFor(t);
        if (!sts.length) continue;
        const sel = el('select', {}, ...sts.map((s) => el('option', { value: s.id }, `${s.nom.replace(/ \(fictif\)/, '')} (${s.vehicleIds.filter((id) => id.startsWith(t + ' ')).length} ${t})`)));
        const can = money() >= PRICES[t];
        grid.append(el('div', { class: `shop-item ${can ? '' : 'off'}` },
          el('div', {}, el('b', {}, t), ' ', el('small', { class: 'muted' }, VEHICLE_TYPES[t].label)),
          sel,
          el('button', { class: `btn sm ${can ? 'primary' : ''}`, disabled: can ? null : true, onclick: () => {
            const v = buy(t, sel.value);
            if (v) { toast(`✅ ${v.id} acheté et en service !`, 'ok'); onChange?.(); draw(); }
          } }, `Acheter ${fmtMoney(PRICES[t])}`),
          voucherFor(t) ? el('button', { class: 'btn sm primary', title: 'Cadeau du calendrier de présence', onclick: () => {
            const v = buy(t, sel.value, { free: true });
            if (v) { toast(`🎁 ${v.id} offert et en service !`, 'ok'); onChange?.(); draw(); }
          } }, '🎁 Prendre avec le bon cadeau') : null));
      }
      box.append(grid);
    }
    const mine = P.profile.purchases || [];
    if (mine.length) box.append(el('h3', {}, `🚒 Vos achats (${mine.length})`), el('div', { class: 'muted small' }, mine.map((b) => `${b.type} → ${b.station}`).join(' · ')));
  };
  draw();
  return box;
}
