import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { wipeLegacyReceiptStatuses } from './bootstrap/wipe-legacy-receipt-statuses';
import { configureApp } from './bootstrap/configure-app';

async function bootstrap() {
  await wipeLegacyReceiptStatuses();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  console.log(`Application is running on: http://localhost:${port}`);
}
void bootstrap();
