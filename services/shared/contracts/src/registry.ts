import { join } from 'node:path';
import { IsIn, IsUUID, Length, Matches, NotContains, ValidateIf } from 'class-validator';

export const registryGrpc = {
  package: 'retcon.registry.v1',
  service: 'RegistryService',
  protoPath: join(__dirname, '../proto/registry/v1/registry.proto'),
  metadataKey: 'retcon-registry-context',
  issuer: 'retcon-bff',
  audience: 'retcon-registry',
  contextTtlSeconds: 15,
} as const;

export const registryKinds = ['counterparties', 'sites', 'products', 'container-types'] as const;
export type RegistryKind = (typeof registryKinds)[number];
export type PartnerRole = 'SUPPLIER' | 'SELLER' | 'BOTH';
export type ReturnPolicy = 'RETURNABLE' | 'NON_RETURNABLE';

export class EntryFields {
  @Matches(/^[a-z0-9][a-z0-9._-]{0,47}$/i)
  code!: string;

  @Length(1, 160)
  @NotContains('\0')
  @Matches(/\S/)
  name!: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['SUPPLIER', 'SELLER', 'BOTH'])
  partnerRole?: PartnerRole;

  @ValidateIf((_, value) => value !== undefined)
  @Length(1, 320)
  @NotContains('\0')
  @Matches(/\S/)
  address?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  counterpartyId?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Length(1, 24)
  @NotContains('\0')
  @Matches(/\S/)
  unit?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['RETURNABLE', 'NON_RETURNABLE'])
  returnPolicy?: ReturnPolicy;
}

export interface EntryKey {
  kind: RegistryKind;
  id: string;
}
export interface ListEntriesRequest {
  kind: RegistryKind;
  page: number;
  limit: number;
  search?: string;
  active?: boolean;
}
export interface CreateEntryRequest {
  kind: RegistryKind;
  fields: EntryFields;
}
export interface ReplaceEntryRequest extends EntryKey, CreateEntryRequest {
  version: number;
  active: boolean;
}
export interface RegistryEntry extends ReplaceEntryRequest {
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}
export interface EntryPage {
  items: RegistryEntry[];
  total: number;
  page: number;
  limit: number;
}
