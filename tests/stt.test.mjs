// Tests : correction de la reconnaissance vocale
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctTranscript, bestAlternative } from '../public/js/sttfix.js';

test('sigles et communes mal entendus', () => {
  assert.match(correctTranscript('mettez le en p l s'), /PLS/);
  assert.match(correctTranscript('vous êtes à taras con ?'), /Tarascon/);
  assert.match(correctTranscript('c\'est à fontvielle'), /Fontvieille/);
  assert.equal(correctTranscript('quelle est votre adresse'), 'quelle est votre adresse');
});

test('choisit la transcription la plus plausible', () => {
  const alts = [{ transcript: 'est-ce qu\'il est sein', confidence: 0.6 }, { transcript: 'est-ce qu\'il respire', confidence: 0.5 }];
  assert.equal(bestAlternative(alts), 'est-ce qu\'il respire');
  assert.equal(bestAlternative([{ transcript: 'bonjour', confidence: 0.9 }]), 'bonjour');
});
