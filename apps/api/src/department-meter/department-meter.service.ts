import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { DepartmentMeter } from './entities/department-meter.entity';
import { CreateDepartmentMeterDto } from './dto/create-department-meter.dto';
import { UpdateDepartmentMeterDto } from './dto/update-department-meter.dto';
import { Department } from '../department/entities/department.entity';

@Injectable()
export class DepartmentMeterService {
  constructor(
    @InjectRepository(DepartmentMeter)
    private readonly departmentMeterRepository: Repository<DepartmentMeter>,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
  ) {}

  async create(
    createDepartmentMeterDto: CreateDepartmentMeterDto,
  ): Promise<DepartmentMeter> {
    const department = await this.departmentRepository.findOne({
      where: { id: createDepartmentMeterDto.departmentId },
      relations: ['property'],
    });
    if (!department) {
      throw new BadRequestException(
        `Department with ID "${createDepartmentMeterDto.departmentId}" not found`,
      );
    }

    const existing = await this.departmentMeterRepository.findOne({
      where: {
        departmentId: department.id,
        meterType: createDepartmentMeterDto.meterType,
      },
    });
    if (existing) {
      throw new ConflictException(
        `Department "${department.name}" already has a "${createDepartmentMeterDto.meterType}" meter`,
      );
    }

    const departmentMeter = this.departmentMeterRepository.create({
      ...createDepartmentMeterDto,
      department,
    });
    return this.departmentMeterRepository.save(departmentMeter);
  }

  async findAll(departmentId?: string): Promise<DepartmentMeter[]> {
    return this.departmentMeterRepository.find({
      where: departmentId ? { departmentId } : {},
      relations: ['department', 'department.property'],
    });
  }

  async findOne(id: string): Promise<DepartmentMeter> {
    const departmentMeter = await this.departmentMeterRepository.findOne({
      where: { id },
      relations: ['department', 'department.property'],
    });
    if (!departmentMeter) {
      throw new NotFoundException(`DepartmentMeter with ID "${id}" not found`);
    }
    return departmentMeter;
  }

  async update(
    id: string,
    updateDepartmentMeterDto: UpdateDepartmentMeterDto,
  ): Promise<DepartmentMeter> {
    const departmentMeter = await this.findOne(id);

    const targetDepartmentId =
      updateDepartmentMeterDto.departmentId ?? departmentMeter.departmentId;
    const targetMeterType =
      updateDepartmentMeterDto.meterType ?? departmentMeter.meterType;

    if (updateDepartmentMeterDto.departmentId) {
      const department = await this.departmentRepository.findOne({
        where: { id: updateDepartmentMeterDto.departmentId },
        relations: ['property'],
      });
      if (!department) {
        throw new BadRequestException(
          `Department with ID "${updateDepartmentMeterDto.departmentId}" not found`,
        );
      }
      departmentMeter.department = department;
      departmentMeter.departmentId = department.id;
    }

    if (
      updateDepartmentMeterDto.departmentId !== undefined ||
      updateDepartmentMeterDto.meterType !== undefined
    ) {
      const existing = await this.departmentMeterRepository.findOne({
        where: {
          id: Not(id),
          departmentId: targetDepartmentId,
          meterType: targetMeterType,
        },
      });
      if (existing) {
        throw new ConflictException(
          `Department already has a "${targetMeterType}" meter`,
        );
      }
    }

    this.departmentMeterRepository.merge(
      departmentMeter,
      updateDepartmentMeterDto,
    );
    return this.departmentMeterRepository.save(departmentMeter);
  }

  async remove(id: string): Promise<void> {
    const departmentMeter = await this.findOne(id);
    await this.departmentMeterRepository.remove(departmentMeter);
  }
}
