import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => typeof value === 'string' && !value.trim() ? undefined : trim({ value });

export class JoinQueueDto {
  @Transform(trim)
  @IsString({ message: 'Le nom est obligatoire.' })
  @MinLength(1, { message: 'Le nom est obligatoire.' })
  @MaxLength(120, { message: 'Le nom ne peut pas dépasser 120 caractères.' })
  name: string;

  @IsInt({ message: 'Le nombre de personnes doit être un entier.' })
  @Min(1, { message: 'Le groupe doit compter au moins une personne.' })
  @Max(20, { message: 'Un groupe ne peut pas dépasser 20 personnes.' })
  partySize: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(/^\+?[0-9 ]{8,20}$/, { message: 'Téléphone invalide (8 à 20 chiffres et espaces).' })
  phone?: string;
}

export class CallQueueEntryDto {
  @IsUUID('4', { message: 'Table invalide.' })
  tableId: string;
}

export class RemoveQueueEntryDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Indiquez un motif (3 caractères minimum).' })
  @MaxLength(300)
  reason: string;
}

export class QueueSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(240)
  averageOccupancyMinutes?: number;

  @IsOptional()
  @IsBoolean()
  suspended?: boolean;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(10, { message: 'Le motif de suspension doit contenir au moins 10 caractères.' })
  @MaxLength(300)
  suspensionReason?: string;
}

export class CreateQueueTableDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label: string;

  @IsInt()
  @Min(1)
  @Max(50)
  capacity: number;
}

export class UpdateQueueTableDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class TableStateDto {
  @IsIn(['FREE', 'OCCUPIED'])
  state: 'FREE' | 'OCCUPIED';
}
