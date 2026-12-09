import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateDepartmentDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsInt()
  @IsNotEmpty()
  floor: number;

  @IsInt()
  @Min(1)
  @IsNotEmpty()
  numberOfRooms: number;

  @IsUUID()
  @IsNotEmpty()
  propertyId: string;

  @IsNumber()
  @Min(0)
  initialWaterReading: number;

  @IsDateString()
  @IsNotEmpty()
  initialWaterReadingDate: string;

  @IsNumber()
  @Min(0)
  initialElectricityReading: number;

  @IsDateString()
  @IsNotEmpty()
  initialElectricityReadingDate: string;

  @IsInt()
  @Min(1)
  @Max(12)
  @IsOptional()
  initialBillingMonth?: number;

  @IsInt()
  @IsOptional()
  initialBillingYear?: number;
}
