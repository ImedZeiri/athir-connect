import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { managerGuard } from './core/guards/manager.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/home/home-page.component').then(
        (m) => m.HomePageComponent,
      ),
    data: { titleKey: 'seo.homeTitle', descriptionKey: 'seo.homeDescription' },
  },
  {
    path: 'about',
    loadComponent: () =>
      import('./features/about/about-page.component').then(
        (m) => m.AboutPageComponent,
      ),
    data: { titleKey: 'seo.aboutTitle' },
  },
  {
    path: 'services',
    loadComponent: () =>
      import('./features/services/services-page.component').then(
        (m) => m.ServicesPageComponent,
      ),
    data: { titleKey: 'seo.servicesTitle' },
  },
  {
    path: 'services/language-training',
    loadComponent: () =>
      import('./features/language-training/language-training-page.component').then(
        (m) => m.LanguageTrainingPageComponent,
      ),
    data: { titleKey: 'service.languageTraining.title' },
  },
  {
    path: 'services/exam-preparation',
    loadComponent: () =>
      import('./features/exam-preparation/exam-preparation-page.component').then(
        (m) => m.ExamPreparationPageComponent,
      ),
    data: { titleKey: 'service.examPreparation.title' },
  },
  {
    path: 'services/student-visa',
    loadComponent: () =>
      import('./features/student-visa/student-visa-page.component').then(
        (m) => m.StudentVisaPageComponent,
      ),
    data: { titleKey: 'service.studentVisa.title' },
  },
  {
    path: 'services/university-admissions',
    loadComponent: () =>
      import('./features/university-admissions/university-admissions-page.component').then(
        (m) => m.UniversityAdmissionsPageComponent,
      ),
    data: { titleKey: 'service.universityAdmissions.title' },
  },
  {
    path: 'services/diploma-equivalence',
    loadComponent: () =>
      import('./features/diploma-equivalence/diploma-equivalence-page.component').then(
        (m) => m.DiplomaEquivalencePageComponent,
      ),
    data: { titleKey: 'service.diplomaEquivalence.title' },
  },
  {
    path: 'services/immigration',
    loadComponent: () =>
      import('./features/immigration/immigration-page.component').then(
        (m) => m.ImmigrationPageComponent,
      ),
    data: { titleKey: 'service.immigration.title' },
  },
  {
    path: 'pre-registration',
    loadComponent: () =>
      import('./features/pre-registration/pre-registration-page.component').then(
        (m) => m.PreRegistrationPageComponent,
      ),
    data: { titleKey: 'registration.heading.title' },
  },
  {
    path: 'contact',
    loadComponent: () =>
      import('./features/contact/contact-page.component').then(
        (m) => m.ContactPageComponent,
      ),
    data: { titleKey: 'seo.contactTitle' },
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login-page.component').then(
        (m) => m.LoginPageComponent,
      ),
    data: { titleKey: 'app.login' },
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard-page/dashboard-page.component').then(
        (m) => m.DashboardPageComponent,
      ),
    data: { titleKey: 'app.dashboard' },
  },
  {
    path: 'meetings',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/meetings/meetings.component').then(
        (m) => m.MeetingsComponent,
      ),
    data: { titleKey: 'app.meetings' },
  },
  {
    path: 'recordings',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/recordings/recordings.component').then(
        (m) => m.RecordingsComponent,
      ),
    data: { titleKey: 'app.recordings' },
  },
  {
    path: 'recordings/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/recording-detail/recording-detail.component').then(
        (m) => m.RecordingDetailComponent,
      ),
    data: { titleKey: 'app.recordings' },
  },
  {
    path: 'payments',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/payments/payments.component').then(
        (m) => m.PaymentsComponent,
      ),
    data: { titleKey: 'app.payments' },
  },
  {
    path: 'registrations',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/registrations/registrations.component').then(
        (m) => m.RegistrationsComponent,
      ),
    data: { titleKey: 'app.registrations' },
  },
  {
    path: 'accounts',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/accounts/accounts.component').then(
        (m) => m.AccountsComponent,
      ),
    data: { titleKey: 'app.accounts' },
  },
  {
    path: 'archive',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/archive/archive.component').then(
        (m) => m.ArchiveComponent,
      ),
    data: { titleKey: 'app.archive' },
  },
  {
    path: 'archive/trash',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/archive/archive-trash.component').then(
        (m) => m.ArchiveTrashComponent,
      ),
    data: { titleKey: 'app.archive' },
  },
  {
    path: 'archive/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/archive/archive-folder-detail.component').then(
        (m) => m.ArchiveFolderDetailComponent,
      ),
    data: { titleKey: 'app.archive' },
  },
  {
    path: 'settings/home',
    canActivate: [authGuard, managerGuard],
    loadComponent: () =>
      import('./features/settings/home-settings.component').then(
        (m) => m.HomeSettingsComponent,
      ),
    data: { titleKey: 'app.dashboard' },
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found-page.component').then(
        (m) => m.NotFoundPageComponent,
      ),
    data: { titleKey: 'seo.notFoundTitle' },
  },
];
