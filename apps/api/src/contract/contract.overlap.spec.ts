import { Test, TestingModule } from '@nestjs/testing';
import { ContractService } from './contract.service';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Contract, ContractStatus } from './entities/contract.entity';
import { Tenant } from '../tenant/entities/tenant.entity';
import { Department } from '../department/entities/department.entity';
import { BadRequestException } from '@nestjs/common';

describe('ContractService Availability Check', () => {
  let service: ContractService;

  const mockContractRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    merge: jest.fn(),
    count: jest.fn(),
  };

  const mockTenantRepository = {
    findOne: jest.fn(),
  };

  const mockDepartmentRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn(
      (
        cb: (manager: {
          getRepository: (entity: unknown) => unknown;
        }) => unknown,
      ) =>
        cb({
          getRepository: (entity: unknown) => {
            if (entity === Contract) return mockContractRepository;
            if (entity === Department) return mockDepartmentRepository;
            return {};
          },
        }),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractService,
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
        {
          provide: getRepositoryToken(Contract),
          useValue: mockContractRepository,
        },
        {
          provide: getRepositoryToken(Tenant),
          useValue: mockTenantRepository,
        },
        {
          provide: getRepositoryToken(Department),
          useValue: mockDepartmentRepository,
        },
      ],
    }).compile();

    service = module.get<ContractService>(ContractService);
  });

  describe('create', () => {
    it('should throw BadRequestException if startDate is after endDate', async () => {
      await expect(
        service.create({
          tenantId: '1',
          departmentId: '1',
          startDate: '2025-12-31',
          endDate: '2025-01-01',
          rentAmount: 1000,
          advancePayment: 1000,
          guaranteeDeposit: 1000,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if department is not available', async () => {
      const createDto = {
        tenantId: '1',
        departmentId: '1',
        startDate: '2024-01-01',
        endDate: '2024-12-31',
        rentAmount: 1000,
        advancePayment: 1000,
        guaranteeDeposit: 1000,
      };

      mockTenantRepository.findOne.mockResolvedValue({ id: '1' });
      mockDepartmentRepository.findOne.mockResolvedValue({
        id: '1',
        name: 'Dept 101',
        isAvailable: false,
      });

      await expect(service.create(createDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockDepartmentRepository.save).not.toHaveBeenCalled();
      expect(mockContractRepository.save).not.toHaveBeenCalled();
    });

    it('should create contract and mark department as unavailable inside a transaction', async () => {
      const createDto = {
        tenantId: '1',
        departmentId: '1',
        startDate: '2024-01-01',
        endDate: '2024-12-31',
        rentAmount: 1000,
        advancePayment: 1000,
        guaranteeDeposit: 1000,
      };

      mockTenantRepository.findOne.mockResolvedValue({ id: '1' });
      const mockDepartment = { id: '1', name: 'Dept 101', isAvailable: true };
      mockDepartmentRepository.findOne.mockResolvedValue(mockDepartment);

      mockContractRepository.create.mockReturnValue(createDto);
      mockContractRepository.save.mockResolvedValue({ id: '1', ...createDto });

      const result = await service.create(createDto);

      expect(result).toBeDefined();
      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockDepartment.isAvailable).toBe(false);
      expect(mockDepartmentRepository.save).toHaveBeenCalledWith(
        mockDepartment,
      );
      expect(mockContractRepository.save).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should reject moving an active contract to an unavailable department', async () => {
      const oldDept = { id: 'd1', name: 'Dept 101', isAvailable: false };
      const occupiedDept = { id: 'd2', name: 'Dept 102', isAvailable: false };
      mockContractRepository.findOne.mockResolvedValue({
        id: 'c1',
        departmentId: 'd1',
        department: oldDept,
        status: ContractStatus.ACTIVE,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      });
      mockDepartmentRepository.findOne.mockResolvedValue(occupiedDept);

      await expect(
        service.update('c1', { departmentId: 'd2' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('should release old department and occupy new department when moving an active contract', async () => {
      const oldDept = { id: 'd1', name: 'Dept 101', isAvailable: false };
      const newDept = { id: 'd2', name: 'Dept 102', isAvailable: true };
      const existingContract = {
        id: 'c1',
        departmentId: 'd1',
        department: oldDept,
        status: ContractStatus.ACTIVE,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      };
      mockContractRepository.findOne.mockResolvedValue(existingContract);
      mockDepartmentRepository.findOne.mockResolvedValue(newDept);
      mockContractRepository.count.mockResolvedValue(0);
      mockContractRepository.save.mockResolvedValue({
        ...existingContract,
        departmentId: 'd2',
        department: newDept,
      });

      await service.update('c1', { departmentId: 'd2' });

      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(oldDept.isAvailable).toBe(true);
      expect(newDept.isAvailable).toBe(false);
      expect(mockDepartmentRepository.save).toHaveBeenCalledWith(oldDept);
      expect(mockDepartmentRepository.save).toHaveBeenCalledWith(newDept);
    });
  });

  describe('remove', () => {
    it('should remove contract and mark department as available when no active contracts remain', async () => {
      const mockDepartment = { id: '1', name: 'Dept 101', isAvailable: false };
      const mockContract = { id: '1', department: mockDepartment };

      mockContractRepository.findOne.mockResolvedValue(mockContract);
      mockContractRepository.count.mockResolvedValue(0);

      await service.remove('1');

      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockContractRepository.remove).toHaveBeenCalledWith(mockContract);
      expect(mockDepartment.isAvailable).toBe(true);
      expect(mockDepartmentRepository.save).toHaveBeenCalledWith(
        mockDepartment,
      );
    });

    it('should keep department unavailable if another active contract still exists', async () => {
      const mockDepartment = { id: '1', name: 'Dept 101', isAvailable: false };
      const mockContract = {
        id: 'old-terminated',
        department: mockDepartment,
      };

      mockContractRepository.findOne.mockResolvedValue(mockContract);
      mockContractRepository.count.mockResolvedValue(1);

      await service.remove('old-terminated');

      expect(mockDepartment.isAvailable).toBe(false);
      expect(mockDepartmentRepository.save).not.toHaveBeenCalled();
    });
  });
});
