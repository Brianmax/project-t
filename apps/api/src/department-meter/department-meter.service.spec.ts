import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DepartmentMeterService } from './department-meter.service';
import { DepartmentMeter, MeterType } from './entities/department-meter.entity';
import { Department } from '../department/entities/department.entity';

describe('DepartmentMeterService', () => {
  let service: DepartmentMeterService;

  const mockMeterRepository = {
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    find: jest.fn(),
    findOne: jest.fn(),
    merge: jest.fn((t: Record<string, unknown>, s: Record<string, unknown>) =>
      Object.assign(t, s),
    ),
    remove: jest.fn(),
  };

  const mockDepartmentRepository = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DepartmentMeterService,
        {
          provide: getRepositoryToken(DepartmentMeter),
          useValue: mockMeterRepository,
        },
        {
          provide: getRepositoryToken(Department),
          useValue: mockDepartmentRepository,
        },
      ],
    }).compile();

    service = module.get<DepartmentMeterService>(DepartmentMeterService);
  });

  it('rejects creating a duplicate meter type for the same department', async () => {
    mockDepartmentRepository.findOne.mockResolvedValue({
      id: 'd1',
      name: 'Depto 101',
    });
    mockMeterRepository.findOne.mockResolvedValue({
      id: 'm1',
      departmentId: 'd1',
      meterType: MeterType.LIGHT,
    });

    await expect(
      service.create({ departmentId: 'd1', meterType: MeterType.LIGHT }),
    ).rejects.toThrow(ConflictException);
    expect(mockMeterRepository.save).not.toHaveBeenCalled();
  });

  it('rejects creating a meter for a nonexistent department', async () => {
    mockDepartmentRepository.findOne.mockResolvedValue(null);

    await expect(
      service.create({ departmentId: 'missing', meterType: MeterType.WATER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a meter when no duplicate exists', async () => {
    const dept = {
      id: 'd1',
      name: 'Depto 101',
      property: { name: 'Edificio' },
    };
    mockDepartmentRepository.findOne.mockResolvedValue(dept);
    mockMeterRepository.findOne.mockResolvedValue(null);

    const saved = await service.create({
      departmentId: 'd1',
      meterType: MeterType.WATER,
    });

    expect(saved.meterType).toBe(MeterType.WATER);
    expect(mockMeterRepository.save).toHaveBeenCalledTimes(1);
  });

  it('filters findAll by departmentId and loads department.property', async () => {
    mockMeterRepository.find.mockResolvedValue([]);

    await service.findAll('d1');

    expect(mockMeterRepository.find).toHaveBeenCalledWith({
      where: { departmentId: 'd1' },
      relations: ['department', 'department.property'],
    });
  });

  it('rejects updating a meter to a conflicting type on the same department', async () => {
    mockMeterRepository.findOne
      .mockResolvedValueOnce({
        id: 'm1',
        departmentId: 'd1',
        meterType: MeterType.WATER,
      })
      .mockResolvedValueOnce({
        id: 'm2',
        departmentId: 'd1',
        meterType: MeterType.LIGHT,
      });

    await expect(
      service.update('m1', { meterType: MeterType.LIGHT }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when removing a nonexistent meter', async () => {
    mockMeterRepository.findOne.mockResolvedValue(null);

    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
  });
});
