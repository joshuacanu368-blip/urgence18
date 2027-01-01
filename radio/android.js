// Radio du téléphone : petit complément pour Android.
//  - Dans l'appli « URGENCE 18 Radio » : la voix, le micro et la vibration passent par le téléphone (l'appli n'a pas
//    ceux du navigateur), et la touche « Scanner » lit le QR code de l'ordinateur.
//  - Dans le navigateur d'un téléphone Android : propose d'ouvrir la radio dans l'appli (ou de l'installer).
// La radio elle-même (radio.js) ne change pas.
(function () {
  'use strict';
  var A = window.U18Android;
  var APK_PAGE = 'https://joshuacanu368-blip.github.io/urgence18/app/radio-android.html';

  if (A) {
    // ---------- Voix du téléphone ----------
    var n = 0, waiting = {};
    window.__u18tts = function (id, ev) {
      var u = waiting[id]; if (!u) return;
      if (ev === 'start') { if (u.onstart) u.onstart({}); return; }
      delete waiting[id];
      var f = ev === 'end' ? u.onend : u.onerror; if (f) f({ error: ev });
    };
    var Utt = function (text) { this.text = text || ''; this.lang = 'fr-FR'; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; };
    var voices = [{ name: 'Voix du téléphone', lang: 'fr-FR', voiceURI: 'android', localService: true, default: true }];
    var synth = {
      speaking: false, pending: false, paused: false, onvoiceschanged: null,
      getVoices: function () { return voices; },
      speak: function (u) {
        var id = String(++n);
        if (!u.text) { setTimeout(function () { if (u.onend) u.onend({}); }, 0); return; }
        waiting[id] = u; A.speak(id, String(u.text), +u.rate || 1, +u.pitch || 1, u.volume == null ? 1 : +u.volume);
      },
      cancel: function () { var l = Object.keys(waiting).map(function (k) { return waiting[k]; }); waiting = {}; A.stopSpeak(); l.forEach(function (u) { if (u.onend) u.onend({}); }); },
      pause: function () {}, resume: function () {}, addEventListener: function () {}, removeEventListener: function () {},
    };
    try { Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); } catch (e) { window.speechSynthesis = synth; }
    window.SpeechSynthesisUtterance = Utt;

    // ---------- Micro : reconnaissance de la voix du téléphone ----------
    var cur = null;
    window.__u18sr = function (ev, data) {
      var r = cur; if (!r) return;
      if (ev === 'result') {
        var list = []; try { list = JSON.parse(data); } catch (e) {}
        var results = list.map(function (x) { var alt = [{ transcript: x.t, confidence: 0.9 }]; alt.isFinal = !!x.f; alt.item = function (i) { return alt[i]; }; return alt; });
        results.item = function (i) { return results[i]; };
        if (r.onresult) r.onresult({ results: results, resultIndex: 0 });
      } else if (ev === 'error') { if (r.onerror) r.onerror({ error: data }); }
      else if (ev === 'end') { cur = null; if (r.onend) r.onend({}); }
      else if (ev === 'start' && r.onstart) r.onstart({});
    };
    var SR = function () { this.lang = 'fr-FR'; this.interimResults = false; this.continuous = false; this.maxAlternatives = 1; };
    SR.prototype.start = function () { if (cur && cur !== this) A.srCancel(); cur = this; A.srStart(this.lang || 'fr-FR', !!this.interimResults); };
    SR.prototype.stop = function () { if (cur === this) A.srStop(); };
    SR.prototype.abort = function () { if (cur === this) { cur = null; A.srCancel(); } };
    SR.prototype.addEventListener = function () {};
    window.SpeechRecognition = window.webkitSpeechRecognition = SR;

    // ---------- Vibration ----------
    try { Object.defineProperty(navigator, 'vibrate', { value: function (p) { A.vibrate(JSON.stringify(p)); return true; }, configurable: true }); } catch (e) {}

    // ---------- Scanner le QR code de l'ordinateur ----------
    var addrOf = function (text) {
      text = String(text || '').trim();
      var h = text.indexOf('#') >= 0 ? text.slice(text.indexOf('#') + 1) : text;
      try { var q = new URL(text).searchParams.get('r'); if (q) h = q; } catch (e) {}
      h = decodeURIComponent(h).replace(/\s/g, '');
      return /^\d{9}(~(b|w\d{1,3}(\.\d{1,3}){3}))?$/.test(h) ? h : null;
    };
    window.__u18scan = function (text) { // résultat du scanner du téléphone
      var a = addrOf(text);
      if (a) { if (location.hash.slice(1) === a) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = a; }
      else if (text) alert('Ce QR code n\'est pas celui de la radio URGENCE 18.');
    };
    // Scanner : caméra du téléphone + détecteur de QR code intégré à Android (rien à télécharger)
    var scan = function () {
      if (!window.BarcodeDetector || !navigator.mediaDevices) { alert('Scanner indisponible sur ce téléphone : ouvrez l\'appareil photo et visez le QR code de l\'ordinateur, ou tapez le code sur le clavier de la radio.'); return; }
      var d = document.createElement('div'), stream = null, timer = null, done = false;
      d.setAttribute('style', 'position:fixed;inset:0;z-index:99;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#fff');
      d.innerHTML = '<video autoplay playsinline muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>'
        + '<div style="position:absolute;top:50%;left:50%;width:62vw;height:62vw;max-width:360px;max-height:360px;transform:translate(-50%,-60%);border:3px solid #f0a020;border-radius:14px;box-shadow:0 0 0 100vmax rgba(0,0,0,.35)"></div>'
        + '<p id="u18scanmsg" style="position:absolute;bottom:110px;left:0;right:0;margin:0 20px;text-align:center;font-size:16px;text-shadow:0 1px 3px #000">Démarrage de la caméra…<br><small style="color:#aab">(Radio → « 📻 Téléphone »)</small></p>'
        + '<button type="button" style="position:absolute;bottom:40px;left:50%;transform:translateX(-50%);background:#e03a3a;color:#fff;border:0;border-radius:10px;padding:12px 28px;font-size:16px">Annuler</button>';
      var stop = function () { done = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); d.remove(); };
      d.querySelector('button').onclick = stop;
      document.body.appendChild(d);
      var v = d.querySelector('video'), det = new BarcodeDetector({ formats: ['qr_code'] });
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }).then(function (s) {
        stream = s; v.srcObject = s; var m = d.querySelector('#u18scanmsg'); if (m) m.firstChild.textContent = 'Visez le QR code affiché par l\'ordinateur'; return v.play();
      }).then(function look() {
        if (done) return;
        det.detect(v).then(function (codes) {
          if (done) return;
          if (codes.length) { var t = codes[0].rawValue; stop(); window.__u18scan(t); return; }
          timer = setTimeout(look, 200);
        }, function () { timer = setTimeout(look, 400); });
      }).catch(function () { stop(); alert('La caméra est refusée ou indisponible. Autorisez la caméra pour l\'appli URGENCE 18 Radio dans les réglages du téléphone.'); });
    };
    window.U18App = { scan: scan };
    return;
  }

  // ---------- Navigateur d'un téléphone Android : ouvrir dans l'appli ----------
  if (!/android/i.test(navigator.userAgent)) return;
  var h = location.hash.slice(1);
  try { if (!h || sessionStorage.getItem('u18-radio-appask') === h) return; sessionStorage.setItem('u18-radio-appask', h); } catch (e) {}
  var needApp = /~[bw]/.test(h);
  var intent = 'intent://radio?r=' + encodeURIComponent(h) + '#Intent;scheme=urgence18radio;package=fr.urgence18.radio;S.browser_fallback_url=' + encodeURIComponent(APK_PAGE + '?r=' + encodeURIComponent(h)) + ';end';
  var show = function () {
    var d = document.createElement('div');
    d.setAttribute('style', 'position:fixed;inset:0;z-index:99;background:rgba(5,8,14,.88);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif');
    d.innerHTML = '<div style="background:#121a2e;color:#e8ecf4;border:1px solid #24304d;border-top:4px solid #e03a3a;border-radius:14px;padding:22px 20px;max-width:360px;width:100%;text-align:center">'
      + '<div style="font-size:40px">📻</div><h2 style="margin:6px 0 8px;font-size:20px">Radio URGENCE 18</h2>'
      + '<p style="color:#9aa7c2;font-size:15px;margin:0 0 16px">' + (needApp ? 'Ce mode de liaison (' + (h.indexOf('~b') >= 0 ? 'Bluetooth' : 'Wi-Fi sans Internet') + ') a besoin de l\'appli Android.' : 'Ouvrez la radio dans l\'appli Android (conseillé), ou continuez dans le navigateur.') + '</p>'
      + '<a href="' + intent + '" style="display:block;background:#f0a020;color:#111;font-weight:700;font-size:17px;padding:14px;border-radius:10px;text-decoration:none">📲 Ouvrir dans l\'appli</a>'
      + '<p style="color:#9aa7c2;font-size:13px;margin:8px 0 14px">Pas encore l\'appli ? Le bouton propose de l\'installer.</p>'
      + '<button type="button" style="background:none;border:1px solid #3a4666;color:#e8ecf4;border-radius:10px;padding:11px;width:100%;font-size:15px">Continuer dans le navigateur</button></div>';
    d.querySelector('button').onclick = function () { d.remove(); };
    document.body.appendChild(d);
  };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
