import {
  afterNextRender,
  Component,
  ChangeDetectorRef,
  effect,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  NgZone,
  PLATFORM_ID,
  AfterViewInit,
  OnInit,
  signal,
  inject,
  Input,
  OnDestroy,
  Output,
  ViewChild
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink } from '@angular/router';
import { filter, finalize, Subscription } from 'rxjs';
import { activeLanguage } from '../../core/data/home-translations';
import { UserRole, AuthService } from '../../core/services/auth.service';
import { LoginModalService } from '../../core/services/login-modal.service';
import { MeetingModalService } from '../../core/services/meeting-modal.service';
import { MeetingCreateError, MeetingsService, RecurrenceCycle } from '../../core/services/meetings.service';
import { NotificationsService } from '../../core/services/notifications.service';
import { Account, AccountsService, SchoolClass } from '../../core/services/accounts.service';

interface HeaderLink {
  key: string;
  path: string;
  exact?: boolean;
  icon?: string;
}

export interface JoinMeetingRequest {
  meetingId: string;
  password: string;
}

export interface CreateMeetingRequest {
  title: string;
  host: string;
  meetingId: string;
  password: string;
  startNow: boolean;
  /** ISO 8601 */
  startsAt: string;
  durationMinutes?: number;
  isRecurring: boolean;
  recurrenceCycle?: RecurrenceCycle;
  description?: string;
  participantGroups: string[];
  participantIds: number[];
  classIds: number[];
  recordingEnabled: boolean;
  waitingRoomEnabled: boolean;
}

type CreateMode = 'now' | 'schedule';

interface CreatedSummary {
  internalId: string;
  meetingId: string;
  password: string;
  title: string;
  startNow: boolean;
  startsAt: string;
  durationMinutes?: number;
  isRecurring: boolean;
  recurrenceCycle?: RecurrenceCycle;
  host: string;
  description?: string;
  participantGroups: string[];
  participantIds: number[];
  classIds: number[];
  recordingEnabled: boolean;
  waitingRoomEnabled: boolean;
}

const ICS_RRULE: Record<RecurrenceCycle, string> = {
  daily: 'FREQ=DAILY',
  weekly: 'FREQ=WEEKLY',
  biweekly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY'
};

const ICONS = {
  dashboard: 'M3 3h5.5v5.5H3zM11.5 3H17v5.5h-5.5zM3 11.5h5.5V17H3zM11.5 11.5H17V17h-5.5z',
  meetings: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h6A1.5 1.5 0 0 1 12 6.5v7a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 3 13.5v-7ZM12 8.5l5-2.5v8l-5-2.5',
  recordings: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM8.5 7.2v5.6L13 10Z',
  chat: 'M4 4.5h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
  registrations: 'M6 3.5h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1ZM8 3v2h4V3M7.5 9h5M7.5 12h5',
  accounts: 'M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2.5 16c0-2.5 2.2-4.2 5-4.2s5 1.7 5 4.2M14 8.5a2 2 0 1 0 0-4M14.5 11.8c1.7.3 3 1.6 3 4',
  archive: 'M2 5.5A1.5 1.5 0 0 1 3.5 4h4l2 2h6A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 2 13V5.5Z'
} as const;

interface LanguageOption {
  code: string;
  nativeName: string;
}

type Dict = Record<string, string>;

