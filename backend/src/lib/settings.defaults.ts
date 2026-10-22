import type { RestaurantSettings } from '../models/restaurant-settings';

export const DEFAULT_TIMEZONE = 'Africa/Tunis';

/** Valeurs de depart d'un nouveau restaurant ; le patron les ajuste ensuite. */
export function defaultRestaurantSettings(organizationId: string): Partial<RestaurantSettings> {
  return {
    // `_id` = organizationId : un seul document de parametres par restaurant (cle naturelle).
    _id: organizationId,
    timezone: DEFAULT_TIMEZONE,
    currency: 'TND',
    currencyDecimals: 3,
    openingHours: Array.from({ length: 7 }, (_, day) => ({ day, closed: false, open: '08:00', close: '22:00' })),
    serviceModes: { onSite: true, takeaway: true, delivery: false },
    deliveryFee: '0.000',
    pendingOrderTimeoutMinutes: 10,
  };
}
