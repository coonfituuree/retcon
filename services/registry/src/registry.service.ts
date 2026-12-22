import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { EntryFields, registryKinds } from '@retcon/contracts';
import type {
  CreateEntryRequest,
  EntryKey,
  EntryPage,
  ListEntriesRequest,
  RegistryEntry,
  RegistryKind,
  ReplaceEntryRequest,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { plainToInstance } from 'class-transformer';
import { isUUID, validateSync } from 'class-validator';
import { DataSource, QueryFailedError } from 'typeorm';
import type { Repository } from 'typeorm';
import { RegistryRecord } from './database/registry-entry.entity';
import { protectPartnerScope } from './partner-links/partner-scope';

function invalid(): never {
  throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Invalid registry fields' });
}

function checkKey({ kind, id }: EntryKey) {
  if (!registryKinds.includes(kind) || !isUUID(id)) invalid();
}

function validateFields(kind: RegistryKind, input: EntryFields) {
  if (!input || !registryKinds.includes(kind)) invalid();
  const fields = plainToInstance(EntryFields, input);
  if (validateSync(fields).length) invalid();
  if (
    (kind === 'counterparties') !== (fields.partnerRole !== undefined) ||
    (kind === 'sites') !== (fields.address !== undefined) ||
    (kind !== 'sites' && fields.counterpartyId !== undefined) ||
    (kind === 'products') !== (fields.unit !== undefined) ||
    (kind === 'container-types') !== (fields.returnPolicy !== undefined)
  )
    invalid();
  return fields;
}

function present(row: RegistryRecord): RegistryEntry {
  return {
    id: row.id,
    kind: row.kind,
    fields: {
      code: row.code,
      name: row.name,
      partnerRole: row.partnerRole ?? undefined,
      address: row.address ?? undefined,
      counterpartyId: row.counterpartyId ?? undefined,
      unit: row.unit ?? undefined,
      returnPolicy: row.returnPolicy ?? undefined,
    },
    active: row.active,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
  };
}

@Injectable()
export class RegistryService {
  public constructor(private readonly db: DataSource) {}

  public async check() {
    await this.db.query(
      'SELECT 1 FROM registry_entries, partner_links, partner_link_sites LIMIT 0',
    );
    return { ready: true };
  }

  public async list(actor: WorkspacePrincipal, input: ListEntriesRequest): Promise<EntryPage> {
    const { kind, page, limit, active, search } = input;
    if (
      !registryKinds.includes(kind) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (search && (search.length > 160 || search.includes('\0')))
    )
      invalid();
    const query = this.db
      .getRepository(RegistryRecord)
      .createQueryBuilder('entry')
      .where({ tenantId: actor.tenantId, kind });
    if (active !== undefined) query.andWhere({ active });
    if (search?.trim()) {
      query.andWhere(
        '(strpos(lower(entry.name),lower(:search)) > 0 OR strpos(lower(entry.code),lower(:search)) > 0)',
        { search: search.trim() },
      );
    }
    const [rows, total] = await query
      .orderBy('entry.code', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items: rows.map(present), total, page, limit };
  }

  public async get(actor: WorkspacePrincipal, input: EntryKey) {
    checkKey(input);
    const row = await this.db.getRepository(RegistryRecord).findOneBy({
      tenantId: actor.tenantId,
      kind: input.kind,
      id: input.id,
    });
    if (!row) throw new RpcException({ code: status.NOT_FOUND, message: 'Entry not found' });
    return present(row);
  }

  public async save(actor: WorkspacePrincipal, input: CreateEntryRequest | ReplaceEntryRequest) {
    if (actor.role !== 'ADMIN')
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Administrator required' });
    const { kind } = input;
    const fields = validateFields(kind, input.fields);
    const { tenantId, sub } = actor;
    try {
      return await this.db.transaction(async (tx) => {
        const entries = tx.getRepository(RegistryRecord);
        let entry: RegistryRecord;
        if ('id' in input) {
          checkKey(input);
          if (
            !Number.isInteger(input.version) ||
            input.version < 1 ||
            typeof input.active !== 'boolean'
          )
            invalid();
          const current = await entries.findOne({
            where: { id: input.id, kind, tenantId },
            lock: { mode: 'pessimistic_write' },
          });
          if (!current)
            throw new RpcException({ code: status.NOT_FOUND, message: 'Entry not found' });
          if (current.version !== input.version)
            throw new RpcException({ code: status.ABORTED, message: 'Version conflict' });
          entry = current;
          entry.active = input.active;
          entry.version++;
        } else {
          entry = entries.create({
            id: randomUUID(),
            tenantId,
            kind,
            active: true,
            version: 1,
            createdBy: sub,
          });
        }
        entry.code = fields.code.toUpperCase();
        entry.name = fields.name.trim();
        entry.address = fields.address?.trim() ?? null;
        entry.partnerRole = fields.partnerRole ?? null;
        entry.unit = fields.unit?.trim() ?? null;
        entry.returnPolicy = fields.returnPolicy ?? null;
        entry.counterpartyId = fields.counterpartyId ?? null;
        entry.updatedBy = sub;
        if ('id' in input) await protectPartnerScope(tx, entry);
        await this.checkLinks(entries, entry);
        return present(await entries.save(entry));
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'code' in error.driverError &&
        error.driverError.code === '23505'
      ) {
        throw new RpcException({ code: status.ALREADY_EXISTS, message: 'Duplicate registry code' });
      }
      throw error;
    }
  }

  private async checkLinks(entries: Repository<RegistryRecord>, entry: RegistryRecord) {
    const { tenantId, counterpartyId } = entry;
    if (counterpartyId) {
      // Lock the partner until the site is saved so an archive cannot race with activation.
      const partner = await entries.findOne({
        where: { tenantId, id: counterpartyId, kind: 'counterparties' },
        lock: { mode: 'pessimistic_read' },
      });
      if (!partner || (entry.active && !partner.active)) {
        throw new RpcException({
          code: status.FAILED_PRECONDITION,
          message: 'Counterparty unavailable',
        });
      }
    }
    if (entry.kind === 'counterparties' && !entry.active) {
      const inUse = await entries.existsBy({
        tenantId,
        kind: 'sites',
        counterpartyId: entry.id,
        active: true,
      });
      if (inUse)
        throw new RpcException({ code: status.FAILED_PRECONDITION, message: 'Active sites exist' });
    }
  }
}
