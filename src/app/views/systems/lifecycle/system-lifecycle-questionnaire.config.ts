import {
  SystemLifecycleAnswer,
  SystemLifecycleScoreSummary
} from '@api/models/system-lifecycle.model';
import questionnaire from '@api/data/system-lifecycle-questionnaire.json';

// The questionnaire definition and choice scores live in api/data so the API and UI share one source.

export interface LifecycleChoice {
  label: string;
  score?: number;
}

export interface LifecycleQuestion {
  key: string;
  number: number;
  category: string;
  prompt: string;
  explanation: string[];
  inputType: 'select' | 'year';
  required: boolean;
  choices: LifecycleChoice[];
}

export interface LifecycleSection {
  key: string;
  title: string;
  description: string;
  questions: LifecycleQuestion[];
}

export interface GeneralField {
  key: string;
  label: string;
  sourceField: 'Name' | 'Description' | 'BusOrg' | 'BusPOC' | 'TechPOC' | 'SO' | 'ID';
}

export interface ExplanationLine {
  term: string | null;
  text: string;
}

export const LIFECYCLE_TEMPLATE_VERSION: string = questionnaire.templateVersion;
export const LIFECYCLE_CONTACT_EMAIL: string = questionnaire.contactEmail;
export const LIFECYCLE_INSTRUCTIONS: string[] = questionnaire.instructions;
export const GENERAL_SECTION = questionnaire.general as {
  title: string;
  description: string;
  fields: GeneralField[];
};
export const LIFECYCLE_SECTIONS = questionnaire.sections as LifecycleSection[];

const QUESTIONS = LIFECYCLE_SECTIONS.flatMap(section => section.questions);
const QUESTION_BY_KEY = new Map(QUESTIONS.map(question => [question.key, question]));

const requiredKeys = (sectionKey: string): string[] => QUESTIONS
  .filter(question => question.required && question.key.startsWith(`${sectionKey}_`))
  .map(question => question.key);

const BUSINESS_KEYS = requiredKeys('business');
const TECHNICAL_KEYS = requiredKeys('technical');
const ARCHITECTURE_KEYS = requiredKeys('architecture');
const TECHNICAL_COMBINED_KEYS = [...TECHNICAL_KEYS, ...ARCHITECTURE_KEYS];

// Splits "Term: definition" so the term can be emphasized; lines without a short leading term are kept whole.
export const toExplanationLines = (lines: string[]): ExplanationLine[] => lines.map(line => {
  const match = /^([^:]{1,60}):\s+(.+)$/.exec(line);
  return match && !match[1].includes('.')
    ? { term: match[1], text: match[2] }
    : { term: null, text: line };
});

const averageOf = (keys: string[], answerMap: Map<string, SystemLifecycleAnswer>) => {
  let total = 0;
  const missing: string[] = [];
  for (const key of keys) {
    const response = answerMap.get(key)?.response;
    const choice = QUESTION_BY_KEY.get(key)?.choices.find(item => item.label === response);
    if (choice?.score === undefined) {
      missing.push(key);
    } else {
      total += choice.score;
    }
  }
  return {
    answered: keys.length - missing.length,
    missing,
    score: missing.length ? null : Number((total / keys.length).toFixed(2))
  };
};

const getQuadrant = (business: number | null, technical: number | null): string => {
  if (business === null || technical === null) return 'Questions Incomplete';
  if (business > 2.5 && technical > 2.5) return 'Invest';
  if (business > 2.5 && technical < 2.5) return 'Migrate';
  if (business < 2.5 && technical > 2.5) return 'Tolerate';
  if (business < 2.5 && technical < 2.5) return 'Eliminate';
  return '??';
};

export const calculateLifecycleScores = (answers: SystemLifecycleAnswer[]): SystemLifecycleScoreSummary => {
  const answerMap = new Map(answers.map(answer => [answer.key, answer]));
  const business = averageOf(BUSINESS_KEYS, answerMap);
  const technical = averageOf(TECHNICAL_KEYS, answerMap);
  const architecture = averageOf(ARCHITECTURE_KEYS, answerMap);
  const technicalCombined = averageOf(TECHNICAL_COMBINED_KEYS, answerMap);
  const requiredCount = BUSINESS_KEYS.length + TECHNICAL_COMBINED_KEYS.length;

  return {
    businessScore: business.score,
    technicalScore: technicalCombined.score,
    timeQuadrant: getQuadrant(business.score, technicalCombined.score),
    businessAnswered: business.answered,
    businessRequired: BUSINESS_KEYS.length,
    technicalAnswered: technical.answered,
    technicalRequired: TECHNICAL_KEYS.length,
    architectureAnswered: architecture.answered,
    architectureRequired: ARCHITECTURE_KEYS.length,
    overallPercent: Math.round((business.answered + technicalCombined.answered) / requiredCount * 100),
    missingKeys: [...business.missing, ...technicalCombined.missing]
  };
};
