import { Injectable, Logger } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { HatchConfigService } from '../config/config.service';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3: S3Client;

  constructor(private config: HatchConfigService) {
    // Static keys are optional: when absent (production on ECS) the SDK's
    // default provider chain resolves the task-role credentials. MinIO always
    // supplies static keys (enforced at boot by the config schema).
    const accessKeyId = config.get('S3_ACCESS_KEY_ID');
    const secretAccessKey = config.get('S3_SECRET_ACCESS_KEY');
    this.s3 = new S3Client({
      region: config.get('S3_REGION'),
      endpoint: config.get('S3_ENDPOINT'),
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
      forcePathStyle: !!config.get('S3_ENDPOINT'), // required for MinIO
      // Without deadlines an unreachable endpoint cost ~63 s per call (SDK
      // defaults: no connect timeout, 3 attempts) and pinned the request's
      // connection the whole time. Fail in seconds instead.
      requestHandler: { connectionTimeout: 3_000, requestTimeout: 15_000 },
      maxAttempts: 2,
    });
    this.logMediaOrigin();
  }

  /**
   * Log which of getCdnUrl()'s three branches is live, once at boot. Media URLs
   * are derived per-request from storage_key, so a misconfigured origin shows up
   * as silently broken images in the feed with nothing in the logs — this makes
   * the resolved origin greppable in ECS instead. The direct-S3 branch is called
   * out because the production bucket is private (CloudFront OAC), so it serves
   * 403s for every image; production refuses to boot in that state
   * (config.schema superRefine), leaving this warning for dev/staging.
   */
  private logMediaOrigin(): void {
    const sample = this.getCdnUrl('<key>');
    if (this.config.get('CLOUDFRONT_DOMAIN')) {
      this.logger.log(`Media origin: CloudFront — ${sample}`);
    } else if (this.config.get('S3_ENDPOINT')) {
      this.logger.log(`Media origin: MinIO (dev) — ${sample}`);
    } else {
      this.logger.warn(
        `Media origin: direct S3, no CDN — ${sample}. Reads 403 if the bucket blocks public access; set CLOUDFRONT_DOMAIN.`,
      );
    }
  }

  async generatePresignedPutUrl(
    key: string,
    contentType: string,
    expiresInSec = 300,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.config.get('S3_BUCKET'),
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.s3, command, { expiresIn: expiresInSec });
  }

  /**
   * Stage 7 (WS8.1) — short-lived GET presign. Used by the résumé-parse worker
   * to hand a file to the sidecar without proxying bytes through Nest ("bytes
   * never transit the API server" extended to service-to-service), and by
   * `GET /jobs/resume`'s `fileUrl`. Résumés are private — never a CDN URL.
   */
  async generatePresignedGetUrl(key: string, expiresInSec = 300): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.config.get('S3_BUCKET'),
      Key: key,
    });
    return getSignedUrl(this.s3, command, { expiresIn: expiresInSec });
  }

  getCdnUrl(key: string): string {
    const domain = this.config.get('CLOUDFRONT_DOMAIN');
    if (domain) {
      return `https://${domain}/${key}`;
    }
    const endpoint = this.config.get('S3_ENDPOINT');
    if (endpoint) {
      return `${endpoint}/${this.config.get('S3_BUCKET')}/${key}`;
    }
    return `https://${this.config.get('S3_BUCKET')}.s3.${this.config.get('S3_REGION')}.amazonaws.com/${key}`;
  }

  /**
   * Stage 10 — server-side upload for SERVER-GENERATED objects only (account
   * data exports). The "bytes never transit the API server" rule applies to
   * user uploads, which stay on presigned PUTs; an export is produced by the
   * worker itself, so there is nothing to presign.
   */
  async putObject(key: string, body: string | Buffer, contentType: string): Promise<void> {
    const command = new PutObjectCommand({
      Bucket: this.config.get('S3_BUCKET'),
      Key: key,
      Body: body,
      ContentType: contentType,
    });
    await this.s3.send(command);
  }

  /**
   * Object metadata, or `null` when the object does not exist. Any other failure
   * (unreachable endpoint, timeout, auth) THROWS: "not there" and "could not
   * check" are different answers and callers must not report the latter as the
   * former — a client told "not found" re-uploads a file that was fine.
   */
  async headObject(key: string): Promise<{ contentType: string; contentLength: number } | null> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.config.get('S3_BUCKET'),
        Key: key,
      });
      const response = await this.s3.send(command);
      return {
        contentType: response.ContentType || 'application/octet-stream',
        contentLength: response.ContentLength || 0,
      };
    } catch (e) {
      const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (
        err.name === 'NotFound' ||
        err.name === 'NoSuchKey' ||
        err.$metadata?.httpStatusCode === 404
      ) {
        return null;
      }
      throw e;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.config.get('S3_BUCKET'),
      Key: key,
    });
    await this.s3.send(command);
  }

  /** Keys under a prefix (all pages). Used by the account purge. */
  async listKeys(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.config.get('S3_BUCKET'),
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const obj of page.Contents ?? []) if (obj.Key) keys.push(obj.Key);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return keys;
  }
}
