import { Controller, Get, Patch, Post, Delete, Param, Query, Body } from '@nestjs/common';
import { ConnectionsService } from './connections.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import {
  CreateConnectionDto,
  UpdateConnectionDto,
  ListConnectionsDto,
} from './schemas/connection.schema';

@Controller()
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Post('connections')
  async requestConnection(@CurrentUser() user: Principal, @Body() body: CreateConnectionDto) {
    return this.connectionsService.requestConnection(user.userId, body);
  }

  @Patch('connections/:id')
  async updateConnection(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: UpdateConnectionDto,
  ) {
    return this.connectionsService.updateConnection(user.userId, id, body);
  }

  @Delete('connections/:id')
  async removeConnection(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.connectionsService.removeConnection(user.userId, id);
  }

  @Get('connections')
  async listConnections(@CurrentUser() user: Principal, @Query() query: ListConnectionsDto) {
    return this.connectionsService.listConnections(user.userId, query);
  }

  @Post('users/:id/block')
  async blockUser(@CurrentUser() user: Principal, @Param('id') targetId: string) {
    return this.connectionsService.blockUser(user.userId, targetId);
  }

  @Delete('users/:id/block')
  async unblockUser(@CurrentUser() user: Principal, @Param('id') targetId: string) {
    return this.connectionsService.unblockUser(user.userId, targetId);
  }
}
