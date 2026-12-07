// Configuration locale. Tout est facultatif : le jeu fonctionne sans Ollama ni Piper.
// Pour personnaliser sans toucher à ce fichier, créez config.local.json à la racine du projet.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const defaults = {
  port: 3018,
  // 127.0.0.1 = ce PC uniquement ; 0.0.0.0 = accessible depuis un téléphone du même Wi-Fi
  host: process.env.U18_HOST || '127.0.0.1',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'mistral',          // n'importe quel modèle installé fonctionne
  ollamaTimeoutMs: 20000,
  piperPath: '',                   // ex : C:\\piper\\piper.exe
  piperVoices: {},                 // ex : { "homme": "C:\\piper\\fr_FR-gilles-low.onnx", "femme": "C:\\piper\\fr_FR-siwis-medium.onnx" }
};

let local = {};
try { local = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.local.json'), 'utf8')); } catch {}
module.exports = { ...defaults, ...local };
