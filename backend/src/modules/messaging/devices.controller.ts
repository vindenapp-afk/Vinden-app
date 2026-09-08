import { Controller, Put, Delete, Param, Body } from '@nestjs/common';
import { DevicesService } from './devices.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { RegisterDeviceDto } from './schemas/message.schema';

@Controller()
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Put('devices')
  async register(@CurrentUser() user: Principal, @Body() body: RegisterDeviceDto) {
    return this.devices.register(user.userId, body.platform, body.pushToken);
  }

  @Delete('devices/:pushToken')
  async unregister(@CurrentUser() user: Principal, @Param('pushToken') pushToken: string) {
    return this.devices.unregister(user.userId, pushToken);
  }
}
