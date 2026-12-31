import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface DuplicateCheckParams {
  organizationId: string;
  /** Cuando viene definido, aísla la detección de duplicados a esa marca (cada marca es un mundo). */
  clientId?: string | null;
  email?: string | null;
  phone?: string | null;
  normalizedPhone?: string | null;
  excludeLeadId?: string;
}

export interface DuplicateMatch {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  createdAt: Date;
}

/**
 * Searches for possible duplicates within the authorized organization (and brand when scoped)
 * using normalized email and normalized telephone number.
 */
export async function findDuplicateLeads({
  organizationId,
  clientId,
  email,
  phone,
  normalizedPhone,
  excludeLeadId,
}: DuplicateCheckParams): Promise<DuplicateMatch[]> {
  const orConditions: Prisma.LeadWhereInput[] = [];

  const cleanEmail = email?.trim().toLowerCase();
  if (cleanEmail) {
    orConditions.push({
      email: { equals: cleanEmail, mode: "insensitive" },
    });
  }

  if (normalizedPhone) {
    orConditions.push({ normalizedPhone });
    orConditions.push({ phone: normalizedPhone });
  } else if (phone && phone.trim() !== "") {
    orConditions.push({
      phone: { equals: phone.trim() },
    });
  }

  if (orConditions.length === 0) {
    return [];
  }

  const whereClause: Prisma.LeadWhereInput = {
    organizationId,
    isDeleted: false,
    OR: orConditions,
    ...(clientId ? { clientId } : {}),
    ...(excludeLeadId ? { id: { not: excludeLeadId } } : {}),
  };

  const matches = await prisma.lead.findMany({
    where: whereClause,
    select: {
      id: true,
      name: true,
      companyName: true,
      email: true,
      phone: true,
      status: true,
      createdAt: true,
    },
    take: 5,
  });

  return matches;
}