const FALLBACK_LABELS: Record<string, Dict> = {
  fr: {
    'header.eyebrow': 'Apprendre, échanger, progresser',
    'header.openMenu': 'Ouvrir la navigation',
    'header.closeMenu': 'Fermer la navigation',
    'header.navigation': 'Navigation principale',
    'header.language': 'Choisir la langue',
    'brand.tagline': 'La connexion qui vous fait avancer',
    'app.dashboard': 'Tableau de bord',
    'app.meetings': 'Réunions',
    'app.recordings': 'Enregistrements',
    'app.chat': 'Canal général',
    'app.registrations': 'Inscriptions et paiements',
    'app.accounts': 'Comptes',
    'app.archive': 'Archive',
    'app.homeSettings': 'Réglages accueil',
    'app.cta.join': 'Rejoindre',
    'app.cta.create': 'Créer',
    'app.login': 'Se connecter',
    'app.logout': 'Se déconnecter',
    'app.loading': 'Chargement…',
    'app.role.student': 'Étudiant',
    'app.role.teacher': 'Enseignant',
    'app.role.manager': 'Manager',
    'app.role.founder': 'Founder',
    'app.space.student': 'Espace étudiant',
    'app.space.teacher': 'Espace enseignant',
    'app.space.manager': 'Espace gestion',
    'app.space.founder': 'Espace gestion',
    'app.userMenu': 'Menu du compte',
    'app.backSite': 'Retour au site',
    'app.join.title': 'Rejoindre une réunion',
    'app.join.subtitle': 'Entrez l\'identifiant et le mot de passe fournis par votre enseignant.',
    'app.join.id': 'Identifiant de la réunion',
    'app.join.password': 'Mot de passe',
    'app.join.idPlaceholder': 'ex. ABC-123-XYZ',
    'app.join.passwordPlaceholder': '••••••',
    'app.join.submit': 'Rejoindre',
    'app.join.cancel': 'Annuler',
    'app.join.required': 'Ce champ est requis',
    'app.join.pending': 'Connexion à la réunion…',
    'app.join.error.not_found': 'Réunion introuvable. Vérifiez l\'identifiant.',
    'app.join.error.wrong_password': 'Mot de passe incorrect.',
    'app.join.error.ended': 'Cette réunion est terminée.',
    'app.join.error.failed': 'Une erreur est survenue pendant la connexion. Réessayez.',
    'app.create.title': 'Créer une réunion',
    'app.create.subtitle': 'Donnez un titre : un identifiant et un mot de passe seront générés.',
    'app.create.name': 'Titre de la réunion',
    'app.create.namePlaceholder': 'ex. Cours de mathématiques',
    'app.create.titleRequired': 'Saisissez un titre pour continuer.',
    'app.create.titleTooLong': 'Le titre ne peut pas dépasser 120 caractères.',
    'app.create.startTime': 'Heure de début',
    'app.create.optional': 'optionnel',
    'app.create.recurring': 'Réunion périodique',
    'app.create.cycle.daily': 'Quotidienne',
    'app.create.cycle.weekly': 'Hebdomadaire',
    'app.create.cycle.biweekly': 'Toutes les deux semaines',
    'app.create.cycle.monthly': 'Mensuelle',
    'app.create.submit': 'Créer la réunion',
    'app.create.schedule': 'Planifier la réunion',
    'app.create.creating': 'Création de la réunion…',
    'app.create.created': 'Réunion créée. Partagez ces accès avec les participants.',
    'app.create.error': 'La réunion n’a pas pu être créée. Réessayez.',
    'app.create.copy': 'Copier',
    'app.create.copied': 'Copié',
    'app.create.copyError': 'Copie impossible. Sélectionnez et copiez le texte manuellement.',
    'app.create.done': 'Terminer',
    'app.create.another': 'Créer une autre réunion',
    'app.close': 'Fermer',
    'app.notifications': 'Notifications',
    'app.notifications.markAll': 'Tout marquer lu',
    'app.notifications.markRead': 'Marquer comme lu',
    'app.notifications.whatsapp': 'Préparer WhatsApp',
    'app.notifications.empty': 'Aucune notification.',
    'app.create.copyInvite': 'Copier l\'invitation',
    'app.create.inviteCopied': 'Invitation copiée',
    'app.create.inviteMessage':
      'Invitation à la réunion « {title} »\n\n{when}Identifiant : {id}\nMot de passe : {password}\n\nRejoignez via ATHIR CONNECT : {link}',
    'app.create.inviteSubject': 'Invitation : {title}',
    'app.create.when': 'Date et heure',
    'app.create.mode.now': 'Démarrer maintenant',
    'app.create.mode.schedule': 'Planifier',
    'app.create.mode.label': 'Quand ?',
    'app.create.date': 'Date',
    'app.create.duration': 'Durée prévue',
    'app.create.minutes': 'min',
    'app.create.recurringHint': 'La règle est enregistrée, mais les prochaines réunions ne sont pas encore créées automatiquement.',
    'app.create.error.schedule_required': 'Choisissez une date et une heure.',
    'app.create.error.schedule_in_past': 'La date et l’heure doivent être dans le futur.',
    'app.create.createdLive': 'Réunion démarrée. Partagez ces accès avec les participants.',
    'app.create.summary': 'Récapitulatif',
    'app.create.recurrence': 'Récurrence',
    'app.create.show': 'Afficher',
    'app.create.hide': 'Masquer',
    'app.create.passwordOnce': 'Le mot de passe ne sera plus affiché après « Créer une autre réunion ». Copiez-le maintenant.',
    'app.create.startNow': 'Démarrer maintenant',
    'app.create.view': 'Voir la réunion',
    'app.create.share': 'Partager',
    'app.create.whatsapp': 'WhatsApp',
    'app.create.emailShare': 'E-mail',
    'app.create.calendar': 'Ajouter à l’agenda',
    'app.create.settings': 'Options de la réunion',
    'app.create.host': 'Animateur',
    'app.create.hostPlaceholder': 'Nom de l’enseignant ou de l’animateur',
    'app.create.description': 'Description',
    'app.create.descriptionPlaceholder': 'Objectif ou sujets à aborder',
    'app.create.groups': 'Groupes ciblés',
    'app.create.groupsPlaceholder': 'Groupe A, Terminale 2',
    'app.create.groupsHint': 'Les membres sélectionnés verront cette réunion dans leur espace.',
    'app.create.members': 'Membres concernés',
    'app.create.membersPlaceholder': 'Rechercher un membre',
    'app.create.membersEmpty': 'Aucun membre disponible.',
    'app.create.groupsEmpty': 'Aucun groupe disponible.',
    'app.create.selected': 'sélectionné(s)',
    'app.create.recording': 'Autoriser l’enregistrement',
    'app.create.recordingHint': 'L’option est enregistrée ; l’enregistrement dépend du service vidéo.',
    'app.create.waitingRoom': 'Activer la salle d’attente',
    'app.create.waitingRoomHint': 'Le contrôle d’entrée dépend du service de visioconférence.',
    'app.create.enabled': 'Activée',
    'app.create.error.id_generation_failed': 'Impossible de générer un identifiant unique. Réessayez.'
  },
  en: {
    'header.eyebrow': 'Learn, connect, progress',
    'header.openMenu': 'Open navigation',
    'header.closeMenu': 'Close navigation',
    'header.navigation': 'Primary navigation',
    'header.language': 'Choose language',
    'brand.tagline': 'Connections that move you forward',
    'app.dashboard': 'Dashboard',
    'app.meetings': 'Meetings',
    'app.recordings': 'Recordings',
    'app.chat': 'General channel',
    'app.registrations': 'Registrations & payments',
    'app.accounts': 'Accounts',
    'app.archive': 'Archive',
    'app.homeSettings': 'Home settings',
    'app.cta.join': 'Join',
    'app.cta.create': 'Create',
    'app.login': 'Log in',
    'app.logout': 'Log out',
    'app.loading': 'Loading…',
    'app.role.student': 'Student',
    'app.role.teacher': 'Teacher',
    'app.role.manager': 'Manager',
    'app.role.founder': 'Founder',
    'app.space.student': 'Student space',
    'app.space.teacher': 'Teacher space',
    'app.space.manager': 'Management space',
    'app.space.founder': 'Management space',
    'app.userMenu': 'Account menu',
    'app.backSite': 'Back to website',
    'app.join.title': 'Join a meeting',
    'app.join.subtitle': 'Enter the ID and password provided by your teacher.',
    'app.join.id': 'Meeting ID',
    'app.join.password': 'Password',
    'app.join.idPlaceholder': 'e.g. ABC-123-XYZ',
    'app.join.passwordPlaceholder': '••••••',
    'app.join.submit': 'Join',
    'app.join.cancel': 'Cancel',
    'app.join.required': 'This field is required',
    'app.join.pending': 'Connecting to the meeting…',
    'app.join.error.not_found': 'Meeting not found. Check the ID.',
    'app.join.error.wrong_password': 'Incorrect password.',
    'app.join.error.ended': 'This meeting has ended.',
    'app.join.error.failed': 'An error occurred while joining. Please try again.',
    'app.create.title': 'Create a meeting',
    'app.create.subtitle': 'Enter a title: an ID and a password will be generated.',
    'app.create.name': 'Meeting title',
    'app.create.namePlaceholder': 'e.g. Math class',
    'app.create.titleRequired': 'Enter a title to continue.',
    'app.create.titleTooLong': 'The title must be 120 characters or fewer.',
    'app.create.startTime': 'Start time',
    'app.create.optional': 'optional',
    'app.create.recurring': 'Recurring meeting',
    'app.create.cycle.daily': 'Daily',
    'app.create.cycle.weekly': 'Weekly',
    'app.create.cycle.biweekly': 'Every two weeks',
    'app.create.cycle.monthly': 'Monthly',
    'app.create.submit': 'Create meeting',
    'app.create.schedule': 'Schedule meeting',
    'app.create.creating': 'Creating meeting…',
    'app.create.created': 'Meeting created. Share these credentials with participants.',
    'app.create.error': 'The meeting could not be created. Please try again.',
    'app.create.copy': 'Copy',
    'app.create.copied': 'Copied',
    'app.create.copyError': 'Could not copy. Select and copy the text manually.',
    'app.create.done': 'Done',
    'app.create.another': 'Create another meeting',
    'app.close': 'Close',
    'app.notifications': 'Notifications',
    'app.notifications.markAll': 'Mark all as read',
    'app.notifications.markRead': 'Mark as read',
    'app.notifications.whatsapp': 'Prepare WhatsApp',
    'app.notifications.empty': 'No notifications.',
    'app.create.copyInvite': 'Copy invitation',
    'app.create.inviteCopied': 'Invitation copied',
    'app.create.inviteMessage':
      'Invitation to the meeting "{title}"\n\n{when}Meeting ID: {id}\nPassword: {password}\n\nJoin via ATHIR CONNECT: {link}',
    'app.create.inviteSubject': 'Invitation: {title}',
    'app.create.when': 'Date and time',
    'app.create.mode.now': 'Start now',
    'app.create.mode.schedule': 'Schedule',
    'app.create.mode.label': 'When?',
    'app.create.date': 'Date',
    'app.create.duration': 'Planned duration',
    'app.create.minutes': 'min',
    'app.create.recurringHint': 'The recurrence rule is saved, but future meetings are not generated automatically yet.',
    'app.create.error.schedule_required': 'Choose a date and a time.',
    'app.create.error.schedule_in_past': 'The date and time must be in the future.',
    'app.create.createdLive': 'Meeting started. Share these credentials with participants.',
    'app.create.summary': 'Summary',
    'app.create.recurrence': 'Recurrence',
    'app.create.show': 'Show',
    'app.create.hide': 'Hide',
    'app.create.passwordOnce': 'The password will no longer be shown after "Create another meeting". Copy it now.',
    'app.create.startNow': 'Start now',
    'app.create.view': 'View meeting',
    'app.create.share': 'Share',
    'app.create.whatsapp': 'WhatsApp',
    'app.create.emailShare': 'Email',
    'app.create.calendar': 'Add to calendar',
    'app.create.settings': 'Meeting options',
    'app.create.host': 'Host',
    'app.create.hostPlaceholder': 'Teacher or host name',
    'app.create.description': 'Description',
    'app.create.descriptionPlaceholder': 'Purpose or topics to cover',
    'app.create.groups': 'Target groups',
    'app.create.groupsPlaceholder': 'Group A, Grade 12',
    'app.create.groupsHint': 'Selected members will see this meeting in their space.',
    'app.create.members': 'Members concerned',
    'app.create.membersPlaceholder': 'Search for a member',
    'app.create.membersEmpty': 'No member available.',
    'app.create.groupsEmpty': 'No group available.',
    'app.create.selected': 'selected',
    'app.create.recording': 'Allow recording',
    'app.create.recordingHint': 'This setting is saved; actual recording depends on the video service.',
    'app.create.waitingRoom': 'Enable waiting room',
    'app.create.waitingRoomHint': 'Admission control depends on the video-conferencing service.',
    'app.create.enabled': 'Enabled',
    'app.create.error.id_generation_failed': 'Could not generate a unique meeting ID. Please try again.'
  },
  de: {
    'header.eyebrow': 'Lernen, austauschen, wachsen',
    'header.openMenu': 'Navigation öffnen',
    'header.closeMenu': 'Navigation schließen',
    'header.navigation': 'Hauptnavigation',
    'header.language': 'Sprache auswählen',
    'brand.tagline': 'Verbindungen, die Sie weiterbringen',
    'app.dashboard': 'Übersicht',
    'app.meetings': 'Meetings',
    'app.recordings': 'Aufzeichnungen',
    'app.chat': 'Allgemeiner Kanal',
    'app.registrations': 'Anmeldungen & Zahlungen',
    'app.accounts': 'Konten',
    'app.archive': 'Archiv',
    'app.homeSettings': 'Startseite verwalten',
    'app.cta.join': 'Beitreten',
    'app.cta.create': 'Erstellen',
    'app.login': 'Anmelden',
    'app.logout': 'Abmelden',
    'app.loading': 'Wird geladen…',
    'app.role.student': 'Student',
    'app.role.teacher': 'Lehrkraft',
    'app.role.manager': 'Manager',
    'app.role.founder': 'Founder',
    'app.space.student': 'Studentenbereich',
    'app.space.teacher': 'Lehrerbereich',
    'app.space.manager': 'Verwaltungsbereich',
    'app.space.founder': 'Verwaltungsbereich',
    'app.userMenu': 'Kontomenü',
    'app.backSite': 'Zurück zur Website',
    'app.join.title': 'Einem Meeting beitreten',
    'app.join.subtitle': 'Geben Sie die ID und das Passwort ein, die Ihnen Ihre Lehrkraft mitgeteilt hat.',
    'app.join.id': 'Meeting-ID',
    'app.join.password': 'Passwort',
    'app.join.idPlaceholder': 'z.B. ABC-123-XYZ',
    'app.join.passwordPlaceholder': '••••••',
    'app.join.submit': 'Beitreten',
    'app.join.cancel': 'Abbrechen',
    'app.join.required': 'Dieses Feld ist erforderlich',
    'app.join.pending': 'Verbindung zum Meeting…',
    'app.join.error.not_found': 'Meeting nicht gefunden. Prüfen Sie die ID.',
    'app.join.error.wrong_password': 'Falsches Passwort.',
    'app.join.error.ended': 'Dieses Meeting ist beendet.',
    'app.join.error.failed': 'Beim Beitritt ist ein Fehler aufgetreten. Bitte erneut versuchen.',
    'app.create.title': 'Meeting erstellen',
    'app.create.subtitle': 'Titel eingeben: ID und Passwort werden generiert.',
    'app.create.name': 'Meeting-Titel',
    'app.create.namePlaceholder': 'z.B. Matheunterricht',
    'app.create.titleRequired': 'Geben Sie einen Titel ein, um fortzufahren.',
    'app.create.titleTooLong': 'Der Titel darf höchstens 120 Zeichen lang sein.',
    'app.create.startTime': 'Startzeit',
    'app.create.optional': 'optional',
    'app.create.recurring': 'Wiederkehrendes Meeting',
    'app.create.cycle.daily': 'Täglich',
    'app.create.cycle.weekly': 'Wöchentlich',
    'app.create.cycle.biweekly': 'Alle zwei Wochen',
    'app.create.cycle.monthly': 'Monatlich',
    'app.create.submit': 'Meeting erstellen',
    'app.create.schedule': 'Meeting planen',
    'app.create.creating': 'Meeting wird erstellt…',
    'app.create.created': 'Meeting erstellt. Teilen Sie diese Zugangsdaten mit den Teilnehmern.',
    'app.create.error': 'Das Meeting konnte nicht erstellt werden. Bitte versuchen Sie es erneut.',
    'app.create.copy': 'Kopieren',
    'app.create.copied': 'Kopiert',
    'app.create.copyError': 'Kopieren fehlgeschlagen. Markieren und kopieren Sie den Text manuell.',
    'app.create.done': 'Fertig',
    'app.create.another': 'Weiteres Meeting erstellen',
    'app.close': 'Schließen',
    'app.notifications': 'Benachrichtigungen',
    'app.notifications.markAll': 'Alle als gelesen markieren',
    'app.notifications.markRead': 'Als gelesen markieren',
    'app.notifications.whatsapp': 'WhatsApp vorbereiten',
    'app.notifications.empty': 'Keine Benachrichtigungen.',
    'app.create.copyInvite': 'Einladung kopieren',
    'app.create.inviteCopied': 'Einladung kopiert',
    'app.create.inviteMessage':
      'Einladung zum Meeting „{title}“\n\n{when}Meeting-ID: {id}\nPasswort: {password}\n\nTreten Sie über ATHIR CONNECT bei: {link}',
    'app.create.inviteSubject': 'Einladung: {title}',
    'app.create.when': 'Datum und Uhrzeit',
    'app.create.mode.now': 'Jetzt starten',
    'app.create.mode.schedule': 'Planen',
    'app.create.mode.label': 'Wann?',
    'app.create.date': 'Datum',
    'app.create.duration': 'Geplante Dauer',
    'app.create.minutes': 'Min.',
    'app.create.recurringHint': 'Die Wiederholungsregel wird gespeichert, weitere Meetings werden aber noch nicht automatisch erstellt.',
    'app.create.error.schedule_required': 'Wählen Sie Datum und Uhrzeit.',
    'app.create.error.schedule_in_past': 'Datum und Uhrzeit müssen in der Zukunft liegen.',
    'app.create.createdLive': 'Meeting gestartet. Teilen Sie diese Zugangsdaten mit den Teilnehmern.',
    'app.create.summary': 'Zusammenfassung',
    'app.create.recurrence': 'Wiederholung',
    'app.create.show': 'Anzeigen',
    'app.create.hide': 'Verbergen',
    'app.create.passwordOnce': 'Das Passwort wird nach „Weiteres Meeting erstellen“ nicht mehr angezeigt. Kopieren Sie es jetzt.',
    'app.create.startNow': 'Jetzt starten',
    'app.create.view': 'Meeting ansehen',
    'app.create.share': 'Teilen',
    'app.create.whatsapp': 'WhatsApp',
    'app.create.emailShare': 'E-Mail',
    'app.create.calendar': 'Zum Kalender hinzufügen',
    'app.create.settings': 'Meeting-Optionen',
    'app.create.host': 'Leitung',
    'app.create.hostPlaceholder': 'Name der Lehrkraft oder Leitung',
    'app.create.description': 'Beschreibung',
    'app.create.descriptionPlaceholder': 'Ziel oder Themen des Meetings',
    'app.create.groups': 'Zielgruppen',
    'app.create.groupsPlaceholder': 'Gruppe A, 12. Klasse',
    'app.create.groupsHint': 'Ausgewählte Mitglieder sehen dieses Meeting in ihrem Bereich.',
    'app.create.members': 'Betroffene Mitglieder',
    'app.create.membersPlaceholder': 'Mitglied suchen',
    'app.create.membersEmpty': 'Keine Mitglieder verfügbar.',
    'app.create.groupsEmpty': 'Keine Gruppen verfügbar.',
    'app.create.selected': 'ausgewählt',
    'app.create.recording': 'Aufzeichnung erlauben',
    'app.create.recordingHint': 'Die Option wird gespeichert; die Aufzeichnung hängt vom Videodienst ab.',
    'app.create.waitingRoom': 'Warteraum aktivieren',
    'app.create.waitingRoomHint': 'Die Einlasskontrolle muss vom Videokonferenzdienst unterstützt werden.',
    'app.create.enabled': 'Aktiviert',
    'app.create.error.id_generation_failed': 'Es konnte keine eindeutige Meeting-ID erstellt werden. Bitte erneut versuchen.'
  },
  ar: {
    'header.eyebrow': 'تعلّم، تواصل، وتقدّم',
    'header.openMenu': 'فتح القائمة',
    'header.closeMenu': 'إغلاق القائمة',
    'header.navigation': 'التنقل الرئيسي',
    'header.language': 'اختيار اللغة',
    'brand.tagline': 'تواصل يساعدك على التقدّم',
    'app.dashboard': 'لوحة التحكم',
    'app.meetings': 'الاجتماعات',
    'app.recordings': 'التسجيلات',
    'app.chat': 'القناة العامة',
    'app.registrations': 'التسجيلات والمدفوعات',
    'app.accounts': 'الحسابات',
    'app.archive': 'الأرشيف',
    'app.homeSettings': 'إعدادات الصفحة الرئيسية',
    'app.cta.join': 'انضم',
    'app.cta.create': 'إنشاء',
    'app.login': 'تسجيل الدخول',
    'app.logout': 'تسجيل الخروج',
    'app.loading': 'جارٍ التحميل…',
    'app.role.student': 'طالب',
    'app.role.teacher': 'أستاذ',
    'app.role.manager': 'مدير',
    'app.role.founder': 'مدير عام',
    'app.space.student': 'فضاء الطالب',
    'app.space.teacher': 'فضاء الأستاذ',
    'app.space.manager': 'فضاء الإدارة',
    'app.space.founder': 'فضاء الإدارة',
    'app.userMenu': 'قائمة الحساب',
    'app.backSite': 'العودة إلى الموقع',
    'app.join.title': 'الانضمام إلى اجتماع',
    'app.join.subtitle': 'أدخل المعرف وكلمة المرور التي قدمها أستاذك.',
    'app.join.id': 'معرف الاجتماع',
    'app.join.password': 'كلمة المرور',
    'app.join.idPlaceholder': 'مثال ABC-123-XYZ',
    'app.join.passwordPlaceholder': '••••••',
    'app.join.submit': 'انضم',
    'app.join.cancel': 'إلغاء',
    'app.join.required': 'هذا الحقل مطلوب',
    'app.join.pending': 'جاري الاتصال بالاجتماع…',
    'app.join.error.not_found': 'الاجتماع غير موجود. تحقق من المعرف.',
    'app.join.error.wrong_password': 'كلمة المرور غير صحيحة.',
    'app.join.error.ended': 'انتهى هذا الاجتماع.',
    'app.join.error.failed': 'حدث خطأ أثناء الانضمام. حاول مرة أخرى.',
    'app.create.title': 'إنشاء اجتماع',
    'app.create.subtitle': 'أدخل عنوانًا: سيتم إنشاء معرف وكلمة مرور.',
    'app.create.name': 'عنوان الاجتماع',
    'app.create.namePlaceholder': 'مثال: حصة الرياضيات',
    'app.create.titleRequired': 'أدخل عنوانًا للمتابعة.',
    'app.create.titleTooLong': 'يجب ألا يتجاوز العنوان 120 حرفًا.',
    'app.create.startTime': 'وقت البدء',
    'app.create.optional': 'اختياري',
    'app.create.recurring': 'اجتماع دوري',
    'app.create.cycle.daily': 'يومي',
    'app.create.cycle.weekly': 'أسبوعي',
    'app.create.cycle.biweekly': 'كل أسبوعين',
    'app.create.cycle.monthly': 'شهري',
    'app.create.submit': 'إنشاء الاجتماع',
    'app.create.schedule': 'جدولة الاجتماع',
    'app.create.creating': 'جارٍ إنشاء الاجتماع…',
    'app.create.created': 'تم إنشاء الاجتماع. شارك هذه البيانات مع المشاركين.',
    'app.create.error': 'تعذر إنشاء الاجتماع. حاول مرة أخرى.',
    'app.create.copy': 'نسخ',
    'app.create.copied': 'تم النسخ',
    'app.create.copyError': 'تعذر النسخ. حدد النص وانسخه يدويًا.',
    'app.create.done': 'تم',
    'app.create.another': 'إنشاء اجتماع آخر',
    'app.close': 'إغلاق',
    'app.notifications': 'الإشعارات',
    'app.notifications.markAll': 'تحديد الكل كمقروء',
    'app.notifications.markRead': 'تحديد كمقروء',
    'app.notifications.whatsapp': 'تحضير رسالة واتساب',
    'app.notifications.empty': 'لا توجد إشعارات.',
    'app.create.copyInvite': 'نسخ الدعوة',
    'app.create.inviteCopied': 'تم نسخ الدعوة',
    'app.create.inviteMessage':
      'دعوة إلى الاجتماع «{title}»\n\n{when}معرف الاجتماع: {id}\nكلمة المرور: {password}\n\nانضم عبر ATHIR CONNECT: {link}',
    'app.create.inviteSubject': 'دعوة: {title}',
    'app.create.when': 'التاريخ والوقت',
    'app.create.mode.now': 'ابدأ الآن',
    'app.create.mode.schedule': 'جدولة',
    'app.create.mode.label': 'متى؟',
    'app.create.date': 'التاريخ',
    'app.create.duration': 'المدة المتوقعة',
    'app.create.minutes': 'د',
    'app.create.recurringHint': 'يُحفظ إعداد التكرار، لكن الاجتماعات القادمة لا تُنشأ تلقائيًا بعد.',
    'app.create.error.schedule_required': 'اختر التاريخ والوقت.',
    'app.create.error.schedule_in_past': 'يجب أن يكون التاريخ والوقت في المستقبل.',
    'app.create.createdLive': 'بدأ الاجتماع. شارك هذه البيانات مع المشاركين.',
    'app.create.summary': 'الملخص',
    'app.create.recurrence': 'التكرار',
    'app.create.show': 'إظهار',
    'app.create.hide': 'إخفاء',
    'app.create.passwordOnce': 'لن تظهر كلمة المرور بعد «إنشاء اجتماع آخر». انسخها الآن.',
    'app.create.startNow': 'ابدأ الآن',
    'app.create.view': 'عرض الاجتماع',
    'app.create.share': 'مشاركة',
    'app.create.whatsapp': 'واتساب',
    'app.create.emailShare': 'البريد الإلكتروني',
    'app.create.calendar': 'إضافة إلى التقويم',
    'app.create.settings': 'إعدادات الاجتماع',
    'app.create.host': 'المضيف',
    'app.create.hostPlaceholder': 'اسم المعلم أو المضيف',
    'app.create.description': 'الوصف',
    'app.create.descriptionPlaceholder': 'الهدف أو الموضوعات التي ستتم مناقشتها',
    'app.create.groups': 'المجموعات المستهدفة',
    'app.create.groupsPlaceholder': 'المجموعة أ، الصف الثاني عشر',
    'app.create.groupsHint': 'ستظهر هذه الجلسة للأعضاء المحددين في مساحتهم.',
    'app.create.members': 'الأعضاء المعنيون',
    'app.create.membersPlaceholder': 'البحث عن عضو',
    'app.create.membersEmpty': 'لا يوجد أعضاء متاحون.',
    'app.create.groupsEmpty': 'لا توجد مجموعات متاحة.',
    'app.create.selected': 'محدد',
    'app.create.recording': 'السماح بالتسجيل',
    'app.create.recordingHint': 'يُحفظ هذا الخيار؛ أما التسجيل الفعلي فيعتمد على خدمة الفيديو.',
    'app.create.waitingRoom': 'تفعيل غرفة الانتظار',
    'app.create.waitingRoomHint': 'يتطلب التحكم في الدخول دعم خدمة مؤتمرات الفيديو.',
    'app.create.enabled': 'مفعّلة',
    'app.create.error.id_generation_failed': 'تعذر إنشاء معرّف اجتماع فريد. حاول مرة أخرى.'
  }
};

