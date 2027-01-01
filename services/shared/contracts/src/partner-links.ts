export const linkActions = ['accept', 'decline', 'revoke'] as const;
export type LinkAction = (typeof linkActions)[number];
export const visibleLinkStates = ['PENDING', 'ACTIVE'] as const;
export type VisibleLinkState = (typeof visibleLinkStates)[number];
export type LinkState = VisibleLinkState | 'DECLINED' | 'REVOKED' | 'EXPIRED';
export const linkSides = ['SUPPLIER', 'SELLER'] as const;
export type LinkSide = (typeof linkSides)[number];
export const maxLinkedSites = 50;

export interface PartnerOrganizations {
  supplierName: string;
  sellerName: string;
}

export interface InvitePartnerRequest extends PartnerOrganizations {
  sellerId: string;
  counterpartyId: string;
  siteIds: string[];
}

export interface ChangePartnerLinkRequest {
  id: string;
  action: LinkAction;
}

export interface ListPartnerLinksRequest {
  side?: LinkSide;
  state: VisibleLinkState;
  page: number;
  limit: number;
}

export interface GetPartnerLinkRequest {
  id: string;
  siteId?: string;
}

export interface PartnerLink extends PartnerOrganizations {
  id: string;
  supplierId: string;
  sellerId: string;
  counterpartyId?: string;
  state: LinkState;
  invitedAt: string;
  expiresAt: string;
  acceptedAt?: string;
  closedAt?: string;
}

export interface PartnerLinkDetails {
  link: PartnerLink;
  sites: { id: string; name: string; address?: string }[];
}

export interface PartnerLinkPage {
  items: PartnerLink[];
  page: number;
  limit: number;
  total: number;
}

// Internal authorization facts. No live directory data is shared after termination.
export const maxAccessLinks = 200;
export interface PartnerAccessRequest {
  linkIds: string[];
}
export interface PartnerAccess {
  linkId: string;
  supplierId: string;
  sellerId: string;
  state: 'ACTIVE' | 'REVOKED';
  siteIds: string[];
}
export interface PartnerAccessPage {
  items: PartnerAccess[];
}
