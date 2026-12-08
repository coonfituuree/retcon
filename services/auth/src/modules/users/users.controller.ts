import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Principal } from '@retcon/contracts';
import { Actor, Roles } from '@retcon/platform';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('auth')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@Actor() actor: Principal) {
    return this.users.me(actor);
  }

  @Patch('me')
  updateProfile(@Actor() actor: Principal, @Body() body: UpdateProfileDto) {
    return this.users.updateProfile(actor, body.displayName);
  }

  @Get('users')
  @Roles('ADMIN')
  list(@Actor() actor: Principal, @Query() query: ListUsersQueryDto) {
    return this.users.listUsers(actor, query);
  }

  @Get('users/:id')
  @Roles('ADMIN')
  getOne(@Actor() actor: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.getUser(actor, id);
  }

  @Post('users')
  @Roles('ADMIN')
  create(@Actor() actor: Principal, @Body() body: CreateUserDto) {
    return this.users.createUser(actor, body);
  }

  @Patch('users/:id')
  @Roles('ADMIN')
  update(
    @Actor() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateUserDto,
  ) {
    return this.users.updateUser(actor, id, body);
  }

  @Delete('users/:id')
  @Roles('ADMIN')
  deactivate(@Actor() actor: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.deactivateUser(actor, id);
  }
}
