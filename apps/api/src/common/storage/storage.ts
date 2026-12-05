import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs, createReadStream } from 'fs';
import * as path from 'path';
import type { Readable } from 'stream';

/** Storage abstraction — swap LocalDiskStorage for an S3 implementation later. */
export abstract class StorageService {
  abstract put(companyId: string, fileName: string, data: Buffer): Promise<string>; // returns storageKey
  abstract stream(key: string): Promise<Readable>;
  abstract remove(key: string): Promise<void>;
}

@Injectable()
export class LocalDiskStorage extends StorageService {
  private root = path.resolve(process.env.STORAGE_DIR || './storage');

  async put(companyId: string, fileName: string, data: Buffer): Promise<string> {
    const ext = path.extname(fileName).toLowerCase().replace(/[^.a-z0-9]/g, '');
    const now = new Date();
    const key = [companyId, now.getUTCFullYear(), String(now.getUTCMonth() + 1).padStart(2, '0'), randomUUID() + ext].join('/');
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
    return key;
  }

  async stream(key: string): Promise<Readable> {
    const full = this.resolve(key);
    await fs.access(full);
    return createReadStream(full);
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  /** prevent path traversal */
  private resolve(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root)) throw new Error('Invalid storage key');
    return full;
  }
}
