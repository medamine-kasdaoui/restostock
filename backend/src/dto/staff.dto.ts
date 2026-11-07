import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ContractType, LeaveStatus, LeaveType, ServiceSlot, StaffPosition } from '../lib/staff-core';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_MSG = 'Date invalide (format AAAA-MM-JJ).';
const TIME_MSG = 'Heure invalide (format HH:MM).';
// Le calendrier reel ("2026-02-30") est verifie par les services avec isDateStr().

/** Fiche d'un employe : poste, contrat, volume hebdomadaire. */
export class StaffProfileDto {
  @IsEnum(StaffPosition, { message: 'Poste invalide.' })
  position: StaffPosition;

  @IsEnum(ContractType, { message: 'Type de contrat invalide.' })
  contractType: ContractType;

  @IsOptional()
  @Matches(DATE_RE, { message: DATE_MSG })
  hireDate?: string;

  @IsInt({ message: 'Le volume hebdomadaire doit être un nombre entier d\'heures.' })
  @Min(1, { message: 'Le volume hebdomadaire doit être d\'au moins 1 heure.' })
  @Max(60, { message: 'Le volume hebdomadaire ne peut pas dépasser 60 heures.' })
  weeklyHours: number;

  @IsOptional()
  @IsInt({ message: "Le nombre de jours de congé doit être un nombre entier." })
  @Min(0, { message: "Le nombre de jours de congé ne peut pas être négatif." })
  @Max(60, { message: "Le nombre de jours de congé ne peut pas dépasser 60." })
  annualLeaveDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Les notes sont trop longues (500 caractères maximum).' })
  notes?: string;
}

/** Creation d'un service planifie. */
export class CreateShiftDto {
  @IsString({ message: 'Employé invalide.' })
  @MaxLength(36, { message: 'Employé invalide.' })
  membershipId: string;

  @Matches(DATE_RE, { message: DATE_MSG })
  date: string;

  @Matches(TIME_RE, { message: TIME_MSG })
  startTime: string;

  @Matches(TIME_RE, { message: TIME_MSG })
  endTime: string;

  @IsEnum(StaffPosition, { message: 'Poste invalide.' })
  position: StaffPosition;

  @IsOptional()
  @IsEnum(ServiceSlot, { message: 'Service invalide.' })
  slot?: ServiceSlot;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'La note est trop longue (200 caractères maximum).' })
  note?: string;
}

/** Modification partielle d'un service. */
export class UpdateShiftDto {
  @IsOptional()
  @IsString({ message: 'Employé invalide.' })
  @MaxLength(36, { message: 'Employé invalide.' })
  membershipId?: string;

  @IsOptional()
  @Matches(DATE_RE, { message: DATE_MSG })
  date?: string;

  @IsOptional()
  @Matches(TIME_RE, { message: TIME_MSG })
  startTime?: string;

  @IsOptional()
  @Matches(TIME_RE, { message: TIME_MSG })
  endTime?: string;

  @IsOptional()
  @IsEnum(StaffPosition, { message: 'Poste invalide.' })
  position?: StaffPosition;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'La note est trop longue (200 caractères maximum).' })
  note?: string;
}

/** Application d'une proposition de planning : plusieurs services d'un coup. */
export class BulkShiftsDto {
  @IsArray({ message: 'La liste des services est invalide.' })
  @ArrayMinSize(1, { message: 'Aucun service à enregistrer.' })
  @ArrayMaxSize(200, { message: 'Trop de services en une fois (200 maximum).' })
  @ValidateNested({ each: true })
  @Type(() => CreateShiftDto)
  shifts: CreateShiftDto[];
}

/** Filtres communs aux listes datees (planning, pointages, conges, anomalies). */
export class RangeQueryDto {
  @Matches(DATE_RE, { message: DATE_MSG })
  from: string;

  @Matches(DATE_RE, { message: DATE_MSG })
  to: string;

  @IsOptional()
  @IsString()
  @MaxLength(36, { message: 'Employé invalide.' })
  membershipId?: string;
}

export class LeavesQueryDto {
  @IsOptional()
  @IsEnum(LeaveStatus, { message: 'Statut invalide.' })
  status?: LeaveStatus;

  @IsOptional()
  @Matches(DATE_RE, { message: DATE_MSG })
  from?: string;

  @IsOptional()
  @Matches(DATE_RE, { message: DATE_MSG })
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(36, { message: 'Employé invalide.' })
  membershipId?: string;
}

export class LeaveRequestDto {
  @IsEnum(LeaveType, { message: 'Type de congé invalide.' })
  type: LeaveType;

  @Matches(DATE_RE, { message: DATE_MSG })
  startDate: string;

  @Matches(DATE_RE, { message: DATE_MSG })
  endDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Le motif est trop long (300 caractères maximum).' })
  reason?: string;
}

export class LeaveDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'La note est trop longue (300 caractères maximum).' })
  decisionNote?: string;
}

/** Correction d'un pointage par le patron : la justification est obligatoire et tracee. */
export class CorrectTimeEntryDto {
  @IsISO8601({ strict: true }, { message: 'Heure d\'arrivée invalide.' })
  clockInAt: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Heure de départ invalide.' })
  clockOutAt?: string;

  @IsString({ message: 'Indiquez la raison de la correction.' })
  @MinLength(3, { message: 'Indiquez la raison de la correction (3 caractères minimum).' })
  @MaxLength(200, { message: 'La raison est trop longue (200 caractères maximum).' })
  note: string;
}

export class PlanningNeedDto {
  @IsEnum(StaffPosition, { message: 'Poste invalide.' })
  position: StaffPosition;

  @IsEnum(ServiceSlot, { message: 'Service invalide.' })
  slot: ServiceSlot;

  @IsInt({ message: 'Le nombre de personnes doit être un entier.' })
  @Min(1, { message: 'Au moins 1 personne.' })
  @Max(20, { message: '20 personnes maximum par service.' })
  count: number;
}

/** Demande de proposition de planning pour une semaine (le lundi de la semaine). */
export class SuggestPlanningDto {
  @Matches(DATE_RE, { message: DATE_MSG })
  weekStart: string;

  @IsArray({ message: 'Les besoins sont invalides.' })
  @ArrayMinSize(1, { message: 'Indiquez au moins un besoin.' })
  @ArrayMaxSize(20, { message: 'Trop de besoins (20 maximum).' })
  @ValidateNested({ each: true })
  @Type(() => PlanningNeedDto)
  needs: PlanningNeedDto[];
}

/** Export des heures d'un mois : « AAAA-MM ». */
export class MonthQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Mois invalide (format AAAA-MM).' })
  month: string;
}
