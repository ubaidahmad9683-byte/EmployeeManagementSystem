import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { finalize, forkJoin } from 'rxjs';
import {
  EmployeeCatalogOption,
  EmployeeWorkExperience,
  SaveEmployeeWorkExperience,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { NotificationService } from '../../core/notification.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';

type ExperienceControls = {
  id: FormControl<string | null>;
  companyName: FormControl<string>;
  jobTitle: FormControl<string>;
  employmentType: FormControl<string>;
  workLocation: FormControl<string>;
  workMode: FormControl<string>;
  startDate: FormControl<string>;
  endDate: FormControl<string | null>;
  currentlyWorkingHere: FormControl<boolean>;
  skillsAndTechnologies: FormControl<string[]>;
  jobResponsibilities: FormControl<string>;
  projectDescription: FormControl<string>;
  noticePeriod: FormControl<string>;
  reasonForLeaving: FormControl<string>;
  skillSearch: FormControl<string>;
};

type ExperienceForm = FormGroup<ExperienceControls>;

const SKILLS = [
  'Angular', 'ASP.NET Core', 'AWS', 'Azure', 'C#', 'CSS', 'Docker', 'Figma',
  'Git', 'HTML', 'Java', 'JavaScript', 'Kubernetes', 'Microsoft SQL Server',
  'MongoDB', 'Node.js', 'PostgreSQL', 'Python', 'React', 'REST APIs',
  'RxJS', 'Selenium', 'TypeScript', 'UI/UX Design',
];

function dateRangeValidator(control: AbstractControl): ValidationErrors | null {
  const start: unknown = control.get('startDate')?.value;
  const end: unknown = control.get('endDate')?.value;
  const currentlyWorkingHere: unknown = control.get('currentlyWorkingHere')?.value;
  if (currentlyWorkingHere === true || typeof start !== 'string' || typeof end !== 'string' || !start || !end) {
    return null;
  }
  return end >= start ? null : { endBeforeStart: true };
}

@Component({
  selector: 'app-employee-work-experience',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    AppDateInputComponent,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSnackBarModule,
    ReactiveFormsModule,
  ],
  templateUrl: './employee-work-experience.component.html',
  styleUrl: './employee-work-experience.component.scss',
})
export class EmployeeWorkExperienceComponent implements OnInit {
  readonly employeeId = input.required<string>();
  readonly draftOnly = input(false);
  private readonly crm = inject(EmployeeCrmService);
  private readonly notifications = inject(NotificationService);

  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly companyOptions = signal<EmployeeCatalogOption[]>([]);
  readonly persistedExperiences = signal<EmployeeWorkExperience[]>([]);
  readonly form = new FormGroup({
    experiences: new FormArray<ExperienceForm>([]),
  });
  readonly today = new Date();
  readonly employmentTypes = ['Full-Time', 'Part-Time', 'Contract', 'Internship'];
  readonly workModes = ['Office', 'Remote', 'Hybrid'];
  readonly noticePeriods = ['Immediate', '7 days', '15 days', '30 days', '45 days', '60 days', '90 days', 'Negotiable'];
  get experienceArray(): FormArray<ExperienceForm> {
    return this.form.controls.experiences;
  }

  isDraftReadyAndValid(): boolean {
    return this.loaded() && this.form.valid;
  }

  getDraft(): SaveEmployeeWorkExperience[] | null {
    if (!this.loaded()) {
      this.error.set('Work experience is still loading or could not be loaded.');
      return null;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return null;
    }

    const experiences: SaveEmployeeWorkExperience[] = [];
    for (const experience of this.experienceArray.controls) {
      const value = experience.getRawValue();
      if (!value.startDate || (!value.currentlyWorkingHere && !value.endDate)) {
        experience.markAllAsTouched();
        return null;
      }

      experiences.push({
        id: value.id,
        companyName: value.companyName.trim(),
        jobTitle: value.jobTitle.trim(),
        employmentType: value.employmentType,
        workLocation: value.workLocation.trim(),
        workMode: value.workMode,
        startDate: value.startDate,
        endDate: value.currentlyWorkingHere || !value.endDate ? null : value.endDate,
        currentlyWorkingHere: value.currentlyWorkingHere,
        skillsAndTechnologies: value.skillsAndTechnologies,
        jobResponsibilities: value.jobResponsibilities.trim(),
        noticePeriod: value.noticePeriod,
        projectDescription: value.projectDescription.trim() || null,
        reasonForLeaving: value.reasonForLeaving.trim() || null,
      });
    }

    return experiences;
  }

  ngOnInit(): void {
    this.loadExperiences();
  }

  retryLoad(): void {
    this.error.set('');
    this.loadExperiences();
  }

  addExperience(): void {
    this.experienceArray.push(this.createExperienceForm());
    this.form.markAsDirty();
  }

  removeExperience(index: number): void {
    this.experienceArray.removeAt(index);
    this.form.markAsDirty();
  }

