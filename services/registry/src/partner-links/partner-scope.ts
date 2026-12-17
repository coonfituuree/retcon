import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import type { EntityManager } from 'typeorm';
import { PartnerLinkRecord } from '../database/partner-link.entity';
import { PartnerLinkSite } from '../database/partner-link-site.entity';
import type { RegistryRecord } from '../database/registry-entry.entity';

export const openLink =
  "(link.state = 'ACTIVE' OR (link.state = 'PENDING' AND link.expiresAt > clock_timestamp()))";

// The caller holds the directory row for update. Invitations take a shared lock on the same row.
export async function protectPartnerScope(tx: EntityManager, entry: RegistryRecord) {
  if (entry.kind !== 'sites' && entry.kind !== 'counterparties') return;
  const query = tx
    .getRepository(PartnerLinkRecord)
    .createQueryBuilder('link')
    .where({ supplierId: entry.tenantId })
    .andWhere(openLink);
  if (entry.kind === 'sites') {
    query
      .innerJoin(PartnerLinkSite, 'scope', 'scope.linkId = link.id')
      .andWhere('scope.siteId = :id', { id: entry.id });
  } else {
    if (entry.active && entry.partnerRole !== 'SUPPLIER') return;
    query.andWhere({ counterpartyId: entry.id });
  }
  if (await query.getExists()) {
    throw new RpcException({
      code: status.FAILED_PRECONDITION,
      message: 'Close the partner link before changing its scope',
    });
  }
}
