// Pont vers l'IA locale (Ollama). Le moteur intégré décide QUOI dire (faits révélés, notation),
// le modèle local reformule COMMENT le dire, avec la personnalité de l'appelant.
// Garde-fous : aucun chiffre (adresse, numéro…) qui ne figure pas dans la réponse de référence.
import { api, norm } from './util.js';
import { knowledgeFor } from './dialogue.js';
import { PROFILES } from './data/people.js';

export const aiState = { ollama: false, models: [], enabled: true, piper: false, online: false };

export async function refreshStatus(force = false) {
  try {
    const s = await api('/api/status' + (force ? '?refresh=1' : ''));
    Object.assign(aiState, { ollama: s.ollama, models: s.models, piper: s.piper, online: s.online, gazetteer: s.gazetteer, standalone: !!s.standalone });
  } catch { aiState.ollama = false; aiState.online = false; }
  return aiState;
}

function systemPrompt(c) {
  const prof = PROFILES[c.caller.profile];
  return `Tu joues le rôle d'un APPELANT qui téléphone aux sapeurs-pompiers (18) dans une simulation de formation en français.
Tu n'es PAS un assistant. Tu parles comme une vraie personne au téléphone : phrases courtes, oral, naturel.
Identité : ${c.caller.prenom} ${c.caller.nom}, ${c.caller.age} ans, profil "${prof.label}". Niveau de stress actuel : ${Math.round(c.stress)}/100.
Situation (ce que tu sais) :
${knowledgeFor(c)}
RÈGLES STRICTES :
- Réponds en 1 à 3 phrases maximum, sans guillemets ni didascalies.
- Tu dois transmettre EXACTEMENT les informations de la "réponse de référence" et rien de plus.
- N'invente JAMAIS d'adresse, de numéro, de nom de rue, de commune ou de chiffre.
- Si tu es très stressé, montre-le (hésitations, urgence), sinon reste posé.`;
}

function digitsOk(candidate, reference) {
  const ref = new Set((reference.match(/\d+/g) || []));
  return (candidate.match(/\d+/g) || []).every((d) => ref.has(d));
}

// Reformule la réponse de référence. Retourne null si indisponible ou non conforme.
export async function rephrase(c, operatorText, reference) {
  if (!aiState.enabled || !aiState.ollama) return null;
  const history = c.transcript.filter((m) => m.who !== 'sys').slice(-10).map((m) => ({ role: m.who === 'op' ? 'user' : 'assistant', content: m.text }));
  const messages = [
    { role: 'system', content: systemPrompt(c) },
    ...history.slice(0, -1),
    { role: 'user', content: `${operatorText}\n\n[Réponse de référence à reformuler naturellement, sans rien ajouter : « ${reference} »]` },
  ];
  try {
    const r = await api('/api/ai/chat', { body: { messages } });
    if (!r.ok || !r.text) return null;
    let t = r.text.replace(/^["«\s]+|["»\s]+$/g, '').replace(/\*[^*]+\*/g, '').trim();
    if (t.length < 2 || t.length > 420) return null;
    if (!digitsOk(t, reference)) return null;
    // La réponse doit conserver les noms propres de la référence (voie, commune)
    const caps = reference.match(/\b[A-ZÉÈ][a-zéèêàîôûç'-]{3,}/g) || [];
    if (caps.some((w) => !norm(t).includes(norm(w)) && /rue|route|avenue|chemin|arles|tarascon/i.test(w))) return null;
    return t;
  } catch { return null; }
}