const PUBLIC_LINKS: HeaderLink[] = [
  { key: 'nav.home', path: '/', exact: true },
  { key: 'nav.about', path: '/about' },
  { key: 'nav.services', path: '/services' },
  { key: 'nav.contact', path: '/contact' }
];

const LEARNING_LINKS: HeaderLink[] = [
  { key: 'app.dashboard', path: '/dashboard', exact: true, icon: ICONS.dashboard },
  { key: 'app.meetings', path: '/meetings', icon: ICONS.meetings },
  { key: 'app.recordings', path: '/recordings', icon: ICONS.recordings }
];

const MANAGER_LINKS: HeaderLink[] = [
  { key: 'app.dashboard', path: '/dashboard', exact: true, icon: ICONS.dashboard },
  { key: 'app.meetings', path: '/meetings', icon: ICONS.meetings },
  { key: 'app.registrations', path: '/registrations', icon: ICONS.registrations },
  { key: 'app.accounts', path: '/accounts', icon: ICONS.accounts },
  { key: 'app.archive', path: '/archive', icon: ICONS.archive }
];

const ROLE_LINKS: Record<UserRole, HeaderLink[]> = {
  student: LEARNING_LINKS,
  teacher: LEARNING_LINKS,
  manager: MANAGER_LINKS,
  founder: MANAGER_LINKS
};

