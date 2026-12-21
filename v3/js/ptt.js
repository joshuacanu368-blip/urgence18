// Alternat (« push to talk ») : on maintient pour parler, on relâche pour envoyer. Sert à l'ordinateur et au téléphone.
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const pttSupported = !!SR;
const ANDROID = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

export class Ptt {
  start(onText, onError) {
    this.cancel();
    Object.assign(this, { hold: true, done: [], cur: '', onText, onError });
    this.run();
  }
  text() { return [...this.done, this.cur].join(' ').replace(/\s+/g, ' ').trim(); }
  run() {
    const r = new SR(); this.r = r;
    r.lang = 'fr-FR'; r.interimResults = true;
    r.continuous = !ANDROID; // sur Android, l'écoute continue répète les mots : on relance phrase par phrase
    r.onresult = (e) => { if (r !== this.r) return; this.cur = [...e.results].map((x) => x[0].transcript).join(' '); this.onText?.(this.text()); };
    r.onerror = (e) => { if (r === this.r && ['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(e.error)) { this.hold = false; this.onError?.(e.error); } };
    r.onend = () => {
      if (r !== this.r) return;
      if (this.cur) this.done.push(this.cur); this.cur = '';
      if (this.hold) { setTimeout(() => { if (this.hold && r === this.r) this.run(); }, 60); return; }
      this.r = null; this.fin?.();
    };
    try { r.start(); } catch { this.hold = false; this.onError?.('busy'); }
  }
  // Relâché : on attend les derniers mots (2,5 s au plus), puis on rend la phrase
  stop() {
    this.hold = false;
    if (!this.r) return Promise.resolve(this.text());
    return new Promise((resolve) => {
      let ok = false;
      this.fin = () => { if (ok) return; ok = true; this.fin = null; const t = this.text(); this.cancel(); resolve(t); };
      setTimeout(() => this.fin?.(), 2500);
      try { this.r.stop(); } catch { this.fin(); }
    });
  }
  cancel() { this.hold = false; const r = this.r; this.r = null; try { r?.abort(); } catch {} }
}
