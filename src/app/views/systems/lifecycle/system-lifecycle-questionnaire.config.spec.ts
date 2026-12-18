import { SystemLifecycleAnswer } from '@api/models/system-lifecycle.model';
import {
  calculateLifecycleScores,
  LIFECYCLE_SECTIONS,
  toExplanationLines
} from './system-lifecycle-questionnaire.config';

describe('system lifecycle questionnaire config', () => {
  it('scores a complete questionnaire the same way the workbook does', () => {
    const answers: SystemLifecycleAnswer[] = LIFECYCLE_SECTIONS
      .flatMap(section => section.questions)
      .filter(question => question.required)
      .map(question => {
        const best = question.choices.reduce((a, b) => ((b.score ?? -Infinity) > (a.score ?? -Infinity) ? b : a));
        return { key: question.key, response: best.label, additionalComments: null };
      });

    const summary = calculateLifecycleScores(answers);

    expect(answers.length).toBe(43);
    expect(summary.businessScore).toBe(4);
    expect(summary.technicalScore).toBe(4.33);
    expect(summary.timeQuadrant).toBe('Invest');
  });

  it('splits "Term: definition" explanation lines but keeps plain guidance whole', () => {
    const lines = toExplanationLines([
      'Exceptional: Exceeds all business requirements.',
      'If Yes, specify duplicate system name(s)',
      'Note: these response choices should be aligned. Remove options as needed.'
    ]);

    expect(lines[0]).toEqual({ term: 'Exceptional', text: 'Exceeds all business requirements.' });
    expect(lines[1].term).toBeNull();
    expect(lines[2].term).toBe('Note');
  });
});
