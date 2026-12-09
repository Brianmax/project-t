import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SealConfigValues, loadSealConfig } from './seal.config';
import { SealSession } from './seal.session';
import { SealClient } from './seal.client';

@Injectable()
export class SealModuleConfig {
  private readonly logger = new Logger('SealModule');
  readonly isConfigured: boolean;
  readonly config: SealConfigValues;
  readonly session: SealSession;
  readonly client: SealClient;

  constructor(private readonly configService: ConfigService) {
    const baseUrl = this.configService.get<string>('SEAL_BASE_URL');
    const email = this.configService.get<string>('SEAL_EMAIL');
    const password = this.configService.get<string>('SEAL_PASSWORD');

    if (!baseUrl || !email || !password) {
      this.isConfigured = false;
      this.config = {
        baseUrl: baseUrl ?? 'https://oficinavirtual.seal.com.pe',
        email: email ?? '',
        password: password ?? '',
        sessionTtlMs: 900_000,
        requestIntervalMs: 500,
      };
      this.session = new SealSession(this.config);
      this.client = new SealClient(this.config, this.session);
      this.logger.warn(
        'SEAL integration disabled — SEAL_BASE_URL, SEAL_EMAIL, or SEAL_PASSWORD not set',
      );
      return;
    }

    this.isConfigured = true;
    this.config = loadSealConfig({
      SEAL_BASE_URL: baseUrl,
      SEAL_EMAIL: email,
      SEAL_PASSWORD: password,
      SEAL_SESSION_TTL_MS: this.configService.get('SEAL_SESSION_TTL_MS'),
      SEAL_REQUEST_INTERVAL_MS: this.configService.get(
        'SEAL_REQUEST_INTERVAL_MS',
      ),
    });

    this.session = new SealSession(this.config);
    this.client = new SealClient(this.config, this.session);

    this.logger.log({
      operation: 'seal.config.loaded',
      baseUrl: this.config.baseUrl,
      email: this.config.email,
      password: '[REDACTED]',
    });
  }
}
