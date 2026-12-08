import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { HealthController, HealthService } from './http';
import { RedisService } from './redis/redis.service';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.getOrThrow<number>('http.throttleTtlMs'),
          limit: config.getOrThrow<number>('http.throttleLimit'),
        },
      ],
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class HttpThrottlingModule {}

@Global()
@Module({
  imports: [HttpThrottlingModule],
  controllers: [HealthController],
  providers: [HealthService, RedisService],
  exports: [RedisService],
})
export class PlatformModule {}
