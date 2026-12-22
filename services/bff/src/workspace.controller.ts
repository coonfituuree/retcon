import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsUUID, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { AuthSessionClient } from './auth-session.client';
import { WorkspaceClient } from './workspace.client';

class WorkspaceQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_query, value) => value !== undefined)
  @IsUUID()
  organizationId?: string;
}

@ApiTags('workspace')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('workspace')
export class WorkspaceController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly workspace: WorkspaceClient,
  ) {}

  @Get()
  public async getWorkspace(
    @Req() request: Request & { id: string },
    @Query() query: WorkspaceQuery,
  ) {
    const actor = await this.sessions.authenticate(request);
    return this.workspace.getWorkspace(actor, query);
  }
}
