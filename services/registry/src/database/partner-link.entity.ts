import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import type { LinkState } from '@retcon/contracts';

@Entity('partner_links')
export class PartnerLinkRecord {
  @PrimaryColumn('uuid') id!: string;
  @Column({ name: 'supplier_id', type: 'uuid' }) supplierId!: string;
  @Column({ name: 'seller_id', type: 'uuid' }) sellerId!: string;
  @Column({ name: 'supplier_name', type: 'varchar', length: 160 }) supplierName!: string;
  @Column({ name: 'seller_name', type: 'varchar', length: 160 }) sellerName!: string;
  @Column({ name: 'counterparty_id', type: 'uuid' }) counterpartyId!: string;
  @Column('text') state!: LinkState;
  @CreateDateColumn({ name: 'invited_at', type: 'timestamptz' }) invitedAt!: Date;
  @Column({ name: 'invited_by', type: 'uuid' }) invitedBy!: string;
  @Column({ name: 'expires_at', type: 'timestamptz', default: () => "now() + interval '7 days'" })
  expiresAt!: Date;
  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true }) acceptedAt!: Date | null;
  @Column({ name: 'accepted_by', type: 'uuid', nullable: true }) acceptedBy!: string | null;
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true }) closedAt!: Date | null;
  @Column({ name: 'closed_by', type: 'uuid', nullable: true }) closedBy!: string | null;
  @Column({ name: 'closed_by_organization', type: 'uuid', nullable: true }) closedByOrganization!:
    string | null;
}
