import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { PropertyService } from '../property/property.service';
import { DepartmentService } from '../department/department.service';
import { DepartmentMeterService } from '../department-meter/department-meter.service';
import { MeterType } from '../department-meter/entities/department-meter.entity';
import { MeterReadingService } from '../meter-reading/meter-reading.service';
import { TenantService } from '../tenant/tenant.service';
import { ContractService } from '../contract/contract.service';
import { ExtraChargeService } from '../extra-charge/extra-charge.service';
import { ReceiptService } from '../receipt/receipt.service';
import { PaymentService } from '../payment/payment.service';
import { PaymentMethod } from '../payment/entities/payment.entity';
import { ContractTerminationService } from '../contract-termination/contract-termination.service';
import { UserService } from '../user/user.service';

async function seed() {
  const reset = process.argv.includes('--reset');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const dataSource = app.get(DataSource);
    const propertyService = app.get(PropertyService);
    const departmentService = app.get(DepartmentService);
    const meterService = app.get(DepartmentMeterService);
    const readingService = app.get(MeterReadingService);
    const tenantService = app.get(TenantService);
    const contractService = app.get(ContractService);
    const extraChargeService = app.get(ExtraChargeService);
    const receiptService = app.get(ReceiptService);
    const paymentService = app.get(PaymentService);
    const terminationService = app.get(ContractTerminationService);
    const userService = app.get(UserService);

    const existingProperties = await propertyService.findAll();
    if (existingProperties.length > 0 && !reset) {
      console.log(
        `Database already has ${existingProperties.length} properties. Pass --reset to wipe domain tables and re-seed.`,
      );
      return;
    }

    if (reset) {
      console.log('Resetting domain tables...');
      await dataSource.query(`
        TRUNCATE TABLE
          payment,
          extra_charge,
          receipt_entity,
          contract_termination,
          contract,
          meter_reading,
          department_meter,
          department,
          tenant,
          seal_bill,
          property
        RESTART IDENTITY CASCADE;
      `);
    }

    const admin = await userService.findAdmin();
    const recordedBy = admin?.id ?? null;

    // 1. Properties
    const miraflores = await propertyService.create({
      name: 'Edificio Miraflores',
      address: 'Av. Larco 450, Miraflores',
      lightCostPerUnit: 0.72,
      waterCostPerUnit: 3.2,
    });

    const sanIsidro = await propertyService.create({
      name: 'Residencial San Isidro',
      address: 'Calle Los Pinos 210, San Isidro',
      lightCostPerUnit: 0.68,
      waterCostPerUnit: 2.95,
    });

    // 2. Apartments (Departments) + Initial Meters & Baseline Readings (Sep 2026)
    const mira101 = await departmentService.create({
      name: 'Depto 101',
      floor: 1,
      numberOfRooms: 2,
      propertyId: miraflores.id,
      initialWaterReading: 120,
      initialWaterReadingDate: '2026-09-30',
      initialElectricityReading: 1450,
      initialElectricityReadingDate: '2026-09-30',
      initialBillingMonth: 9,
      initialBillingYear: 2026,
    });

    const mira102 = await departmentService.create({
      name: 'Depto 102',
      floor: 1,
      numberOfRooms: 1,
      propertyId: miraflores.id,
      initialWaterReading: 80,
      initialWaterReadingDate: '2026-09-30',
      initialElectricityReading: 910,
      initialElectricityReadingDate: '2026-09-30',
      initialBillingMonth: 9,
      initialBillingYear: 2026,
    });

    const mira201 = await departmentService.create({
      name: 'Depto 201',
      floor: 2,
      numberOfRooms: 3,
      propertyId: miraflores.id,
      initialWaterReading: 200,
      initialWaterReadingDate: '2026-07-31',
      initialElectricityReading: 2100,
      initialElectricityReadingDate: '2026-07-31',
      initialBillingMonth: 7,
      initialBillingYear: 2026,
    });

    // Brand-new vacant unit with zero contracts (safe for testing Edit & Delete)
    await departmentService.create({
      name: 'Depto 202',
      floor: 2,
      numberOfRooms: 2,
      propertyId: miraflores.id,
      initialWaterReading: 15,
      initialWaterReadingDate: '2026-11-30',
      initialElectricityReading: 320,
      initialElectricityReadingDate: '2026-11-30',
      initialBillingMonth: 11,
      initialBillingYear: 2026,
    });

    // Shares the name "Depto 101" in a second property to verify cross-property disambiguation
    const si101 = await departmentService.create({
      name: 'Depto 101',
      floor: 1,
      numberOfRooms: 2,
      propertyId: sanIsidro.id,
      initialWaterReading: 65,
      initialWaterReadingDate: '2026-09-30',
      initialElectricityReading: 820,
      initialElectricityReadingDate: '2026-09-30',
      initialBillingMonth: 9,
      initialBillingYear: 2026,
    });

    // Vacant unit missing its water meter (exercises quick-add missing meter on DepartmentDashboard)
    const si301 = await departmentService.create({
      name: 'Depto 301',
      floor: 3,
      numberOfRooms: 1,
      propertyId: sanIsidro.id,
      initialWaterReading: 10,
      initialWaterReadingDate: '2026-11-30',
      initialElectricityReading: 410,
      initialElectricityReadingDate: '2026-11-30',
      initialBillingMonth: 11,
      initialBillingYear: 2026,
    });
    const si301Meters = await meterService.findAll(si301.id);
    const si301WaterMeter = si301Meters.find(
      (m) => m.meterType === MeterType.WATER,
    );
    if (si301WaterMeter) {
      await meterService.remove(si301WaterMeter.id);
    }

    // Helper to add monthly readings for a department
    const addReadings = async (
      departmentId: string,
      entries: Array<{
        date: string;
        month: number;
        year: number;
        light: number;
        water: number;
      }>,
    ) => {
      const meters = await meterService.findAll(departmentId);
      const lightMeter = meters.find((m) => m.meterType === MeterType.LIGHT)!;
      const waterMeter = meters.find((m) => m.meterType === MeterType.WATER)!;
      for (const e of entries) {
        await readingService.create({
          departmentMeterId: lightMeter.id,
          reading: e.light,
          date: e.date,
          billingMonth: e.month,
          billingYear: e.year,
        });
        await readingService.create({
          departmentMeterId: waterMeter.id,
          reading: e.water,
          date: e.date,
          billingMonth: e.month,
          billingYear: e.year,
        });
      }
    };

    await addReadings(mira101.id, [
      { date: '2026-10-31', month: 10, year: 2026, light: 1585, water: 132 },
      { date: '2026-11-30', month: 11, year: 2026, light: 1710, water: 145 },
      { date: '2026-12-07', month: 12, year: 2026, light: 1765, water: 150 },
    ]);

    await addReadings(mira102.id, [
      { date: '2026-10-31', month: 10, year: 2026, light: 995, water: 89 },
      { date: '2026-11-30', month: 11, year: 2026, light: 1080, water: 97 },
    ]);

    await addReadings(mira201.id, [
      { date: '2026-08-31', month: 8, year: 2026, light: 2240, water: 214 },
      { date: '2026-09-25', month: 9, year: 2026, light: 2350, water: 225 },
    ]);

    await addReadings(si101.id, [
      { date: '2026-10-31', month: 10, year: 2026, light: 940, water: 76 },
      { date: '2026-11-30', month: 11, year: 2026, light: 1075, water: 88 },
    ]);

    // 3. Tenants
    const carlos = await tenantService.create({
      name: 'Carlos Mendoza',
      email: 'carlos.mendoza@example.com',
      phone: '987654321',
      documentId: '41234567',
    });

    const lucia = await tenantService.create({
      name: 'Lucia Fernandez',
      email: 'lucia.fernandez@example.com',
      phone: '986543210',
      documentId: '42345678',
    });

    const diego = await tenantService.create({
      name: 'Diego Rojas',
      email: 'diego.rojas@example.com',
      phone: '985432109',
      documentId: '43456789',
    });

    const mariana = await tenantService.create({
      name: 'Mariana Castillo',
      email: 'mariana.castillo@example.com',
      phone: '984321098',
      documentId: '44567890',
    });

    // Unassigned tenant ready to test "Asignar Inquilino" on vacant units
    await tenantService.create({
      name: 'Sofia Paredes',
      email: 'sofia.paredes@example.com',
      phone: '983210987',
      documentId: '45678901',
    });

    // 4. Contracts
    // Active healthy contract (Miraflores Depto 101)
    const cMira101 = await contractService.create({
      tenantId: carlos.id,
      departmentId: mira101.id,
      startDate: '2026-10-01',
      endDate: '2027-09-30',
      rentAmount: 1800,
      advancePayment: 1800,
      guaranteeDeposit: 1800,
    });

    // Active EXPIRED contract (Miraflores Depto 102 — endDate in the past, still status=active)
    const cMira102 = await contractService.create({
      tenantId: lucia.id,
      departmentId: mira102.id,
      startDate: '2026-06-01',
      endDate: '2026-11-30',
      rentAmount: 1350,
      advancePayment: 1350,
      guaranteeDeposit: 1350,
    });

    // Historical terminated contract (Miraflores Depto 201 — leaves unit vacant with inspection note)
    const cMira201 = await contractService.create({
      tenantId: diego.id,
      departmentId: mira201.id,
      startDate: '2026-03-01',
      endDate: '2026-09-30',
      rentAmount: 2200,
      advancePayment: 2200,
      guaranteeDeposit: 2200,
    });
    await terminationService.terminate(cMira201.id, {
      actualDepartureDate: '2026-09-25',
      apartmentCondition:
        'Paredes en buen estado, limpieza completa; se descontó S/ 120 por pintura de cocina.',
      guaranteeDeduction: 120,
      servicesCost: 95,
    });

    // Active contract in second property (San Isidro Depto 101)
    const cSi101 = await contractService.create({
      tenantId: mariana.id,
      departmentId: si101.id,
      startDate: '2026-10-01',
      endDate: '2027-09-30',
      rentAmount: 2100,
      advancePayment: 2100,
      guaranteeDeposit: 2100,
    });

    // 5. Extra Charges, Receipts & Payments
    await extraChargeService.create({
      contractId: cMira101.id,
      description: 'Estacionamiento',
      amount: 150,
      month: 11,
      year: 2026,
    });

    // Miraflores 101: Oct paid, Nov paid, Dec unpaid
    const rMira101Oct = await receiptService.issueReceipt(
      cMira101.id,
      10,
      2026,
    );
    await paymentService.create(
      {
        contractId: cMira101.id,
        receiptId: rMira101Oct.id,
        amount: rMira101Oct.totalDue,
        date: '2026-11-03',
        method: PaymentMethod.BANK_TRANSFER,
        reference: 'BCP-883412',
        description: 'Pago completo octubre 2026',
      },
      recordedBy,
    );

    const rMira101Nov = await receiptService.issueReceipt(
      cMira101.id,
      11,
      2026,
    );
    await paymentService.create(
      {
        contractId: cMira101.id,
        receiptId: rMira101Nov.id,
        amount: rMira101Nov.totalDue,
        date: '2026-12-02',
        method: PaymentMethod.YAPE,
        reference: 'YAPE-44901',
        description: 'Pago completo noviembre 2026',
      },
      recordedBy,
    );

    await receiptService.issueReceipt(cMira101.id, 12, 2026);

    // Miraflores 102 (expired active): Oct paid, Nov unpaid
    const rMira102Oct = await receiptService.issueReceipt(
      cMira102.id,
      10,
      2026,
    );
    await paymentService.create(
      {
        contractId: cMira102.id,
        receiptId: rMira102Oct.id,
        amount: rMira102Oct.totalDue,
        date: '2026-11-04',
        method: PaymentMethod.PLIN,
        reference: 'PLIN-9912',
        description: 'Pago octubre 2026',
      },
      recordedBy,
    );
    await receiptService.issueReceipt(cMira102.id, 11, 2026);

    // San Isidro 101: Oct paid, Nov partially paid (unpaid balance remaining)
    const rSi101Oct = await receiptService.issueReceipt(cSi101.id, 10, 2026);
    await paymentService.create(
      {
        contractId: cSi101.id,
        receiptId: rSi101Oct.id,
        amount: rSi101Oct.totalDue,
        date: '2026-11-02',
        method: PaymentMethod.BANK_TRANSFER,
        reference: 'BBVA-77210',
        description: 'Pago octubre 2026',
      },
      recordedBy,
    );

    const rSi101Nov = await receiptService.issueReceipt(cSi101.id, 11, 2026);
    await paymentService.create(
      {
        contractId: cSi101.id,
        receiptId: rSi101Nov.id,
        amount: 1000,
        date: '2026-12-03',
        method: PaymentMethod.CASH,
        description: 'Abono parcial noviembre 2026',
      },
      recordedBy,
    );

    console.log('Mock data seeded successfully!');
  } finally {
    await app.close();
  }
}

seed().catch((err) => {
  console.error('Failed to seed mock data:', err);
  process.exit(1);
});
