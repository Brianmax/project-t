import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { Contract, ContractStatus } from './entities/contract.entity';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { Tenant } from '../tenant/entities/tenant.entity';
import { Department } from '../department/entities/department.entity';

@Injectable()
export class ContractService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Contract)
    private readonly contractRepository: Repository<Contract>,
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
  ) {}

  private validateDateRange(startDate: Date | string, endDate: Date | string) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (
      !Number.isNaN(start.getTime()) &&
      !Number.isNaN(end.getTime()) &&
      start > end
    ) {
      throw new BadRequestException(
        'Contract startDate must be before or equal to endDate.',
      );
    }
  }

  async create(createContractDto: CreateContractDto): Promise<Contract> {
    this.validateDateRange(
      createContractDto.startDate,
      createContractDto.endDate,
    );

    const tenant = await this.tenantRepository.findOne({
      where: { id: createContractDto.tenantId },
    });
    if (!tenant) {
      throw new BadRequestException(
        `Tenant with ID "${createContractDto.tenantId}" not found`,
      );
    }

    const department = await this.departmentRepository.findOne({
      where: { id: createContractDto.departmentId },
    });
    if (!department) {
      throw new BadRequestException(
        `Department with ID "${createContractDto.departmentId}" not found`,
      );
    }

    // Check if department is available
    if (!department.isAvailable) {
      throw new BadRequestException(
        `Department "${department.name}" is not available for rent.`,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const deptRepo = manager.getRepository(Department);
      const contractRepo = manager.getRepository(Contract);

      const contract = contractRepo.create({
        ...createContractDto,
        tenant,
        department,
      });

      department.isAvailable = false;
      await deptRepo.save(department);

      return contractRepo.save(contract);
    });
  }

  async findAll(tenantId?: string, departmentId?: string): Promise<Contract[]> {
    const where: Record<string, string> = {};
    if (tenantId) where.tenantId = tenantId;
    if (departmentId) where.departmentId = departmentId;
    return this.contractRepository.find({
      where: Object.keys(where).length ? where : {},
      relations: ['tenant', 'department', 'department.property'],
    });
  }

  async findOne(id: string): Promise<Contract> {
    const contract = await this.contractRepository.findOne({
      where: { id },
      relations: ['tenant', 'department', 'department.property'],
    });
    if (!contract) {
      throw new NotFoundException(`Contract with ID "${id}" not found`);
    }
    return contract;
  }

  async update(
    id: string,
    updateContractDto: UpdateContractDto,
  ): Promise<Contract> {
    const contract = await this.findOne(id);

    const nextStart = updateContractDto.startDate ?? contract.startDate;
    const nextEnd = updateContractDto.endDate ?? contract.endDate;
    this.validateDateRange(nextStart, nextEnd);

    if (updateContractDto.tenantId) {
      const tenant = await this.tenantRepository.findOne({
        where: { id: updateContractDto.tenantId },
      });
      if (!tenant) {
        throw new BadRequestException(
          `Tenant with ID "${updateContractDto.tenantId}" not found`,
        );
      }
      contract.tenant = tenant;
    }

    const isMovingDepartment =
      updateContractDto.departmentId !== undefined &&
      updateContractDto.departmentId !== contract.departmentId;

    if (isMovingDepartment && updateContractDto.departmentId) {
      const previousDepartment = contract.department;
      const newDepartment = await this.departmentRepository.findOne({
        where: { id: updateContractDto.departmentId },
      });
      if (!newDepartment) {
        throw new BadRequestException(
          `Department with ID "${updateContractDto.departmentId}" not found`,
        );
      }

      const isActive = contract.status === ContractStatus.ACTIVE;
      if (isActive && !newDepartment.isAvailable) {
        throw new BadRequestException(
          `Department "${newDepartment.name}" is not available for rent.`,
        );
      }

      return this.dataSource.transaction(async (manager) => {
        const deptRepo = manager.getRepository(Department);
        const contractRepo = manager.getRepository(Contract);

        if (isActive) {
          if (previousDepartment) {
            const otherActive = await contractRepo.count({
              where: {
                id: Not(contract.id),
                departmentId: previousDepartment.id,
                status: ContractStatus.ACTIVE,
              },
            });
            if (otherActive === 0) {
              previousDepartment.isAvailable = true;
              await deptRepo.save(previousDepartment);
            }
          }
          newDepartment.isAvailable = false;
          await deptRepo.save(newDepartment);
        }

        contract.department = newDepartment;
        contract.departmentId = newDepartment.id;
        contractRepo.merge(contract, updateContractDto);
        return contractRepo.save(contract);
      });
    }

    this.contractRepository.merge(contract, updateContractDto);
    return this.contractRepository.save(contract);
  }

  async remove(id: string): Promise<void> {
    const contract = await this.findOne(id);

    await this.dataSource.transaction(async (manager) => {
      const deptRepo = manager.getRepository(Department);
      const contractRepo = manager.getRepository(Contract);

      await contractRepo.remove(contract);

      if (contract.department) {
        const remainingActive = await contractRepo.count({
          where: {
            departmentId: contract.department.id,
            status: ContractStatus.ACTIVE,
          },
        });
        if (remainingActive === 0 && !contract.department.isAvailable) {
          contract.department.isAvailable = true;
          await deptRepo.save(contract.department);
        }
      }
    });
  }
}
