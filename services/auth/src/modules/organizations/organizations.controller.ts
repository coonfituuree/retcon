import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Principal } from '@retcon/contracts';
import { Actor, Roles } from '@retcon/platform';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('organizations')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('auth/organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get('current')
  getCurrent(@Actor() actor: Principal) {
    return this.organizations.getCurrent(actor);
  }

  @Patch('current')
  @Roles('ADMIN')
  updateCurrent(@Actor() actor: Principal, @Body() body: UpdateOrganizationDto) {
    return this.organizations.updateCurrent(actor, body);
  }

  @Get(':id')
  getById(@Actor() actor: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.organizations.getById(actor, id);
  }
}
