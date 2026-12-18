export interface SystemLifecycleAnswer {
  key: string;
  response: string | null;
  additionalComments: string | null;
  sourceValue?: string | null;
}

export interface SystemLifecycleQuestionnaire {
  id: number;
  fiscalYear: number;
  templateVersion: string;
  status: 'Draft' | 'Submitted';
  businessScore: number | null;
  technicalScore: number | null;
  timeQuadrant: string;
  revision: number;
  createdBy: string;
  createdDate: string;
  updatedBy: string;
  updatedDate: string;
  submittedBy: string | null;
  submittedDate: string | null;
  answers: SystemLifecycleAnswer[];
}

export interface SystemLifecycleAccess {
  signedIn: boolean;
  email: string | null;
  roles: string[];
  isAdmin: boolean;
  canEdit: boolean;
}

export interface SystemLifecycleResponse {
  access: SystemLifecycleAccess;
  questionnaire: SystemLifecycleQuestionnaire | null;
}

export interface SystemLifecycleQuestionnairePayload {
  answers: SystemLifecycleAnswer[];
  submit: boolean;
  revision: number | null;
}

export interface SystemLifecycleScoreSummary {
  businessScore: number | null;
  technicalScore: number | null;
  timeQuadrant: string;
  businessAnswered: number;
  businessRequired: number;
  technicalAnswered: number;
  technicalRequired: number;
  architectureAnswered: number;
  architectureRequired: number;
  overallPercent: number;
  missingKeys: string[];
}
