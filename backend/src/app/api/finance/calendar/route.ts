import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {supplierPaymentCalendar} from '@/services/finance-calendar';

/** GET /api/finance/calendar — echeances des factures fournisseurs et depenses. */
export const GET=api(async req=>NextResponse.json(await supplierPaymentCalendar(await requireOrganization(req))));
