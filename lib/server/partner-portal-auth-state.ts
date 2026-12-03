import { isPartnerPasswordHash } from "@/lib/partner-password";
import { isPrismaPartnerPersistence } from "@/lib/server/partner-persistence-mode";
import { prisma } from "@/lib/server/prisma";
import { loadPartners } from "@/lib/server/partners-persistence";

export type PartnerPortalAuthState = {
  partnerId: string;
  name: string;
  portalLogin: string;
  portalAccessEnabled: boolean;
  portalAuthVersion: number;
  portalPasswordChangedAt: string | null;
  hasPortalPassword: boolean;
};

function fromRow(row: {
  id: string;
  name: string;
  portalLogin: string | null;
  portalAccessEnabled: boolean;
  portalAuthVersion: number;
  portalPasswordChangedAt: Date | null;
  portalPasswordHash: string | null;
}): PartnerPortalAuthState {
  return {
    partnerId: row.id,
    name: row.name,
    portalLogin: row.portalLogin ?? "",
    portalAccessEnabled: row.portalAccessEnabled === true,
    portalAuthVersion: row.portalAuthVersion ?? 0,
    portalPasswordChangedAt: row.portalPasswordChangedAt
      ? row.portalPasswordChangedAt.toISOString()
      : null,
    hasPortalPassword: isPartnerPasswordHash(row.portalPasswordHash ?? undefined),
  };
}

export async function getPartnerPortalAuthStateForApi(
  partnerId: string
): Promise<PartnerPortalAuthState | null> {
  if (isPrismaPartnerPersistence()) {
    const row = await prisma.partner.findUnique({
      where: { id: partnerId },
      select: {
        id: true,
        name: true,
        portalLogin: true,
        portalAccessEnabled: true,
        portalAuthVersion: true,
        portalPasswordChangedAt: true,
        portalPasswordHash: true,
      },
    });
    if (!row) return null;
    return fromRow(row);
  }

  const partner = loadPartners().find((row) => row.id === partnerId);
  if (!partner) return null;
  return {
    partnerId: partner.id,
    name: partner.name,
    portalLogin: partner.portalLogin ?? "",
    portalAccessEnabled: partner.portalAccessEnabled === true,
    portalAuthVersion: partner.portalAuthVersion ?? 0,
    portalPasswordChangedAt: partner.portalPasswordChangedAt ?? null,
    hasPortalPassword: isPartnerPasswordHash(partner.portalPasswordHash),
  };
}