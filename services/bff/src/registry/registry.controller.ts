import { Body, Controller, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { RegistryEntry } from '@retcon/contracts';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { CreateEntryDto } from './dto/create-entry.dto';
import { EntryKeyDto } from './dto/entry-key.dto';
import { ListEntriesDto } from './dto/list-entries.dto';
import { RegistryKindDto } from './dto/registry-kind.dto';
import { ReplaceEntryDto } from './dto/replace-entry.dto';
import { RegistryClient } from './registry.client';

type HttpRequest = Request & { id: string };

function entryView({ fields, ...entry }: RegistryEntry) {
  return { ...entry, ...fields };
}

@ApiTags('registry')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('registry/:kind')
export class RegistryController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly registry: RegistryClient,
  ) {}

  @Get()
  public async list(
    @Req() request: HttpRequest,
    @Param() params: RegistryKindDto,
    @Query() query: ListEntriesDto,
  ) {
    const actor = await this.sessions.authenticate(request);
    const page = await this.registry.list(actor, { kind: params.kind, ...query });
    return { ...page, items: page.items.map(entryView) };
  }

  @Get(':id')
  public async get(@Req() request: HttpRequest, @Param() key: EntryKeyDto) {
    return entryView(await this.registry.get(await this.sessions.authenticate(request), key));
  }

  @Post()
  public async create(
    @Req() request: HttpRequest,
    @Param() params: RegistryKindDto,
    @Body() fields: CreateEntryDto,
  ) {
    const actor = await this.sessions.authenticate(request);
    return entryView(await this.registry.create(actor, { kind: params.kind, fields }));
  }

  @Put(':id')
  public async replace(
    @Req() request: HttpRequest,
    @Param() key: EntryKeyDto,
    @Body() input: ReplaceEntryDto,
  ) {
    const actor = await this.sessions.authenticate(request);
    const { active, version, ...fields } = input;
    return entryView(await this.registry.replace(actor, { ...key, active, version, fields }));
  }
}
