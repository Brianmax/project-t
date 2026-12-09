import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DepartmentService } from './department.service';
import { Department } from './entities/department.entity';
import { Property } from '../property/entities/property.entity';
import { Contract } from '../contract/entities/contract.entity';
import {
  DepartmentMeter,
  MeterType,
} from '../department-meter/entities/department-meter.entity';
import { MeterReading } from '../meter-reading/entities/meter-reading.entity';

describe('DepartmentService', () => {
  let service: DepartmentService;

  const mockQb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
    getMany: jest.fn(),
  };

  const mockDepartmentRepository = {
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    findOne: jest.fn(),
    merge: jest.fn(
      (target: Record<string, unknown>, src: Record<string, unknown>) =>
        Object.assign(target, src),
    ),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQb),
  };

  const mockPropertyRepository = {
    findOne: jest.fn(),
  };

  const mockContractRepository = {
    count: jest.fn(),
  };

  const mockTxDepartmentRepo = {
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: Record<string, unknown>) =>
      Promise.resolve({ id: 'dept-1', ...v }),
    ),
  };

  const mockTxMeterRepo = {
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: Record<string, unknown>) =>
      Promise.resolve({ id: `meter-${String(v.meterType)}`, ...v }),
    ),
  };

  const mockTxReadingRepo = {
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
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
            if (entity === Department) return mockTxDepartmentRepo;
            if (entity === DepartmentMeter) return mockTxMeterRepo;
            if (entity === MeterReading) return mockTxReadingRepo;
            return {};
          },
        }),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DepartmentService,
        { provide: getDataSourceToken(), useValue: mockDataSource },
        {
          provide: getRepositoryToken(Department),
          useValue: mockDepartmentRepository,
        },
        {
          provide: getRepositoryToken(Property),
          useValue: mockPropertyRepository,
        },
        {
          provide: getRepositoryToken(Contract),
          useValue: mockContractRepository,
        },
      ],
    }).compile();

    service = module.get<DepartmentService>(DepartmentService);
  });

  describe('create', () => {
    const baseDto = {
      name: '  Depto 101  ',
      floor: 1,
      numberOfRooms: 2,
      propertyId: 'prop-1',
      initialWaterReading: 10,
      initialWaterReadingDate: '2026-03-15',
      initialElectricityReading: 100,
      initialElectricityReadingDate: '2026-03-15',
    };

    it('creates department, both meters, and initial readings atomically', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({
        id: 'prop-1',
        name: 'Edificio A',
      });
      mockQb.getOne.mockResolvedValue(null);

      const created = await service.create(baseDto);

      expect(created.id).toBe('dept-1');
      expect(created.name).toBe('Depto 101');
      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockTxMeterRepo.save).toHaveBeenCalledTimes(2);
      expect(mockTxMeterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ meterType: MeterType.WATER }),
      );
      expect(mockTxMeterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ meterType: MeterType.LIGHT }),
      );
      expect(mockTxReadingRepo.save).toHaveBeenCalledTimes(2);
    });

    it('throws BadRequestException if property does not exist', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(null);

      await expect(service.create(baseDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('throws ConflictException if duplicate department name exists in same property', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({ id: 'prop-1' });
      mockQb.getOne.mockResolvedValue({ id: 'existing', name: 'Depto 101' });

      await expect(service.create(baseDto)).rejects.toThrow(ConflictException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('validates reading dates before opening a transaction', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({ id: 'prop-1' });
      mockQb.getOne.mockResolvedValue(null);

      await expect(
        service.create({
          ...baseDto,
          initialElectricityReadingDate: 'not-a-date',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('applies propertyId, isAvailable, and search filters', async () => {
      mockQb.getMany.mockResolvedValue([]);

      await service.findAll({
        propertyId: 'prop-1',
        isAvailable: true,
        search: '101',
      });

      expect(mockQb.andWhere).toHaveBeenCalledWith(
        'department.propertyId = :propertyId',
        { propertyId: 'prop-1' },
      );
      expect(mockQb.andWhere).toHaveBeenCalledWith(
        'department.isAvailable = :isAvailable',
        { isAvailable: true },
      );
      expect(mockQb.andWhere).toHaveBeenCalledWith(
        '(LOWER(department.name) LIKE :term OR LOWER(property.name) LIKE :term)',
        { term: '%101%' },
      );
    });
  });

  describe('update', () => {
    it('throws ConflictException when renaming to an existing name in the same property', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue({
        id: 'dept-1',
        name: 'Depto 101',
        propertyId: 'prop-1',
      });
      mockQb.getOne.mockResolvedValue({ id: 'dept-2', name: 'Depto 102' });

      await expect(
        service.update('dept-1', { name: 'Depto 102' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('remove', () => {
    it('throws ConflictException when department has associated contracts', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue({
        id: 'dept-1',
        name: 'Depto 101',
      });
      mockContractRepository.count.mockResolvedValue(2);

      await expect(service.remove('dept-1')).rejects.toThrow(ConflictException);
      expect(mockDepartmentRepository.remove).not.toHaveBeenCalled();
    });

    it('removes department when it has no contracts', async () => {
      const dept = { id: 'dept-1', name: 'Depto 101' };
      mockDepartmentRepository.findOne.mockResolvedValue(dept);
      mockContractRepository.count.mockResolvedValue(0);

      await service.remove('dept-1');

      expect(mockDepartmentRepository.remove).toHaveBeenCalledWith(dept);
    });

    it('throws NotFoundException when department does not exist', async () => {
      mockDepartmentRepository.findOne.mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
