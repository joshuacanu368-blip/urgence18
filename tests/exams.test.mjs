// Examens de grade : chaque examen a ses propres questions, jamais une question en double,
// et un niveau de difficulté qui monte avec le grade.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.window ||= { addEventListener() {}, open() {} };
globalThis.localStorage ||= mem(); globalThis.sessionStorage ||= mem();
const { QUESTIONS } = await import('../public/js/data/exams.js');
const { GRADES } = await import('../public/js/progress.js');
const { examQuestions } = await import('../public/js/rewards.js');

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

test('aucune question en double dans toute la banque', () => {
  const seen = new Set();
  for (const q of QUESTIONS) { assert.ok(!seen.has(norm(q.q)), `doublon : ${q.q}`); seen.add(norm(q.q)); }
});

test('un niveau par examen, au moins 8 questions chacun, réponses valides', () => {
  for (let n = 1; n < GRADES.length; n++) assert.ok(QUESTIONS.filter((q) => q.n === n).length >= 8, `examen ${n} : pas assez de questions`);
  for (const q of QUESTIONS) {
    assert.ok(q.r.length >= 3 && q.ok >= 0 && q.ok < q.r.length, q.q);
    assert.equal(new Set(q.r).size, q.r.length, `réponses en double : ${q.q}`);
  }
});

test('chaque examen ne pose que ses questions : jamais une question d\'un autre examen', () => {
  const asked = new Map(); // question → examen
  for (let target = 1; target < GRADES.length; target++) {
    for (let k = 0; k < 30; k++) { // y compris quand on le repasse
      const qs = examQuestions(target);
      assert.equal(qs.length, 8);
      assert.equal(new Set(qs.map((q) => q.q)).size, 8, 'question en double dans un même examen');
      for (const q of qs) {
        assert.equal(q.n, target);
        assert.ok(!asked.has(q.q) || asked.get(q.q) === target, `« ${q.q} » dans deux examens`);
        asked.set(q.q, target);
        const orig = QUESTIONS.find((x) => x.q === q.q); // réponses mélangées, bonne réponse conservée
        assert.equal(q.r[q.ok], orig.r[orig.ok]);
      }
    }
  }
});
