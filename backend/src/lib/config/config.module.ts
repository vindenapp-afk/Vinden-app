import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { HatchConfigService } from './config.service';
import { configSchema } from './config.schema';

@Global()
@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      validate: (env) => {
        // Only validate if process.env isn't already populated with everything we need from tests
        // OR fallback to parse if we really want to check it
        return configSchema.parse({ ...process.env, ...env });
      },
    }),
  ],
  providers: [HatchConfigService],
  exports: [HatchConfigService],
})
export class ConfigModule {}