const ROLE_CTA: Record<UserRole, HeaderLink> = {
  student: { key: 'app.cta.join', path: '/meetings' },
  teacher: { key: 'app.cta.join', path: '/meetings' },
  manager: { key: 'app.cta.create', path: '/accounts' },
  founder: { key: 'app.cta.create', path: '/accounts' }
};

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './site-header.component.html',
  styleUrls: ['./site-header.component.scss']
})
export class SiteHeaderComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  private readonly loginModal = inject(LoginModalService);
  private readonly meetingModal = inject(MeetingModalService);
  private readonly meetings = inject(MeetingsService);
  private readonly accountsService = inject(AccountsService);
  readonly notifications = inject(NotificationsService);

  @Input() copy: Record<string, string> = {};
  @Input() language = 'fr';
  @Input() currentUrl = '/';
  @Output() languageChange = new EventEmitter<string>();
  @Output() readonly joinRequested = new EventEmitter<JoinMeetingRequest>();
  @Output() readonly createRequested = new EventEmitter<CreateMeetingRequest>();
  @ViewChild('menuToggle') private menuToggle?: ElementRef<HTMLButtonElement>;
  @ViewChild('languageToggle') private languageToggle?: ElementRef<HTMLButtonElement>;
  @ViewChild('languageMenu') private languageMenu?: ElementRef<HTMLElement>;
  @ViewChild('userToggle') private userToggle?: ElementRef<HTMLButtonElement>;
  @ViewChild('joinMeetingIdInput') private joinMeetingIdInput?: ElementRef<HTMLInputElement>;
  @ViewChild('createTitleInput') private createTitleInput?: ElementRef<HTMLInputElement>;
  @ViewChild('createdMeetingSummary') private createdMeetingSummary?: ElementRef<HTMLElement>;
  @ViewChild('ctaButton') private ctaButton?: ElementRef<HTMLButtonElement>;

  readonly languages: LanguageOption[] = [
    { code: 'fr', nativeName: 'Français' },
    { code: 'en', nativeName: 'English' },
    { code: 'de', nativeName: 'Deutsch' },
    { code: 'ar', nativeName: 'العربية' }
  ];

  /** Publie la langue pour `translate()`, après le rendu en cours : la page affichée se met à jour aussitôt. */
  ngDoCheck(): void {
    const code = this.languageCode;
    if (code !== activeLanguage()) queueMicrotask(() => activeLanguage.set(code));
  }

  @HostBinding('class.is-auth') get hostAuth(): boolean {
    return this.isLoggedIn;
  }

  @HostBinding('class.is-scrolled') get hostScrolled(): boolean {
    return this.isScrolled;
  }

  @HostBinding('class.create-menu-open') get createMenuLayer(): boolean {
    return this.createMenuOpen || this.joinModalOpen;
  }

  /** Première vérification du compte, puis changement de page. */
  readonly checkingAccount = signal(false);
  readonly navigating = signal(false);
  private readonly loadingSubscription: Subscription;
  private accountSubscription?: Subscription;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private resizeObserver?: ResizeObserver;
  private lastRefresh = 0;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly zone = inject(NgZone);

  /** Faux pendant le rendu serveur et l'hydratation : la session n'y est pas fiable. */
  readonly clientReady = signal(false);

  menuOpen = false;
  userMenuOpen = false;
  notificationsOpen = false;
  languageMenuOpen = false;
  isScrolled = typeof window !== 'undefined' && window.scrollY > 80;

  /** État de la modale "Rejoindre la réunion" */
  joinModalOpen = false;
  joinMeetingId = '';
  joinPassword = '';
  joinSubmitted = false;
  joinError: string | null = null;
  joinPending = false;

  /** État du menu de création de réunion (manager). */
  createMenuOpen = false;
  createTitle = '';
  createHost = '';
  createDescription = '';
  createGroups = '';
  createMemberSearch = '';
  createParticipantIds: number[] = [];
  createClassIds: number[] = [];
  createMode: CreateMode = 'now';
  createDate = '';
  createTime = '';
  createDuration: number | null = 60;
  createRecurring = false;
  createCycle: RecurrenceCycle = 'weekly';
  createRecordingEnabled = false;
  createWaitingRoomEnabled = false;
  createSubmitted = false;
  createPending = false;
  createError: string | null = null;
  createdMeeting: CreatedSummary | null = null;
  showPassword = false;
  copiedField: 'id' | 'password' | 'invite' | null = null;
  copyError: string | null = null;

  readonly durations = [30, 45, 60, 90, 120];
  readonly canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  private readonly navigationSubscription: Subscription;
  private copyFeedbackTimer?: ReturnType<typeof setTimeout>;
  private languageFocusTimer?: ReturnType<typeof setTimeout>;
  private createFocusTimer?: ReturnType<typeof setTimeout>;
  private joinFocusTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // ne s'exécute que dans le navigateur, après le premier rendu
    afterNextRender(() => this.clientReady.set(true));

    effect(() => {
      if (this.meetingModal.open()) {
        this.meetingModal.consume();
        this.openCreateMenu();
        // The request can come from another component, so explicitly refresh
        // the header view after updating its non-signal form state.
        this.changeDetector.markForCheck();
      }
    }, { allowSignalWrites: true });
    this.currentUrl = this.router.url || this.currentUrl;
    this.loadingSubscription = this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) this.navigating.set(true);
      else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) this.navigating.set(false);
    });
    this.navigationSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl = event.urlAfterRedirects;
        this.menuOpen = false;
        this.userMenuOpen = false;
        this.closeLanguageMenu();
        this.closeJoinModal();
        this.closeCreateMenu(false, false);
        this.openJoinFromInviteLink(event.urlAfterRedirects);
      });
  }

  ngOnInit(): void {
    // jamais pendant le rendu serveur ; hors zone pour ne pas bloquer l'hydratation
    if (!this.isBrowser) return;
    if (this.isLoggedIn) this.syncAccount(true);
    if (this.isLoggedIn) this.notifications.load();
    this.zone.runOutsideAngular(() => {
      this.refreshTimer = setInterval(() => this.zone.run(() => this.refreshIfVisible()), 30_000);
    });
  }

  /** Réserve la place du header fixe, à sa hauteur avant défilement. */
  ngAfterViewInit(): void {
    const host: HTMLElement = this.host.nativeElement;
    const header = host.querySelector<HTMLElement>('.site-header');
    if (!header || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      if (host.style.height && (this.isScrolled || this.menuOpen)) return;
      host.style.height = `${header.offsetHeight}px`;
    });
    this.resizeObserver.observe(header);
  }

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  refreshIfVisible(): void {
    if (document.visibilityState === 'visible' && this.isLoggedIn && Date.now() - this.lastRefresh > 5000) {
      this.syncAccount();
      this.notifications.load();
    }
  }

  private syncAccount(showLoader = false): void {
    this.lastRefresh = Date.now();
    this.checkingAccount.set(showLoader);
    this.accountSubscription?.unsubscribe();
    this.accountSubscription = this.auth.refreshUser()
      .pipe(finalize(() => this.checkingAccount.set(false)))
      .subscribe((roleChanged) => {
        this.changeDetector.markForCheck();
        if (!roleChanged) return;
        this.closeMenu();
        this.closeJoinModal();
        this.closeCreateMenu(false, false);
        void this.router.navigate(['/dashboard']);
      });
  }

  get user() {
    return this.auth.currentUser();
  }

  get isLoggedIn(): boolean {
    return this.auth.isLoggedIn();
  }

  /** Langue, accroche et connexion : seulement quand on sait que le visiteur n'est pas connecté. */
  get showPublicControls(): boolean {
    return this.clientReady() && !this.isLoggedIn;
  }

  get role(): UserRole | null {
    return this.auth.role();
  }

  get links(): HeaderLink[] {
    // le serveur ignore si l'utilisateur est connecté : aucun lien pour l'instant
    if (!this.clientReady()) return [];

    const role = this.role;

    // Ne jamais afficher les liens publics (dont Contact) pendant le
    // rechargement d'une session authentifiée dont le rôle est en attente.
    if (role) return ROLE_LINKS[role];
    return this.isLoggedIn ? [] : PUBLIC_LINKS;
  }

  get cta(): HeaderLink | null {
    const role = this.role;
    return role ? ROLE_CTA[role] : null;
  }

  get direction(): 'rtl' | 'ltr' {
    return this.language.toLowerCase().split('-')[0] === 'ar' ? 'rtl' : 'ltr';
  }

  get languageCode(): string {
    const code = this.language.toLowerCase().split('-')[0];
    return this.languages.some((option) => option.code === code) ? code : 'fr';
  }

  get selectedLanguageLabel(): string {
    return this.languages.find((option) => option.code === this.languageCode)?.nativeName ?? this.languages[0].nativeName;
  }

  get spaceLabel(): string {
    const role = this.role;
    return role ? this.t(`app.space.${role}`) : '';
  }

  get homePath(): string {
    return this.isLoggedIn ? '/dashboard' : '/';
  }

  /** Affiche la version transparente uniquement au sommet de la page d'accueil publique. */
  get isTransparent(): boolean {
    return !this.isLoggedIn && this.isActive(PUBLIC_LINKS[0]) && !this.isScrolled && !this.menuOpen;
  }

  /** Le CTA "Rejoindre" doit ouvrir la modale pour les étudiants/enseignants */
  get isJoinCta(): boolean {
    return this.role === 'student' || this.role === 'teacher';
  }

  /** Le CTA "Créer" doit ouvrir le menu de création pour les managers. */
  get isCreateCta(): boolean {
    return this.role === 'manager' || this.role === 'founder';
  }

  get isCreateTitleValid(): boolean {
    const title = this.createTitle.trim();
    return title.length > 0 && title.length <= 120;
  }

  /** Date du jour (YYYY-MM-DD, fuseau local) : borne `min` du champ date. */
  get today(): string {
    return this.toDateInput(new Date());
  }

  /** Erreur de planification, ou null. Sans objet en mode « maintenant ». */
  get createScheduleError(): 'schedule_required' | 'schedule_in_past' | null {
    if (this.createMode !== 'schedule') return null;
    if (!this.createDate || !this.createTime) return 'schedule_required';
    const start = new Date(`${this.createDate}T${this.createTime}`);
    if (Number.isNaN(start.getTime())) return 'schedule_required';
    return start.getTime() <= Date.now() ? 'schedule_in_past' : null;
  }

  get createParticipantGroups(): string[] {
    const groups = this.createGroups
      .split(/[,\n;]/)
      .map((group) => group.trim())
      .filter(Boolean);
    return [...new Map(groups.map((group) => [group.toLocaleLowerCase(), group] as const)).values()];
  }

  get createMembers(): Account[] {
    const search = this.createMemberSearch.trim().toLocaleLowerCase();
    return this.accountsService.accounts()
      .filter((account) => account.isActive && account.id !== this.user?.id)
      .filter((account) => !search || `${account.name} ${account.email}`.toLocaleLowerCase().includes(search))
      .sort((a, b) => a.name.localeCompare(b.name, this.language));
  }

  get createClasses(): SchoolClass[] {
    return this.accountsService.classes()
      .filter((schoolClass) => schoolClass.active)
      .sort((a, b) => a.name.localeCompare(b.name, this.language));
  }

  isCreateMemberSelected(id: number): boolean {
    return this.createParticipantIds.includes(id);
  }

  toggleCreateMember(id: number): void {
    this.createParticipantIds = this.isCreateMemberSelected(id)
      ? this.createParticipantIds.filter((value) => value !== id)
      : [...this.createParticipantIds, id];
  }

  isCreateClassSelected(id: number): boolean {
    return this.createClassIds.includes(id);
  }

  toggleCreateClass(id: number): void {
    this.createClassIds = this.isCreateClassSelected(id)
      ? this.createClassIds.filter((value) => value !== id)
      : [...this.createClassIds, id];
  }

  /** Brouillon modifié : on ne ferme alors pas la fenêtre sur un clic extérieur. */
  get isCreateDirty(): boolean {
    return (
      !this.createdMeeting &&
      (this.createTitle.trim().length > 0 ||
        this.createMode === 'schedule' ||
        this.createDescription.trim().length > 0 ||
        this.createGroups.trim().length > 0 ||
        this.createRecordingEnabled ||
        this.createWaitingRoomEnabled ||
        this.createDuration !== 60 ||
        this.createHost.trim() !== (this.user?.name ?? '').trim())
    );
  }

  get createdWhen(): string {
    const meeting = this.createdMeeting;
    if (!meeting) return '';
    try {
      return new Intl.DateTimeFormat(this.language, { dateStyle: 'full', timeStyle: 'short' }).format(
        new Date(meeting.startsAt)
      );
    } catch {
      return new Date(meeting.startsAt).toLocaleString();
    }
  }

  get maskedPassword(): string {
    return '•'.repeat(this.createdMeeting?.password.length ?? 6);
  }

  formatMinutes(minutes: number): string {
    const unit = this.t('app.create.minutes');
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} ${unit}`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
  }

  t(key: string): string {
    const language = this.language.toLowerCase().split('-')[0];
    return (
      this.copy[key] ??
      FALLBACK_LABELS[language]?.[key] ??
      FALLBACK_LABELS['fr'][key] ??
      key
    );
  }

  isActive(item: HeaderLink): boolean {
    const url = this.currentUrl.split(/[?#]/)[0];
    if (item.exact) return url === item.path;
    return url === item.path || url.startsWith(`${item.path}/`);
  }

  @HostListener('window:scroll')
  handleWindowScroll(): void {
    if (typeof window !== 'undefined') {
      // deux seuils : évite le clignotement autour d'une seule valeur
      this.isScrolled = window.scrollY > (this.isScrolled ? 20 : 80);
    }
  }

  /** Repasser en grand écran referme le menu mobile. */
  @HostListener('window:resize')
  handleResize(): void {
    if (this.menuOpen && window.innerWidth > 1100) this.closeMenu();
  }

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
    this.closeLanguageMenu();
    if (this.menuOpen) {
      this.userMenuOpen = false;
      this.notificationsOpen = false;
    }
  }

  closeMenu(restoreFocus = false): void {
    this.menuOpen = false;
    this.userMenuOpen = false;
    this.notificationsOpen = false;
    this.closeLanguageMenu();
    if (restoreFocus) this.menuToggle?.nativeElement.focus();
  }

  toggleLanguageMenu(): void {
    if (this.languageMenuOpen) {
      this.closeLanguageMenu();
      return;
    }
    this.languageMenuOpen = true;
    this.userMenuOpen = false;
    this.notificationsOpen = false;
    this.focusSelectedLanguageOption();
  }

  closeLanguageMenu(restoreFocus = false): void {
    const wasOpen = this.languageMenuOpen;
    this.languageMenuOpen = false;
    if (this.languageFocusTimer) {
      clearTimeout(this.languageFocusTimer);
      this.languageFocusTimer = undefined;
    }
    if (wasOpen && restoreFocus) this.languageToggle?.nativeElement.focus();
  }

  onLanguageToggleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!this.languageMenuOpen) {
      this.languageMenuOpen = true;
      this.userMenuOpen = false;
    }
    this.focusSelectedLanguageOption();
  }

  handleLanguageMenuKeydown(event: KeyboardEvent): void {
    const menu = event.currentTarget as HTMLElement;
    const options = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
    if (!options.length) return;

    const activeIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = activeIndex < 0 ? 0 : activeIndex;
    if (event.key === 'ArrowDown') nextIndex = (nextIndex + 1) % options.length;
    else if (event.key === 'ArrowUp') nextIndex = (nextIndex - 1 + options.length) % options.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = options.length - 1;
    else return;

    event.preventDefault();
    options[nextIndex].focus();
  }

  onLanguageFocusOut(event: FocusEvent): void {
    const nextTarget = event.relatedTarget as Node | null;
    const picker = this.host.nativeElement.querySelector('.language-picker');
    if (!picker || !nextTarget || !picker.contains(nextTarget)) this.closeLanguageMenu();
  }

  private focusSelectedLanguageOption(): void {
    if (this.languageFocusTimer) clearTimeout(this.languageFocusTimer);
    this.languageFocusTimer = setTimeout(() => {
      this.languageMenu?.nativeElement
        .querySelector<HTMLButtonElement>('[aria-checked="true"]')
        ?.focus();
      this.languageFocusTimer = undefined;
    });
  }

  toggleUserMenu(): void {
    this.closeLanguageMenu();
    this.userMenuOpen = !this.userMenuOpen;
    if (this.userMenuOpen) this.notificationsOpen = false;
  }

  closeUserMenu(restoreFocus = false): void {
    this.userMenuOpen = false;
    if (restoreFocus) this.userToggle?.nativeElement.focus();
  }

  /** Échap fonctionne quel que soit l'élément qui a le focus. */
  @HostListener('document:keydown.escape', ['$event'])
  handleMenuKeydown(event: Event): void {
    if (this.createMenuOpen) {
      event.preventDefault();
      this.closeCreateMenu(true);
      return;
    }
    if (this.joinModalOpen) {
      event.preventDefault();
      this.closeJoinModal(true);
      return;
    }
    if (this.languageMenuOpen) {
      event.preventDefault();
      this.closeLanguageMenu(true);
      return;
    }
    if (this.userMenuOpen) {
      event.preventDefault();
      this.closeUserMenu(true);
    } else if (this.notificationsOpen) {
      event.preventDefault();
      this.notificationsOpen = false;
    } else if (this.menuOpen) {
      event.preventDefault();
      this.closeMenu(true);
    }

  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    const host = this.host.nativeElement as HTMLElement;
    if (target && !target.isConnected) return;

    if (this.menuOpen && target && !host.contains(target)) {
      this.closeMenu();
    }

    if (this.languageMenuOpen) {
      const picker = host.querySelector('.language-picker');
      if (picker && target && !picker.contains(target)) this.closeLanguageMenu();
    }

    if (this.userMenuOpen) {
      const menu = host.querySelector('.user-menu');
      if (menu && target && !menu.contains(target)) this.userMenuOpen = false;
    }

    if (this.notificationsOpen) {
      const panel = host.querySelector('.notification-menu-wrap');
      if (panel && target && !panel.contains(target)) this.notificationsOpen = false;
    }

    if (this.joinModalOpen || this.createMenuOpen) {
      const wrap = host.querySelector('.join-wrap');
      if (wrap && target && !wrap.contains(target)) {
        this.closeJoinModal();
        // Un clic à côté ne doit pas faire perdre un brouillon en cours de saisie.
        if (!this.isCreateDirty) this.closeCreateMenu();
      }
    }
  }

  /** Garde le focus dans la fenêtre ouverte (Tab / Maj+Tab). */
  trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const container = event.currentTarget as HTMLElement;
    const focusable = Array.from(
      container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === container)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  selectLanguage(code: string): void {
    if (!this.languages.some((option) => option.code === code)) return;
    this.languageChange.emit(code);
    this.closeLanguageMenu(true);
  }

  openLogin(): void {
    this.closeMenu();
    this.loginModal.open();
  }

  logout(): void {
    this.closeMenu();
    this.auth.logout();
    this.notifications.load();
  }

  toggleNotifications(): void {
    const open = !this.notificationsOpen;
    this.closeMenu();
    this.notificationsOpen = open;
    if (open) this.notifications.load();
  }

  readNotification(id: number): void {
    this.notifications.markRead(id);
  }

  // ---------- Modale "Rejoindre la réunion" ----------

  /** Point d'entrée unique du CTA : "Rejoindre" (étudiant/enseignant) ou "Créer" (manager). */
  onCtaClick(event: Event): void {
    if (this.isJoinCta) {
      event.preventDefault();
      this.openJoinModal();
    } else if (this.isCreateCta) {
      event.preventDefault();
      this.openCreateMenu();
    } else {
      this.closeMenu();
    }
  }

  openJoinModal(): void {
    this.closeMenu();
    this.closeCreateMenu(false, false);
    this.joinModalOpen = true;
    this.joinMeetingId = '';
    this.joinPassword = '';
    this.joinSubmitted = false;
    this.joinError = null;
    this.focusJoinContent();
  }

  closeJoinModal(restoreFocus = false): void {
    const wasOpen = this.joinModalOpen;
    if (this.joinFocusTimer) {
      clearTimeout(this.joinFocusTimer);
      this.joinFocusTimer = undefined;
    }
    this.joinModalOpen = false;
    this.joinMeetingId = '';
    this.joinPassword = '';
    this.joinSubmitted = false;
    this.joinError = null;
    if (wasOpen && restoreFocus) this.focusCta();
  }

  /** Sur mobile, le CTA est caché dans le menu fermé : le focus revient au bouton burger. */
  private focusCta(): void {
    const cta = this.ctaButton?.nativeElement;
    (cta && cta.offsetParent !== null ? cta : this.menuToggle?.nativeElement)?.focus();
  }

  private focusJoinContent(): void {
    if (this.joinFocusTimer) clearTimeout(this.joinFocusTimer);
    this.joinFocusTimer = setTimeout(() => {
      this.joinMeetingIdInput?.nativeElement.focus();
      this.joinFocusTimer = undefined;
    });
  }

  async submitJoin(): Promise<void> {
    if (this.joinPending) return;

    this.joinSubmitted = true;
    this.joinError = null;

    const id = this.joinMeetingId.trim();
    const hasPassword = this.joinPassword.trim().length > 0;

    if (!id || !hasPassword) {
      this.joinError = this.t('app.join.required');
      return;
    }

    this.joinPending = true;
    try {
      // Mot de passe conservé exactement tel qu'il a été saisi.
      const result = await this.meetings.join(id, this.joinPassword);
      if (!result.ok) {
        this.joinError = this.t(`app.join.error.${result.error}`);
        return;
      }

      this.meetings.joinedMeeting.set({ ...result.meeting, password: this.joinPassword.trim().toUpperCase() });
      this.joinRequested.emit({ meetingId: id, password: this.joinPassword });
      this.closeJoinModal();
      void this.router.navigateByUrl('/meetings');
    } catch {
      this.joinError = this.t('app.join.error.failed');
    } finally {
      this.joinPending = false;
    }
  }

  /** Lien d'invitation `?join=ABC-123-XYZ` : ouvre la modale avec l'identifiant pré-rempli. */
  private openJoinFromInviteLink(url: string): void {
    if (!this.isJoinCta) return;
    const tree = this.router.parseUrl(url);
    const code = tree.queryParams['join'];
    if (typeof code !== 'string' || !/^[A-Za-z0-9-]{3,32}$/.test(code)) return;
    this.openJoinModal();
    this.joinMeetingId = code.toUpperCase();
    // après openJoinModal(), qui vide les champs
    this.joinPassword = new URLSearchParams(tree.fragment ?? '').get('pwd') ?? '';
  }

  // ---------- Menu déroulant "Créer une réunion" (manager) ----------

  openCreateMenu(): void {
    this.closeMenu();
    this.closeJoinModal();
    this.createMenuOpen = true;
    this.copiedField = null;
    this.copyError = null;
    this.createError = null;
    if (!this.accountsService.accounts().length) this.accountsService.load().subscribe({ error: () => {} });
    if (!this.accountsService.classes().length) this.accountsService.loadClasses().subscribe({ error: () => {} });
    if (!this.createdMeeting && !this.createPending) this.resetCreateDraft();
    this.focusCreateContent();
  }

  closeCreateMenu(restoreFocus = false, redirect = true): void {
    if (!this.createMenuOpen && !this.createdMeeting) return;
    const wasOpen = this.createMenuOpen;
    const hadCreated = !!this.createdMeeting;
    this.createMenuOpen = false;
    this.copiedField = null;
    this.copyError = null;
    this.showPassword = false;
    this.resetCreateDraft();
    this.createdMeeting = null;
    if (wasOpen && restoreFocus) this.focusCta();
    if (hadCreated && redirect) void this.router.navigateByUrl('/meetings');
  }

  startAnotherMeeting(): void {
    this.createdMeeting = null;
    this.createError = null;
    this.copiedField = null;
    this.copyError = null;
    this.showPassword = false;
    this.resetCreateDraft();
    this.focusCreateContent();
  }

  /** Bascule « Démarrer maintenant » / « Planifier » et propose une date et une heure par défaut. */
  setCreateMode(mode: CreateMode): void {
    this.createMode = mode;
    this.createError = null;
    if (mode === 'schedule') {
      if (!this.createDate || !this.createTime) {
        const next = new Date();
        next.setMinutes(0, 0, 0);
        next.setHours(next.getHours() + 1);
        this.createDate = this.toDateInput(next);
        this.createTime = this.toTimeInput(next);
      }
    } else {
      this.createRecurring = false;
    }
  }

  async submitCreate(): Promise<void> {
    if (this.createPending || this.createdMeeting) return;
    this.createSubmitted = true;
    this.createError = null;

    const title = this.createTitle.trim();
    if (!this.isCreateTitleValid) return;

    const scheduleError = this.createScheduleError;
    if (scheduleError) {
      this.createError = this.t(`app.create.error.${scheduleError}`);
      return;
    }

    const startNow = this.createMode === 'now';
    const recurring = !startNow && this.createRecurring;
    const cycle = recurring ? this.createCycle : undefined;
    const durationMinutes = this.createDuration ?? undefined;
    const host = this.createHost.trim() || this.user?.name || '';
    const description = this.createDescription.trim() || undefined;
    const participantGroups = this.createParticipantGroups;

    this.createPending = true;
    try {
      const { meeting, password } = await this.meetings.create(title, host, {
        startNow,
        scheduledDate: startNow ? undefined : this.createDate,
        scheduledTime: startNow ? undefined : this.createTime,
        durationMinutes,
        isRecurring: recurring,
        recurrenceCycle: cycle,
        description,
        participantGroups,
        participantIds: [...this.createParticipantIds],
        classIds: [...this.createClassIds],
        recordingEnabled: this.createRecordingEnabled,
        waitingRoomEnabled: this.createWaitingRoomEnabled
      });

      const summary: CreatedSummary = {
        internalId: meeting.id,
        meetingId: meeting.meetingId ?? '',
        password,
        title,
        startNow,
        startsAt: meeting.startsAt ?? new Date().toISOString(),
        durationMinutes,
        isRecurring: recurring,
        recurrenceCycle: cycle,
        host,
        description,
        participantGroups,
        participantIds: [...this.createParticipantIds],
        classIds: [...this.createClassIds],
        recordingEnabled: this.createRecordingEnabled,
        waitingRoomEnabled: this.createWaitingRoomEnabled
      };
      this.createdMeeting = summary;
      this.meetings.lastCreatedId.set(meeting.id);
      this.focusCreateContent();
    } catch (error) {
      this.createError =
        error instanceof MeetingCreateError
          ? this.t(`app.create.error.${error.code}`)
          : this.t('app.create.error');
    } finally {
      this.createPending = false;
    }
  }

  /** Démarre une réunion planifiée (ou ouvre celle qui est déjà en cours) puis va à la liste. */
  startCreatedMeeting(): void {
    const meeting = this.createdMeeting;
    if (!meeting) return;
    if (!meeting.startNow) this.meetings.start(meeting.internalId).catch(() => {});
    this.viewCreatedMeeting();
  }

  viewCreatedMeeting(): void {
    this.closeCreateMenu(false, false);
    void this.router.navigateByUrl('/meetings');
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  async copyValue(value: string, field: 'id' | 'password' | 'invite'): Promise<void> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        try {
          textarea.select();
          if (!document.execCommand('copy')) throw new Error('Clipboard copy unavailable');
        } finally {
          textarea.remove();
        }
      }

      if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
      this.copiedField = field;
      this.copyError = null;
      this.copyFeedbackTimer = setTimeout(() => {
        this.copiedField = null;
        this.copyFeedbackTimer = undefined;
      }, 1800);
    } catch {
      this.copyError = this.t('app.create.copyError');
    }
  }

  get inviteLink(): string {
    const meeting = this.createdMeeting;
    if (!meeting?.meetingId) return '';
    const link = `${window.location.origin}/meetings?join=${encodeURIComponent(meeting.meetingId)}`;
    return meeting.password ? `${link}#pwd=${encodeURIComponent(meeting.password)}` : link;
  }

  /** Copie uniquement le lien d'invitation. */
  copyInvitation(): void {
    if (this.inviteLink) void this.copyValue(this.inviteLink, 'invite');
  }

  shareWhatsApp(): void {
    const message = this.buildInvitation();
    if (!message) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  shareEmail(): void {
    const meeting = this.createdMeeting;
    const message = this.buildInvitation();
    if (!meeting || !message) return;
    const subject = this.t('app.create.inviteSubject').replace('{title}', meeting.title);
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  }

  async shareNative(): Promise<void> {
    const meeting = this.createdMeeting;
    const message = this.buildInvitation();
    if (!meeting || !message || !this.canNativeShare) return;
    try {
      await navigator.share({ title: meeting.title, text: message });
    } catch {
      /* partage annulé par l'utilisateur */
    }
  }

  /** Télécharge un fichier .ics (avec récurrence si la réunion est périodique). */
  downloadCalendarFile(): void {
    const meeting = this.createdMeeting;
    if (!meeting) return;

    const start = new Date(meeting.startsAt);
    const end = new Date(start.getTime() + (meeting.durationMinutes ?? 60) * 60_000);
    const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const escape = (text: string) =>
      text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ATHIR CONNECT//Meetings//FR',
      'BEGIN:VEVENT',
      `UID:${meeting.internalId}@athir-connect`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escape(meeting.title)}`,
      `DESCRIPTION:${escape(this.buildInvitation() ?? '')}`,
      ...(meeting.isRecurring && meeting.recurrenceCycle ? [`RRULE:${ICS_RRULE[meeting.recurrenceCycle]}`] : []),
      'END:VEVENT',
      'END:VCALENDAR'
    ];

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'reunion.ics';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private buildInvitation(): string | null {
    const meeting = this.createdMeeting;
    if (!meeting) return null;

    const values: Record<string, string> = {
      title: meeting.title,
      when: meeting.startNow ? '' : `${this.t('app.create.when')} : ${this.createdWhen}\n\n`,
      id: meeting.meetingId,
      password: meeting.password,
      link: this.inviteLink
    };
    return this.t('app.create.inviteMessage').replace(
      /\{(title|when|id|password|link)\}/g,
      (_match, key: string) => values[key]
    );
  }

  private toDateInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  private toTimeInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  private resetCreateDraft(): void {
    this.createTitle = '';
    this.createHost = this.user?.name ?? '';
    this.createDescription = '';
    this.createGroups = '';
    this.createMemberSearch = '';
    this.createParticipantIds = [];
    this.createClassIds = [];
    this.createMode = 'now';
    this.createDate = '';
    this.createTime = '';
    this.createDuration = 60;
    this.createRecurring = false;
    this.createCycle = 'weekly';
    this.createRecordingEnabled = false;
    this.createWaitingRoomEnabled = false;
    this.createSubmitted = false;
    this.createError = null;
  }

  private focusCreateContent(): void {
    if (this.createFocusTimer) clearTimeout(this.createFocusTimer);
    this.createFocusTimer = setTimeout(() => {
      const target = this.createdMeeting ? this.createdMeetingSummary : this.createTitleInput;
      target?.nativeElement.focus();
      this.createFocusTimer = undefined;
    });
  }

  ngOnDestroy(): void {
    this.navigationSubscription.unsubscribe();
    this.loadingSubscription.unsubscribe();
    this.accountSubscription?.unsubscribe();
    this.resizeObserver?.disconnect();
    clearInterval(this.refreshTimer);
    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
    if (this.languageFocusTimer) clearTimeout(this.languageFocusTimer);
    if (this.createFocusTimer) clearTimeout(this.createFocusTimer);
    if (this.joinFocusTimer) clearTimeout(this.joinFocusTimer);
  }
}
