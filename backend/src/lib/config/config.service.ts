import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from './config.schema';

@Injectable()
export class HatchConfigService {
  constructor(private readonly configService: ConfigService<AppConfig, true>) {}

  get<T extends keyof AppConfig>(key: T): AppConfig[T] {
    return this.configService.get(key, { infer: true });
  }
}
