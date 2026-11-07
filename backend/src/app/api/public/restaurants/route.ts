import { NextResponse } from 'next/server';
import { apiPublic } from '@/lib/api';
import { OrganizationModel, OrganizationStatus } from '@/models/organization';
import { OrganizationType } from '@/lib/permissions';

/**
 * GET /api/public/restaurants — restaurants actifs (slug + coordonnees).
 * Sert la navigation de l'espace client : les pages n'ont pas le slug en dur
 * et le menu reste accessible par /m/:slug comme avant.
 */
export const GET = apiPublic(async () => {
  const rows = await OrganizationModel.find({ type: OrganizationType.RESTAURANT, status: OrganizationStatus.ACTIVE })
    .sort({ name: 1 })
    .select('slug name address phone')
    .lean<{ slug: string | null; name: string; address: string | null; phone: string | null }[]>();

  return NextResponse.json({
    items: rows
      .filter((row) => row.slug)
      .map((row) => ({ slug: row.slug, name: row.name, address: row.address ?? null, phone: row.phone ?? null })),
  });
});
