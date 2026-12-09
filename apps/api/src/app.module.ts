import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PropertyModule } from './property/property.module';
import { DepartmentModule } from './department/department.module';
import { TenantModule } from './tenant/tenant.module';
import { ContractModule } from './contract/contract.module';
import { DepartmentMeterModule } from './department-meter/department-meter.module';
import { MeterReadingModule } from './meter-reading/meter-reading.module';
import { ConsumptionModule } from './consumption/consumption.module';
import { PaymentModule } from './payment/payment.module';
import { ReceiptModule } from './receipt/receipt.module';
import { ContractSettlementModule } from './contract-settlement/contract-settlement.module';
import { ContractTerminationModule } from './contract-termination/contract-termination.module';
import { ExtraChargeModule } from './extra-charge/extra-charge.module';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { AdminModule } from './admin/admin.module';
import { SeedModule } from './seed/seed.module';
import { StorageModule } from './storage/storage.module';
import { QueueModule } from './queue/queue.module';
import { ReceiptPdfModule } from './receipt/pdf/receipt-pdf.module';
import { SealModule } from './seal/seal.module';
import { SealBillModule } from './seal-bill/seal-bill.module';
import { JwtGuard } from './auth/guards/jwt.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const databaseUrl = config.get<string>('DATABASE_URL');
        const synchronize = config.get<string>('DB_SYNCHRONIZE') !== 'false';

        if (databaseUrl) {
          const isLocal =
            databaseUrl.includes('localhost') ||
            databaseUrl.includes('127.0.0.1');
          return {
            type: 'postgres' as const,
            url: databaseUrl,
            ssl: isLocal ? false : { rejectUnauthorized: false },
            autoLoadEntities: true,
            synchronize,
            extra: {
              max: 5,
            },
          };
        }

        return {
          type: 'postgres' as const,
          host: config.get<string>('DB_HOST') ?? 'localhost',
          port: Number(config.get<string>('DB_PORT') ?? '5432'),
          username: config.get<string>('DB_USERNAME') ?? 'user',
          password: config.get<string>('DB_PASSWORD') ?? 'password',
          database: config.get<string>('DB_NAME') ?? 'property_management',
          autoLoadEntities: true,
          synchronize,
        };
      },
    }),
    PropertyModule,
    DepartmentModule,
    TenantModule,
    ContractModule,
    DepartmentMeterModule,
    MeterReadingModule,
    ConsumptionModule,
    PaymentModule,
    ReceiptModule,
    ContractSettlementModule,
    ContractTerminationModule,
    ExtraChargeModule,
    AuthModule,
    UserModule,
    AdminModule,
    SeedModule,
    StorageModule,
    QueueModule,
    ReceiptPdfModule.forRoot(),
    SealModule,
    SealBillModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: JwtGuard }],
})
export class AppModule {}
