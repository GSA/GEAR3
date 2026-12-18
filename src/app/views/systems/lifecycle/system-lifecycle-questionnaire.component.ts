import { Component, HostListener, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { System } from '@api/models/systems.model';
import {
  SystemLifecycleAccess,
  SystemLifecycleAnswer,
  SystemLifecycleQuestionnaire,
  SystemLifecycleResponse,
  SystemLifecycleScoreSummary
} from '@api/models/system-lifecycle.model';
import { ApiService } from '@services/apis/api.service';
import {
  calculateLifecycleScores,
  ExplanationLine,
  GENERAL_SECTION,
  GeneralField,
  LIFECYCLE_CONTACT_EMAIL,
  LIFECYCLE_INSTRUCTIONS,
  LIFECYCLE_SECTIONS,
  LifecycleQuestion,
  LifecycleSection,
  toExplanationLines
} from './system-lifecycle-questionnaire.config';

const GENERAL_TAB = 'general';

@Component({
  selector: 'system-lifecycle-questionnaire',
  templateUrl: './system-lifecycle-questionnaire.component.html',
  styleUrls: ['./system-lifecycle-questionnaire.component.scss'],
  standalone: false
})
export class SystemLifecycleQuestionnaireComponent implements OnInit {
  public readonly sections = LIFECYCLE_SECTIONS;
  public readonly general = GENERAL_SECTION;
  public readonly instructions = LIFECYCLE_INSTRUCTIONS;
  public readonly contactEmail = LIFECYCLE_CONTACT_EMAIL;
  public readonly generalTab = GENERAL_TAB;

  public systemId: number;
  public fiscalYear: number;
  public detailsData: System;
  public access: SystemLifecycleAccess;
  public saved: SystemLifecycleQuestionnaire | null = null;
  public answers: { [key: string]: SystemLifecycleAnswer } = {};
  public scoreSummary: SystemLifecycleScoreSummary;
  public activeTab = GENERAL_TAB;
  public isDataReady = false;
  public isSaving = false;
  public isDirty = false;
  public showRequiredErrors = false;
  public statusMessage = '';
  public errorMessage = '';
  public loadError = '';

  private explanationCache = new Map<string, ExplanationLine[]>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService
  ) {}

  public ngOnInit(): void {
    this.fiscalYear = this.getCurrentFiscalYear();
    this.route.paramMap.subscribe(params => {
      this.systemId = Number(params.get('sysID'));
      this.load();
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  public warnOnUnsavedChanges(event: BeforeUnloadEvent): void {
    if (this.isDirty && this.canEdit) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  public get canEdit(): boolean {
    return !!this.access?.canEdit;
  }

  public get title(): string {
    return this.detailsData?.Name
      ? `${this.detailsData.Name} Lifecycle Questionnaire`
      : 'System Lifecycle Questionnaire';
  }

  public get activeSection(): LifecycleSection | undefined {
    return this.sections.find(section => section.key === this.activeTab);
  }

  public get isSubmitted(): boolean {
    return this.saved?.status === 'Submitted';
  }

  public sectionProgress(section: LifecycleSection): string {
    const required = section.questions.filter(question => question.required);
    if (!required.length) {
      const answered = section.questions.filter(question => this.answers[question.key]?.response).length;
      return `${answered}/${section.questions.length}`;
    }
    const answered = required.filter(question => this.answers[question.key]?.response).length;
    return `${answered}/${required.length}`;
  }

  public isSectionComplete(section: LifecycleSection): boolean {
    return section.questions
      .filter(question => question.required)
      .every(question => !!this.answers[question.key]?.response);
  }

  public explanationLines(question: LifecycleQuestion): ExplanationLine[] {
    if (!this.explanationCache.has(question.key)) {
      this.explanationCache.set(question.key, toExplanationLines(question.explanation));
    }
    return this.explanationCache.get(question.key);
  }

  // Highlights the explanation line describing the currently selected choice.
  public isSelectedExplanation(question: LifecycleQuestion, line: ExplanationLine): boolean {
    const response = this.answers[question.key]?.response;
    if (!response || !line.term) {
      return false;
    }
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const term = normalize(line.term);
    const choice = normalize(response.replace(/\(.*?\)/g, ''));
    return term === choice || choice.startsWith(term) || term.startsWith(choice);
  }

  public sourceValue(field: GeneralField): string {
    const value = this.detailsData?.[field.sourceField];
    if (value === null || value === undefined || value === '') {
      return 'Not available';
    }
    if (field.sourceField === 'Name' && this.detailsData.DisplayName && this.detailsData.DisplayName !== this.detailsData.Name) {
      return `${value} (${this.detailsData.DisplayName})`;
    }
    if (['BusPOC', 'TechPOC', 'SO'].includes(field.sourceField)) {
      return this.formatPocs(String(value));
    }
    return String(value);
  }

  public isQuestionMissing(question: LifecycleQuestion): boolean {
    return question.required && !this.answers[question.key]?.response;
  }

  public isYearInvalid(question: LifecycleQuestion): boolean {
    const response = this.answers[question.key]?.response;
    return question.inputType === 'year' && !!response && !/^\d{4}$/.test(response);
  }

  public onAnswerChange(): void {
    this.scoreSummary = calculateLifecycleScores(Object.values(this.answers));
    this.isDirty = true;
    this.statusMessage = '';
  }

  public selectTab(tab: string): void {
    this.activeTab = tab;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  public scoreText(score: number | null): string {
    return score === null ? '—' : score.toFixed(2);
  }

  public quadrantClass(): string {
    return `quadrant-${this.scoreSummary.timeQuadrant.toLowerCase().replace(/[^a-z]/g, '') || 'unknown'}`;
  }

  public signIn(): void {
    localStorage.setItem('redirectPath', this.router.url);
    window.location.href = '/beginAuth';
  }

  public goBackToSystem(): void {
    if (this.isDirty && this.canEdit && !window.confirm('You have unsaved changes. Leave without saving?')) {
      return;
    }
    this.router.navigate(['/systems', this.systemId]);
  }

  public save(submit: boolean): void {
    if (this.isSaving || !this.canEdit) {
      return;
    }
    this.scoreSummary = calculateLifecycleScores(Object.values(this.answers));
    this.errorMessage = '';
    this.statusMessage = '';
    this.showRequiredErrors = submit || this.isSubmitted;

    const invalidYear = this.sections
      .flatMap(section => section.questions)
      .find(question => this.isYearInvalid(question));
    if (invalidYear) {
      this.activeTab = invalidYear.key.split('_')[0];
      this.errorMessage = `${invalidYear.category} needs a 4-digit year.`;
      return;
    }

    if (this.showRequiredErrors && this.scoreSummary.missingKeys.length) {
      this.activeTab = this.scoreSummary.missingKeys[0].split('_')[0];
      this.errorMessage = `Answer all ${this.scoreSummary.missingKeys.length} remaining required questions before submitting.`;
      return;
    }

    this.isSaving = true;
    this.apiService.saveSystemLifecycleQuestionnaire(this.systemId, this.fiscalYear, {
      answers: Object.values(this.answers).map(({ key, response, additionalComments }) => ({ key, response, additionalComments })),
      submit,
      revision: this.saved?.revision ?? null
    }).subscribe({
      next: response => {
        this.applyResponse(response);
        this.statusMessage = submit ? 'Questionnaire submitted.' : 'Progress saved. You can return to finish it later.';
        this.isSaving = false;
      },
      error: (error: HttpErrorResponse) => {
        this.errorMessage = error?.error?.message || 'Unable to save the questionnaire.';
        this.isSaving = false;
      }
    });
  }

  private load(): void {
    this.isDataReady = false;
    this.loadError = '';
    this.errorMessage = '';
    this.statusMessage = '';
    forkJoin({
      system: this.apiService.getOneSys(this.systemId),
      lifecycle: this.apiService.getSystemLifecycleQuestionnaire(this.systemId, this.fiscalYear)
    }).subscribe({
      next: ({ system, lifecycle }) => {
        if (!system) {
          this.loadError = 'Unable to load this business system.';
        } else {
          this.detailsData = system;
          this.applyResponse(lifecycle);
        }
        this.isDataReady = true;
      },
      error: (error: HttpErrorResponse) => {
        this.loadError = error?.error?.message || 'Unable to load the lifecycle questionnaire.';
        this.isDataReady = true;
      }
    });
  }

  private applyResponse({ access, questionnaire }: SystemLifecycleResponse): void {
    this.access = access;
    this.saved = questionnaire;
    this.answers = {};
    const keys = [
      ...this.general.fields.map(field => field.key),
      ...this.sections.flatMap(section => section.questions.map(question => question.key))
    ];
    for (const key of keys) {
      this.answers[key] = { key, response: null, additionalComments: null };
    }
    for (const answer of questionnaire?.answers ?? []) {
      if (this.answers[answer.key]) {
        this.answers[answer.key] = { ...answer };
      }
    }
    this.scoreSummary = calculateLifecycleScores(Object.values(this.answers));
    this.isDirty = false;
  }

  private formatPocs(value: string): string {
    // get_systems.sql formats POCs as "Role:Name, email, phone; Name, email, phone".
    const people = value.substring(value.indexOf(':') + 1).split(';')
      .map(person => person.split(',').map(part => part.trim()))
      .filter(([name]) => !!name)
      .map(([name, email]) => (email ? `${name} (${email})` : name));
    return people.length ? people.join('; ') : 'Not available';
  }

  private getCurrentFiscalYear(): number {
    const now = new Date();
    return now.getFullYear() + (now.getMonth() >= 9 ? 1 : 0);
  }
}
