import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Department } from './entities/department.entity';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { Property } from '../property/entities/property.entity';
import { Contract } from '../contract/entities/contract.entity';

import {
  DepartmentMeter,
  MeterType,
} from '../department-meter/entities/department-meter.entity';
import { MeterReading } from '../meter-reading/entities/meter-reading.entity';

export interface FindDepartmentsFilter {
  propertyId?: string;
  isAvailable?: boolean;
  search?: string;
}

@Injectable()
export class DepartmentService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    @InjectRepository(Property)
    private readonly propertyRepository: Repository<Property>,
    @InjectRepository(Contract)
    private readonly contractRepository: Repository<Contract>,
  ) {}

  private async ensureUniqueNameInProperty(
    propertyId: string,
    name: string,
    excludeDepartmentId?: string,
  ): Promise<void> {
    const normalized = name.trim().toLowerCase();
    const qb = this.departmentRepository
      .createQueryBuilder('department')
      .where('department.propertyId = :propertyId', { propertyId })
      .andWhere('LOWER(TRIM(department.name)) = :normalized', { normalized });

    if (excludeDepartmentId) {
      qb.andWhere('department.id != :excludeDepartmentId', {
        excludeDepartmentId,
      });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw new ConflictException(
        `A department named "${name.trim()}" already exists in this property`,
      );
    }
  }

  async create(createDepartmentDto: CreateDepartmentDto): Promise<Department> {
    const property = await this.propertyRepository.findOne({
      where: { id: createDepartmentDto.propertyId },
    });
    if (!property) {
      throw new BadRequestException(
        `Property with ID "${createDepartmentDto.propertyId}" not found`,
      );
    }

    const trimmedName = createDepartmentDto.name.trim();
    await this.ensureUniqueNameInProperty(property.id, trimmedName);

    const resolveReadingDate = (
      providedDate: string | undefined,
      readingType: 'water' | 'electricity',
    ): Date => {
      if (!providedDate) {
        return new Date();
      }
      const parsedDate = new Date(providedDate + 'T12:00:00');
      if (Number.isNaN(parsedDate.getTime())) {
        throw new BadRequestException(
          `Invalid initial ${readingType} reading date`,
        );
      }
      return parsedDate;
    };

    const resolveBillingPeriod = (
      date: Date,
    ): { month: number; year: number } => {
      if (createDepartmentDto.initialBillingMonth !== undefined) {
        return {
          month: createDepartmentDto.initialBillingMonth,
          year: createDepartmentDto.initialBillingYear ?? date.getFullYear(),
        };
      }
      if (date.getDate() === 1) {
        const m = date.getMonth();
        return m === 0
          ? { month: 12, year: date.getFullYear() - 1 }
          : { month: m, year: date.getFullYear() };
      }
      return { month: date.getMonth() + 1, year: date.getFullYear() };
    };

    // Validate dates before starting the transaction
    const waterDate = resolveReadingDate(
      createDepartmentDto.initialWaterReadingDate,
      'water',
    );
    const lightDate = resolveReadingDate(
      createDepartmentDto.initialElectricityReadingDate,
      'electricity',
    );
    const { month: wm, year: wy } = resolveBillingPeriod(waterDate);
    const { month: lm, year: ly } = resolveBillingPeriod(lightDate);

    return this.dataSource.transaction(async (manager) => {
      const departmentRepo = manager.getRepository(Department);
      const meterRepo = manager.getRepository(DepartmentMeter);
      const readingRepo = manager.getRepository(MeterReading);

      const department = departmentRepo.create({
        name: trimmedName,
        floor: createDepartmentDto.floor,
        numberOfRooms: createDepartmentDto.numberOfRooms,
        propertyId: property.id,
        property,
      });
      const savedDepartment = await departmentRepo.save(department);

      const savedWaterMeter = await meterRepo.save(
        meterRepo.create({
          meterType: MeterType.WATER,
          department: savedDepartment,
        }),
      );
      await readingRepo.save(
        readingRepo.create({
          reading: createDepartmentDto.initialWaterReading,
          date: waterDate,
          departmentMeter: savedWaterMeter,
          billingMonth: wm,
          billingYear: wy,
        }),
      );

      const savedLightMeter = await meterRepo.save(
        meterRepo.create({
          meterType: MeterType.LIGHT,
          department: savedDepartment,
        }),
      );
      await readingRepo.save(
        readingRepo.create({
          reading: createDepartmentDto.initialElectricityReading,
          date: lightDate,
          departmentMeter: savedLightMeter,
          billingMonth: lm,
          billingYear: ly,
        }),
      );

      return savedDepartment;
    });
  }

  async findAll(filters?: FindDepartmentsFilter): Promise<Department[]> {
    const qb = this.departmentRepository
      .createQueryBuilder('department')
      .leftJoinAndSelect('department.property', 'property');

    if (filters?.propertyId) {
      qb.andWhere('department.propertyId = :propertyId', {
        propertyId: filters.propertyId,
      });
    }

    if (filters?.isAvailable !== undefined) {
      qb.andWhere('department.isAvailable = :isAvailable', {
        isAvailable: filters.isAvailable,
      });
    }

    if (filters?.search?.trim()) {
      const term = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(department.name) LIKE :term OR LOWER(property.name) LIKE :term)',
        { term },
      );
    }

    return qb
      .orderBy('property.name', 'ASC')
      .addOrderBy('department.floor', 'ASC')
      .addOrderBy('department.name', 'ASC')
      .getMany();
  }

  async findOne(id: string): Promise<Department> {
    const department = await this.departmentRepository.findOne({
      where: { id },
      relations: ['property'],
    });
    if (!department) {
      throw new NotFoundException(`Department with ID "${id}" not found`);
    }
    return department;
  }

  async update(
    id: string,
    updateDepartmentDto: UpdateDepartmentDto,
  ): Promise<Department> {
    const department = await this.findOne(id);

    const targetPropertyId =
      updateDepartmentDto.propertyId ?? department.propertyId;
    const targetName =
      updateDepartmentDto.name !== undefined
        ? updateDepartmentDto.name.trim()
        : department.name;

    if (updateDepartmentDto.propertyId) {
      const property = await this.propertyRepository.findOne({
        where: { id: updateDepartmentDto.propertyId },
      });
      if (!property) {
        throw new BadRequestException(
          `Property with ID "${updateDepartmentDto.propertyId}" not found`,
        );
      }
      department.property = property;
      department.propertyId = property.id;
    }

    if (
      updateDepartmentDto.name !== undefined ||
      updateDepartmentDto.propertyId !== undefined
    ) {
      await this.ensureUniqueNameInProperty(targetPropertyId, targetName, id);
    }

    this.departmentRepository.merge(department, {
      ...updateDepartmentDto,
      ...(updateDepartmentDto.name !== undefined ? { name: targetName } : {}),
    });
    return this.departmentRepository.save(department);
  }

  async remove(id: string): Promise<void> {
    const department = await this.findOne(id);
    const contractCount = await this.contractRepository.count({
      where: { departmentId: id },
    });
    if (contractCount > 0) {
      throw new ConflictException(
        `Cannot delete department "${department.name}" because it has ${contractCount} associated contract(s).`,
      );
    }
    await this.departmentRepository.remove(department);
  }
}
