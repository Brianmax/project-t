import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConsumptionService } from './consumption.service';
import {
  DepartmentMeter,
  MeterType,
} from '../department-meter/entities/department-meter.entity';
import { MeterReading } from '../meter-reading/entities/meter-reading.entity';
import { Property } from '../property/entities/property.entity';

describe('ConsumptionService', () => {
  let service: ConsumptionService;

  const mockMeterRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };

  const mockReadingRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    count: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockPropertyRepository = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsumptionService,
        {
          provide: getRepositoryToken(DepartmentMeter),
          useValue: mockMeterRepository,
        },
        {
          provide: getRepositoryToken(MeterReading),
          useValue: mockReadingRepository,
        },
        {
          provide: getRepositoryToken(Property),
          useValue: mockPropertyRepository,
        },
      ],
    }).compile();

    service = module.get<ConsumptionService>(ConsumptionService);
  });

  describe('calculateCurrentConsumption', () => {
    it('fetches department meters in a single query and computes consumption with property rates', async () => {
      mockMeterRepository.find.mockResolvedValue([
        {
          id: 'm-light',
          meterType: MeterType.LIGHT,
          department: { id: 'd1', propertyId: 'p1' },
        },
        {
          id: 'm-water',
          meterType: MeterType.WATER,
          department: { id: 'd1', propertyId: 'p1' },
        },
      ]);
      mockPropertyRepository.findOne.mockResolvedValue({
        id: 'p1',
        lightCostPerUnit: 0.8,
        waterCostPerUnit: 2.5,
      });
      mockReadingRepository.find
        .mockResolvedValueOnce([{ reading: 150 }, { reading: 100 }])
        .mockResolvedValueOnce([{ reading: 24 }, { reading: 20 }]);

      const result = await service.calculateCurrentConsumption('d1');

      expect(mockMeterRepository.find).toHaveBeenCalledTimes(1);
      expect(mockMeterRepository.findOne).not.toHaveBeenCalled();
      expect(result.light).toEqual({
        consumption: 50,
        cost: 40,
        lastReading: 150,
        prevReading: 100,
      });
      expect(result.water).toEqual({
        consumption: 4,
        cost: 10,
        lastReading: 24,
        prevReading: 20,
      });
    });

    it('clamps negative consumption to zero without crashing', async () => {
      mockMeterRepository.find.mockResolvedValue([
        {
          id: 'm-light',
          meterType: MeterType.LIGHT,
          department: { id: 'd1', propertyId: 'p1' },
        },
      ]);
      mockPropertyRepository.findOne.mockResolvedValue({
        id: 'p1',
        lightCostPerUnit: 0.5,
        waterCostPerUnit: 0.2,
      });
      mockReadingRepository.find.mockResolvedValueOnce([
        { reading: 10 },
        { reading: 100 },
      ]);

      const result = await service.calculateCurrentConsumption('d1');

      expect(result.light).toEqual({
        consumption: 0,
        cost: 0,
        lastReading: 10,
        prevReading: 100,
      });
      expect(result.water).toEqual({
        consumption: 0,
        cost: 0,
        lastReading: null,
        prevReading: null,
      });
    });
  });
});
