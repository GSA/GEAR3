const test = require('node:test');
const assert = require('node:assert/strict');
const questionnaire = require('../data/system-lifecycle-questionnaire.json');
const { scoreQuestionnaire } = require('../util/system-lifecycle-scoring');

const QUESTIONS = questionnaire.sections.flatMap(section => section.questions);
const REQUIRED = QUESTIONS.filter(question => question.required);

const answerFor = (key, response) => ({ key, response, additionalComments: null });

const chooseScore = (key, score) => {
  const question = QUESTIONS.find(item => item.key === key);
  return answerFor(key, question.choices.find(choice => choice.score === score).label);
};

const answerAll = pick => REQUIRED.map(question => answerFor(question.key, pick(question).label));

test('questionnaire matches the workbook shape: 43 scored questions', () => {
  const count = key => REQUIRED.filter(question => question.key.startsWith(`${key}_`)).length;
  assert.equal(count('business'), 19);
  assert.equal(count('technical'), 17);
  assert.equal(count('architecture'), 7);
  assert.equal(count('cost'), 0);
});

test('a fully answered questionnaire is scored and placed in a quadrant', () => {
  const best = question => question.choices.reduce((a, b) => (b.score > a.score ? b : a));
  const summary = scoreQuestionnaire(answerAll(best));

  assert.deepEqual(summary.missingKeys, []);
  assert.equal(summary.overallPercent, 100);
  assert.equal(summary.timeQuadrant, 'Invest');
});

test('Don’t Know / NA counts as answered with a score of -1', () => {
  const dontKnow = question => question.choices.find(choice => choice.score === -1)
    || question.choices.reduce((a, b) => (b.score < a.score ? b : a));
  const summary = scoreQuestionnaire(answerAll(dontKnow));

  assert.deepEqual(summary.missingKeys, []);
  assert.equal(summary.timeQuadrant, 'Eliminate');
});

test('scores stay incomplete until every scored question is answered', () => {
  const summary = scoreQuestionnaire([]);

  assert.equal(summary.businessScore, null);
  assert.equal(summary.technicalScore, null);
  assert.equal(summary.timeQuadrant, 'Questions Incomplete');
  assert.equal(summary.missingKeys.length, 43);
});

test('a technical score of exactly 2.5 leaves the quadrant unresolved, as in the workbook', () => {
  const answers = REQUIRED
    .filter(question => question.key.startsWith('business_'))
    .map(question => answerFor(question.key, question.choices[0].label));
  // Technical + architecture totals 60 over 24 questions = 2.5.
  const technicalScores = [2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 1, 1, 1, 1];
  technicalScores.forEach((score, index) => answers.push(chooseScore(`technical_${index + 1}`, score)));
  [3, 5, 4, 4, 3, 1, 1].forEach((score, index) => answers.push(chooseScore(`architecture_${index + 15}`, score)));

  const summary = scoreQuestionnaire(answers);
  assert.equal(summary.technicalScore, 2.5);
  assert.equal(summary.timeQuadrant, '??');
});

test('unknown choices for a dropdown question are rejected', () => {
  assert.throws(
    () => scoreQuestionnaire([answerFor('business_1', 'not an available response')]),
    { statusCode: 400 }
  );
});
