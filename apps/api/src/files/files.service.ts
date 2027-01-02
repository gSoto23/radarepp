import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Readable } from 'node:stream';
import { ENV, type Env } from '../env.js';

/** The local server needs an address and keys. On AWS, the server's own role is enough. */
export const openFiles = (at: {
  region: string;
  endpoint: string;
  key: string;
  secret: string;
  /** How long to wait for an answer, in milliseconds. Without it, forever. */
  patience?: number;
}) =>
  new S3Client({
    region: at.region,
    // The store refuses the small pieces in which a phone sends a file.
    requestStreamBufferSize: 64 * 1024,
    ...(at.patience && {
      requestHandler: {
        connectionTimeout: at.patience,
        requestTimeout: at.patience,
        throwOnRequestTimeout: true,
      },
    }),
    ...(at.endpoint && { endpoint: at.endpoint, forcePathStyle: true }),
    ...(at.key && { credentials: { accessKeyId: at.key, secretAccessKey: at.secret } }),
  });

/** A save waits inside a transaction: a store that does not answer would hold the database. */
const PATIENCE = 10_000;
/** A video comes at the pace of the phone that sends it. */
const VIDEO_PATIENCE = 15 * 60_000;

/** Private files. Nobody gets an address: they leave only through a route that checks access. */
@Injectable()
export class FilesService implements OnApplicationShutdown {
  private readonly client: S3Client;
  private readonly slow: S3Client;
  private readonly bucket: string;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.FILES_BUCKET;
    const at = {
      region: env.FILES_REGION,
      endpoint: env.FILES_ENDPOINT,
      key: env.FILES_KEY,
      secret: env.FILES_SECRET,
    };
    this.client = openFiles({ ...at, patience: PATIENCE });
    this.slow = openFiles({ ...at, patience: VIDEO_PATIENCE });
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  async save(key: string, body: Buffer, type: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: type }),
    );
  }

  async read(key: string): Promise<Buffer> {
    const { Body } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!Body) throw new Error(`Empty file: ${key}`);
    return Buffer.from(await Body.transformToByteArray());
  }

  /** Without keeping it in memory. If whoever sends it leaves, nothing is saved. */
  async saveStream(key: string, body: Readable, size: number, type: string): Promise<void> {
    const left = new AbortController();
    body.once('error', () => {
      left.abort();
    });
    await this.slow.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: size,
        ContentType: type,
      }),
      { abortSignal: left.signal },
    );
  }

  /** A part, as a player asks for it, or all of it. */
  async readStream(key: string, range?: string) {
    const { Body, ContentLength, ContentRange } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: range }),
    );
    if (!(Body instanceof Readable)) throw new Error(`Empty file: ${key}`);
    return { body: Body, size: ContentLength, range: ContentRange };
  }

  async remove(keys: string[]): Promise<void> {
    await this.client.send(
      new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }

  onApplicationShutdown(): void {
    this.client.destroy();
    this.slow.destroy();
  }
}
