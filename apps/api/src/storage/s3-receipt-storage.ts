import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ReceiptStorage } from './receipt-storage.interface';
import { assertProductionEndpointSafety } from './storage-safety';

@Injectable()
export class S3ReceiptStorage implements ReceiptStorage, OnModuleInit {
  private readonly logger = new Logger(S3ReceiptStorage.name);
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly defaultTtl: number;
  private readonly featureEnabled: boolean;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {
    const endpoint = this.config.get<string>('AWS_S3_ENDPOINT');
    assertProductionEndpointSafety(endpoint, process.env.NODE_ENV);

    this.featureEnabled =
      this.config.get<string>('RECEIPT_PDF_ENABLED') === 'true';
    this.defaultTtl = Number(
      this.config.get<string>('STORAGE_URL_TTL_SECONDS') ?? '300',
    );

    const bucket = this.config.get<string>('AWS_S3_BUCKET');
    const accessKeyId = this.config.get<string>('AWS_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('AWS_SECRET_ACCESS_KEY');

    if (this.featureEnabled) {
      this.bucket = this.config.getOrThrow<string>('AWS_S3_BUCKET');
      this.client = new S3Client({
        region: this.config.get<string>('AWS_REGION') ?? 'us-east-1',
        endpoint,
        forcePathStyle: !!endpoint,
        credentials: {
          accessKeyId: this.config.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
          secretAccessKey: this.config.getOrThrow<string>(
            'AWS_SECRET_ACCESS_KEY',
          ),
        },
      });
    } else if (bucket && accessKeyId && secretAccessKey) {
      this.bucket = bucket;
      this.client = new S3Client({
        region: this.config.get<string>('AWS_REGION') ?? 'us-east-1',
        endpoint,
        forcePathStyle: !!endpoint,
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      this.bucket = bucket ?? '';
      this.client = null;
    }
  }

  private requireClient(): S3Client {
    if (!this.client || !this.bucket) {
      throw new ServiceUnavailableException(
        'Object storage (S3) is not configured.',
      );
    }
    return this.client;
  }

  async onModuleInit(): Promise<void> {
    if (!this.featureEnabled || !this.client) return;
    await this.ensureBucketExists();
  }

  async upload(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.requireClient().send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getDownloadUrl(
    key: string,
    opts?: { expiresInSec?: number; filename?: string },
  ): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: opts?.filename
        ? `attachment; filename="${opts.filename}"`
        : undefined,
    });
    return getSignedUrl(this.requireClient(), cmd, {
      expiresIn: opts?.expiresInSec ?? this.defaultTtl,
    });
  }

  async delete(key: string): Promise<void> {
    await this.requireClient().send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.requireClient().send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return true;
    } catch (err) {
      if (this.isNotFound(err)) return false;
      throw err;
    }
  }

  private async ensureBucketExists(): Promise<void> {
    const client = this.requireClient();
    try {
      await client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (err) {
      if (this.isNotFound(err)) {
        this.logger.log(`Bucket "${this.bucket}" not found — creating`);
        await client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        return;
      }
      throw err;
    }
  }

  private isNotFound(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) return false;
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    return e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404;
  }
}
