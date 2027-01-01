import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  linkActions,
  linkSides,
  maxLinkedSites,
  maxAccessLinks,
  visibleLinkStates,
} from '@retcon/contracts';
import type {
  ChangePartnerLinkRequest,
  GetPartnerLinkRequest,
  InvitePartnerRequest,
  ListPartnerLinksRequest,
  PartnerLink,
  PartnerAccessRequest,
  PartnerAccess,
  PartnerLinkDetails,
  PartnerLinkPage,
  PartnerRole,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { isUUID } from 'class-validator';
import { DataSource, In, QueryFailedError } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { PartnerLinkRecord } from '../database/partner-link.entity';
import { PartnerLinkSite } from '../database/partner-link-site.entity';
import { RegistryRecord } from '../database/registry-entry.entity';
import { openLink } from './partner-scope';

function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}

function admin(actor: WorkspacePrincipal) {
  if (actor.role !== 'ADMIN') fail(status.PERMISSION_DENIED, 'Administrator required');
}

function unavailable(): never {
  fail(status.NOT_FOUND, 'Partner link unavailable');
}

function present(link: PartnerLinkRecord, tenantId: string): PartnerLink {
  return {
    id: link.id,
    supplierId: link.supplierId,
    sellerId: link.sellerId,
    supplierName: link.supplierName,
    sellerName: link.sellerName,
    counterpartyId: link.supplierId === tenantId ? link.counterpartyId : undefined,
    state: link.state,
    invitedAt: link.invitedAt.toISOString(),
    expiresAt: link.expiresAt.toISOString(),
    acceptedAt: link.acceptedAt?.toISOString(),
    closedAt: link.closedAt?.toISOString(),
  };
}

@Injectable()
export class PartnerLinksService {
  public constructor(private readonly db: DataSource) {}

