import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { generateId } from '../../lib/db/id.helper';
import { DevicePlatform } from '@prisma/client';

/**
 * Push-token registry (WS7.1). Tokens are unique; a token may migrate between
 * users on a shared device, so the upsert reassigns `user_id`.
 */
@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, platform: DevicePlatform, pushToken: string) {
    await this.prisma.userDevice.upsert({
      where: { pushToken },
      create: { id: generateId(), userId, platform, pushToken },
      update: { userId, platform, lastSeenAt: new Date() },
    });
    return { success: true };
  }

  async unregister(userId: string, pushToken: string) {
    await this.prisma.userDevice.deleteMany({ where: { pushToken, userId } });
    return { success: true };
  }
}
