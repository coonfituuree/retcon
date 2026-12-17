import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('partner_link_sites')
export class PartnerLinkSite {
  @PrimaryColumn({ name: 'link_id', type: 'uuid' }) linkId!: string;
  @PrimaryColumn({ name: 'site_id', type: 'uuid' }) siteId!: string;
  @Column({ name: 'supplier_id', type: 'uuid' }) supplierId!: string;
}