  public async invite(
    actor: WorkspacePrincipal,
    input: InvitePartnerRequest,
  ): Promise<PartnerLink> {
    admin(actor);
    const { tenantId: supplierId } = actor;
    if (
      !isUUID(input.sellerId) ||
      input.sellerId.toLowerCase() === supplierId ||
      !isUUID(input.counterpartyId) ||
      !Array.isArray(input.siteIds) ||
      input.siteIds.length < 1 ||
      input.siteIds.length > maxLinkedSites ||
      input.siteIds.some((id) => !isUUID(id)) ||
      [input.supplierName, input.sellerName].some(
        (name) => !name?.trim() || name.length > 160 || name.includes('\0'),
      )
    ) {
      fail(status.INVALID_ARGUMENT, 'Invalid invitation');
    }
    const siteIds = input.siteIds.map((id) => id.toLowerCase());
    if (new Set(siteIds).size !== siteIds.length) fail(status.INVALID_ARGUMENT, 'Duplicate sites');
    const { sellerId, counterpartyId, supplierName, sellerName } = input;
    try {
      return await this.db.transaction(async (tx) => {
        await this.lockScope(tx, supplierId, counterpartyId, siteIds);
        const links = tx.getRepository(PartnerLinkRecord);
        // Expired invitations leave the partial unique indexes on the next invitation.
        await links
          .createQueryBuilder()
          .update()
          .set({ state: 'EXPIRED', closedAt: () => 'expires_at' })
          .where({ supplierId, state: 'PENDING' })
          .andWhere('(seller_id = :sellerId OR counterparty_id = :counterpartyId)', {
            sellerId,
            counterpartyId,
          })
          .andWhere('expires_at <= clock_timestamp()')
          .execute();
        const link = await links.save(
          links.create({
            id: randomUUID(),
            supplierId,
            sellerId,
            counterpartyId,
            supplierName,
            sellerName,
            state: 'PENDING',
            invitedBy: actor.sub,
          }),
        );
        await tx
          .getRepository(PartnerLinkSite)
          .insert(siteIds.map((siteId) => ({ siteId, supplierId, linkId: link.id })));
        return present(link, supplierId);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'code' in error.driverError &&
        error.driverError.code === '23505'
      ) {
        fail(status.ALREADY_EXISTS, 'Open partner link already exists');
      }
      throw error;
    }
  }

  private async lockScope(
    tx: EntityManager,
    tenantId: string,
    counterpartyId: string,
    siteIds: string[],
  ) {
    const entries = tx.getRepository(RegistryRecord);
    const partner = await entries.findOne({
      where: {
        tenantId,
        id: counterpartyId,
        kind: 'counterparties',
        active: true,
        partnerRole: In<PartnerRole>(['SELLER', 'BOTH']),
      },
      lock: { mode: 'pessimistic_read' },
    });
    if (!partner) fail(status.FAILED_PRECONDITION, 'Seller unavailable');
    const sites = await entries
      .createQueryBuilder('site')
      .where({ tenantId, counterpartyId, kind: 'sites', active: true, id: In(siteIds) })
      .setLock('pessimistic_read')
      .getMany();
    if (sites.length !== siteIds.length) fail(status.FAILED_PRECONDITION, 'Sites unavailable');
  }

  public async change(
    actor: WorkspacePrincipal,
    { id, action }: ChangePartnerLinkRequest,
  ): Promise<PartnerLink> {
    admin(actor);
    if (!isUUID(id) || !linkActions.includes(action))
      fail(status.INVALID_ARGUMENT, 'Invalid decision');
    return this.db.transaction(async (tx) => {
      const links = tx.getRepository(PartnerLinkRecord);
      const link = await links.findOne({
        where: [
          { id, supplierId: actor.tenantId },
          { id, sellerId: actor.tenantId },
        ],
        lock: { mode: 'pessimistic_write' },
      });
      if (!link) unavailable();
      const seller = link.sellerId === actor.tenantId;
      if (
        (action !== 'revoke' && !seller) ||
        (action === 'revoke' && seller && link.state === 'PENDING')
      ) {
        fail(status.PERMISSION_DENIED, 'Invalid partner side');
      }
      if (action === 'accept' && link.state === 'PENDING') {
        const scope = await tx.getRepository(PartnerLinkSite).findBy({ linkId: link.id });
        if (!scope.length) unavailable();
        await this.lockScope(
          tx,
          link.supplierId,
          link.counterpartyId,
          scope.map((row) => row.siteId),
        );
      }
      const [{ now }] = (await tx.query('SELECT clock_timestamp() AS now')) as [{ now: Date }];
      if (link.state === 'PENDING' && link.expiresAt <= now) unavailable();
      if (link.state !== 'PENDING' && !(action === 'revoke' && link.state === 'ACTIVE')) {
        fail(status.ABORTED, 'Partner link has changed');
      }
      if (action === 'accept') {
        link.state = 'ACTIVE';
        link.acceptedAt = now;
        link.acceptedBy = actor.sub;
      } else {
        link.state = action === 'decline' ? 'DECLINED' : 'REVOKED';
        link.closedAt = now;
        link.closedBy = actor.sub;
        link.closedByOrganization = actor.tenantId;
      }
      return present(await links.save(link), actor.tenantId);
    });
  }

  public async list(
    actor: WorkspacePrincipal,
    input: ListPartnerLinksRequest,
  ): Promise<PartnerLinkPage> {
    const { page, limit, state, side } = input;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !visibleLinkStates.includes(state) ||
      (side !== undefined && !linkSides.includes(side))
    ) {
      fail(status.INVALID_ARGUMENT, 'Invalid link query');
    }
    if (state === 'PENDING') admin(actor);
    const { tenantId } = actor;
    const query = this.db
      .getRepository(PartnerLinkRecord)
      .createQueryBuilder('link')
      .where({ state })
      .andWhere(openLink);
    if (side === 'SELLER') query.andWhere({ sellerId: tenantId });
    else if (side === 'SUPPLIER') query.andWhere({ supplierId: tenantId });
    else query.andWhere('(link.supplierId = :tenantId OR link.sellerId = :tenantId)', { tenantId });
    const [links, total] = await query
      .orderBy('link.invitedAt', 'DESC')
      .addOrderBy('link.id', 'ASC')
      .take(limit)
      .skip((page - 1) * limit)
      .getManyAndCount();
    return { items: links.map((link) => present(link, tenantId)), total, page, limit };
  }

