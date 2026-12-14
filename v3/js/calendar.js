// Calendrier de présence (v2.16) : un cadeau par jour de garde (il suffit de terminer 1 appel dans la journée).
// Un jour manqué ne remet rien à zéro : le calendrier reprend là où il s'était arrêté (seule la flamme compte
// les jours d'affilée). Tout est rangé dans le profil, donc synchronisé avec le compte en ligne.
// Ce fichier ne touche ni à l'écran ni au jeu : il calcule les cadeaux et les range dans le profil « p ».

const day = (d = new Date()) => d.toLocaleDateString('sv-SE'); // AAAA-MM-JJ, heure locale
const monthLabel = (d = new Date()) => d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const fmt = (n) => `${n.toLocaleString('fr-FR')} €`;

// Semaine type (jour 1 à 7, puis elle recommence)
const WEEK = [
  { icon: '💶', label: '200 € de budget', give: { money: 200 } },
  { icon: '💡', label: '1 joker conseil', give: { joker: 1 } },
  { icon: '☕', label: '1 pause café', give: { cafe: 1 } },
  { icon: '🎡', label: '1 tour de roue bonus', give: { spin: 1 } },
  { icon: '🚒', label: '1 renfort express', give: { express: 1 } },
  { icon: '⭐', label: 'Double XP sur les 3 prochains appels', give: { xpBoost: 3 } },
  { icon: '📦', label: '1 colis du chef', give: { parcel: 1 } },
];
export const TITLES = {
  fidele: 'Fidèle au poste', pilier: 'Pilier du CTA', legende: 'Légende du 112', gardien: 'Gardien du CTA',
};
export const ENGIN_CHOICES = ['VSAV', 'VL', 'AMBU']; // engin offert au jour 21

// Les grands paliers (en plus du cadeau de la semaine type)
function milestone(n) {
  const out = [];
  if (n === 7) out.push({ icon: '🎖', label: 'Insigne « 1 semaine de garde »', give: { insigne: ['semaine', 'Insigne « 1 semaine de garde »'] }, big: true });
  if (n === 14) out.push({ icon: '✨', label: 'Appel insolite garanti + 500 €', give: { rare: true, money: 500 }, big: true });
  if (n === 21) out.push({ icon: '🚑', label: 'Un engin offert au choix (VSAV, VL ou ambulance)', give: { voucher: 'engin' }, big: true });
  if (n % 30 === 0) out.push({ icon: '🏅', label: `Gros lot du mois : ${fmt(1500)} + l'insigne exclusif du mois`, give: { money: 1500, insigneMois: true }, big: true });
  if (n === 30) out.push({ icon: '🏷', label: `Titre « ${TITLES.fidele} »`, give: { title: 'fidele' }, big: true });
  if (n === 60) out.push({ icon: '🏷', label: `Titre rare « ${TITLES.pilier} »`, give: { title: 'pilier' }, big: true });
  if (n === 100) out.push({ icon: '🚁', label: `Un hélicoptère offert + titre rare « ${TITLES.legende} »`, give: { voucher: 'HELI', title: 'legende' }, big: true });
  if (n === 365) out.push({ icon: '📜', label: `Titre « ${TITLES.gardien} » + diplôme spécial d'un an de garde`, give: { title: 'gardien' }, big: true });
  return out;
}
// Tous les cadeaux du jour n (1, 2, 3…)
export function dayGifts(n) {
  return [WEEK[(n - 1) % 7], ...milestone(n)];
}
export const BIG_DAYS = [7, 14, 21, 30, 60, 90, 100, 120, 150, 180, 210, 240, 270, 300, 330, 360, 365];
export function nextBig(n) { // prochain gros palier strictement après n
  const k = BIG_DAYS.find((d) => d > n);
  return k ? { day: k, gifts: milestone(k) } : { day: Math.ceil((n + 1) / 30) * 30, gifts: milestone(Math.ceil((n + 1) / 30) * 30) };
}

export function calState(p) {
  p.cal ||= { n: 0, last: null };
  p.titles ||= {}; p.insignes ||= {}; p.vouchers ||= {};
  return p.cal;
}
export const claimedToday = (p, today = day()) => calState(p).last === today;
// Prochain jour du calendrier à récupérer (aujourd'hui si pas encore fait)
export const pendingDay = (p, today = day()) => calState(p).n + (claimedToday(p, today) ? 0 : 1);

function apply(p, give, now) {
  p.items ||= {};
  if (give.money) p.money = (p.money ?? 1000) + give.money;
  for (const k of ['joker', 'cafe', 'spin', 'express']) if (give[k]) p.items[k] = (p.items[k] || 0) + give[k];
  if (give.xpBoost) p.xpBoost = (p.xpBoost || 0) + give.xpBoost;
  if (give.parcel) p.parcels = (p.parcels || 0) + give.parcel;
  if (give.rare) p.forceRare = true;
  if (give.voucher) p.vouchers[give.voucher] = (p.vouchers[give.voucher] || 0) + 1;
  if (give.title) { p.titles[give.title] ||= now.getTime(); p.title = give.title; }
  if (give.insigne) p.insignes[give.insigne[0]] ||= { label: give.insigne[1], at: now.getTime() };
  if (give.insigneMois) {
    const key = `mois:${day(now).slice(0, 7)}`;
    p.insignes[key] ||= { label: `Insigne de ${monthLabel(now)}`, at: now.getTime() };
  }
}

// À appeler quand un appel est terminé : récupère le cadeau du jour (une seule fois par jour).
// Renvoie les messages à afficher, ou [] si le cadeau du jour est déjà récupéré.
export function claimDay(p, now = new Date()) {
  const c = calState(p), today = day(now);
  if (c.last === today) return [];
  c.n++; c.last = today;
  const gifts = dayGifts(c.n);
  for (const g of gifts) apply(p, g.give, now);
  const msgs = [`📅 Calendrier, jour ${c.n} : ${gifts.map((g) => `${g.icon} ${g.label}`).join(' + ')}`];
  const nb = nextBig(c.n);
  if (nb.day - c.n <= 3) msgs.push(`🎁 Plus que ${nb.day - c.n} jour${nb.day - c.n > 1 ? 's' : ''} avant : ${nb.gifts.map((g) => g.label).join(' + ')}`);
  return msgs;
}

// Double XP du calendrier : un appel de moins à chaque appel terminé
export const boostMult = (p) => ((p.xpBoost || 0) > 0 ? 2 : 1);
export function useBoost(p) { if ((p.xpBoost || 0) > 0) p.xpBoost--; }
