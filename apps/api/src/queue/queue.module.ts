import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RECEIPT_PDF_QUEUE, SEAL_SYNC_QUEUE } from './queue.constants';
import { assertQueueConfig } from './queue-config';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const host = config.get<string>('REDIS_HOST');
        const port = Number(config.get<string>('REDIS_PORT') ?? '6379');
        const featureEnabled =
          config.get<string>('RECEIPT_PDF_ENABLED') === 'true';
        assertQueueConfig(featureEnabled, host);
        if (!host) {
          return {
            connection: {
              host: '127.0.0.1',
              port,
              lazyConnect: true,
              enableOfflineQueue: false,
              maxRetriesPerRequest: 0,
              retryStrategy: () => null,
            },
          };
        }
        return {
          connection: {
            host,
            port,
          },
        };
      },
    }),
    BullModule.registerQueue(
      {
        name: RECEIPT_PDF_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: { age: 86400 },
          removeOnFail: false,
        },
      },
      {
        name: SEAL_SYNC_QUEUE,
        defaultJobOptions: {
          attempts: 1,
          removeOnComplete: { age: 86400 },
          removeOnFail: false,
        },
      },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