  // The original site IDs remain valid for the ledger even after a site was reassigned.
  // A cancelled invitation has no acceptance and cannot grant access to a ledger.
  public async access(actor: WorkspacePrincipal, { linkIds }: PartnerAccessRequest) {
    if (
      !Array.isArray(linkIds) ||
      !linkIds.length ||
      linkIds.length > maxAccessLinks ||
      linkIds.some((id) => !isUUID(id))
    )
      fail(status.INVALID_ARGUMENT, 'Invalid partner access request');
    const items = await this.db.query<PartnerAccess[]>(
      `
      SELECT l.id AS "linkId", l.supplier_id AS "supplierId", l.seller_id AS "sellerId",
        l.state, array_agg(s.site_id ORDER BY s.site_id) AS "siteIds"
      FROM partner_links l JOIN partner_link_sites s ON s.link_id=l.id AND s.supplier_id=l.supplier_id
      WHERE l.id=ANY($1::uuid[]) AND (l.supplier_id=$2 OR l.seller_id=$2)
        AND l.accepted_at IS NOT NULL
        AND (l.state='ACTIVE' OR (l.state='REVOKED' AND $3::boolean))
      GROUP BY l.id
    `,
      [linkIds, actor.tenantId, actor.role === 'ADMIN' || actor.role === 'AUDITOR'],
    );
    return { items };
  }

  public async get(
    actor: WorkspacePrincipal,
    { id, siteId }: GetPartnerLinkRequest,
  ): Promise<PartnerLinkDetails> {
    if (!isUUID(id) || (siteId !== undefined && !isUUID(siteId)))
      fail(status.INVALID_ARGUMENT, 'Invalid link or site');
    return this.db.transaction(async (tx) => {
      // Keep authorization and the selected locations consistent with a concurrent revocation.
      const link = await tx
        .getRepository(PartnerLinkRecord)
        .createQueryBuilder('link')
        .where({ id })
        .andWhere('(link.sellerId = :tenantId OR link.supplierId = :tenantId)', {
          tenantId: actor.tenantId,
        })
        .andWhere(openLink)
        .setLock('pessimistic_read')
        .getOne();
      if (!link || (link.state === 'PENDING' && (actor.role !== 'ADMIN' || siteId !== undefined)))
        unavailable();
      const query = tx
        .getRepository(RegistryRecord)
        .createQueryBuilder('site')
        .innerJoin(PartnerLinkSite, 'scope', 'scope.siteId = site.id')
        .where('scope.linkId = :id', { id })
        .andWhere({
          tenantId: link.supplierId,
          kind: 'sites',
          active: true,
          counterpartyId: link.counterpartyId,
        });
      if (link.state === 'PENDING') {
        // An invitation may expire between the two reads, freeing sites for reassignment.
        query.andWhere('clock_timestamp() < :expiresAt', { expiresAt: link.expiresAt });
      }
      if (siteId !== undefined) query.andWhere({ id: siteId });
      const sites = await query.orderBy('site.name', 'ASC').addOrderBy('site.id', 'ASC').getMany();
      if (!sites.length) unavailable();
      return {
        link: present(link, actor.tenantId),
        sites: sites.map((site) => ({
          id: site.id,
          name: site.name,
          address: link.state === 'ACTIVE' ? (site.address ?? undefined) : undefined,
        })),
      };
    });
  }
}