  setCurrentlyWorking(index: number, currentlyWorking: boolean): void {
    const endDate = this.experienceArray.at(index).controls.endDate;
    if (currentlyWorking) {
      endDate.reset(null, { emitEvent: false });
      endDate.clearValidators();
      endDate.disable({ emitEvent: false });
    } else {
      endDate.enable({ emitEvent: false });
      endDate.setValidators(Validators.required);
    }
    endDate.updateValueAndValidity({ emitEvent: false });
  }

  filteredSkills(selectedSkills: string[], queryValue: string): string[] {
    const query = queryValue.trim().toLocaleLowerCase();
    const matches = SKILLS.filter((skill) => !query || skill.toLocaleLowerCase().includes(query));
    return [...new Set([...selectedSkills, ...matches])];
  }

  selectedSkills(skills: string[]): string {
    if (!skills.length) {
      return '';
    }
    return skills.length > 3 ? `${skills.slice(0, 3).join(', ')} +${skills.length - 3}` : skills.join(', ');
  }

  clearSkillSearch(open: boolean, searchControl: FormControl<string>): void {
    if (!open) {
      searchControl.setValue('');
    }
  }

  cancel(): void {
    this.error.set('');
    this.replaceExperiences(this.persistedExperiences());
  }

  save(): void {
    if (this.draftOnly()) {
      return;
    }

    this.error.set('');
    if (this.saving()) {
      return;
    }

    const experiences = this.getDraft();
    if (!experiences) {
      return;
    }

    this.saving.set(true);
    this.crm
      .saveWorkExperiences(this.employeeId(), experiences)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (savedExperiences) => {
          this.persistedExperiences.set(savedExperiences);
          this.replaceExperiences(savedExperiences);
          this.notifications.success('Work experience saved.');
        },
        error: (error: HttpErrorResponse) => {
          this.error.set(error.status === 404
            ? 'The employee profile was not found. Reload the page and try again.'
            : 'Work experience could not be saved. Check your connection and try again.');
          this.notifications.error(this.error());
        },
      });
  }

  private loadExperiences(): void {
    this.loading.set(true);
    forkJoin({
      experiences: this.crm.getWorkExperiences(this.employeeId()),
      companies: this.crm.getEmployeeCatalog('companies'),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ experiences, companies }) => {
          this.companyOptions.set(companies);
          this.persistedExperiences.set(experiences);
          this.replaceExperiences(experiences);
          this.loaded.set(true);
        },
        error: (error: HttpErrorResponse) => {
          this.loaded.set(false);
          this.error.set(error.status === 404
            ? 'The employee profile was not found.'
            : 'Work experience could not be loaded. Please try again.');
        },
      });
  }

  private replaceExperiences(experiences: EmployeeWorkExperience[]): void {
    this.experienceArray.clear();
    for (const experience of experiences) {
      this.experienceArray.push(this.createExperienceForm(experience));
    }
    this.form.markAsPristine();
  }

  private createExperienceForm(experience?: EmployeeWorkExperience): ExperienceForm {
    const currentlyWorkingHere = experience?.currentlyWorkingHere ?? false;
    return new FormGroup<ExperienceControls>(
      {
        id: new FormControl<string | null>(experience?.id ?? null),
        companyName: new FormControl(experience?.companyName ?? '', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(200)],
        }),
        jobTitle: new FormControl(experience?.jobTitle ?? '', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(160)],
        }),
        employmentType: new FormControl(experience?.employmentType ?? '', {
          nonNullable: true,
          validators: Validators.required,
        }),
        workLocation: new FormControl(experience?.workLocation ?? '', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(200)],
        }),
        workMode: new FormControl(experience?.workMode ?? '', {
          nonNullable: true,
          validators: Validators.required,
        }),
        startDate: new FormControl(experience?.startDate ?? '', {
          nonNullable: true,
          validators: Validators.required,
        }),
        endDate: new FormControl<string | null>(
          {
            value: currentlyWorkingHere ? '' : (experience?.endDate ?? ''),
            disabled: currentlyWorkingHere,
          },
          currentlyWorkingHere ? [] : Validators.required,
        ),
        currentlyWorkingHere: new FormControl(currentlyWorkingHere, { nonNullable: true }),
        skillsAndTechnologies: new FormControl(experience?.skillsAndTechnologies ?? [], {
          nonNullable: true,
          validators: Validators.maxLength(30),
        }),
        jobResponsibilities: new FormControl(experience?.jobResponsibilities ?? '', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(2000)],
        }),
        projectDescription: new FormControl(experience?.projectDescription ?? '', {
          nonNullable: true,
          validators: Validators.maxLength(2000),
        }),
        noticePeriod: new FormControl(experience?.noticePeriod ?? '', {
          nonNullable: true,
          validators: Validators.required,
        }),
        reasonForLeaving: new FormControl(experience?.reasonForLeaving ?? '', {
          nonNullable: true,
          validators: Validators.maxLength(1000),
        }),
        skillSearch: new FormControl('', { nonNullable: true }),
      },
      { validators: dateRangeValidator },
    );
  }
}
