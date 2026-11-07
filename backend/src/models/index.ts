/**
 * Barrel des modeles : point d'entree unique « @/models » (ou '../../models')
 * consomme par les services d'onboarding, de recuperation de mot de passe et
 * de limitation de debit des routes publiques.
 *
 * Chaque modele reste egalement importable depuis son fichier direct.
 * Les alias courts (`User`, `Registration`...) correspondent aux noms utilises
 * dans les services ; les noms canoniques (`UserModel`...) restent disponibles.
 */

export { AIScanModel, type AIScan } from './ai-scan';
export { CategoryModel, type Category } from './category';
export { FinanceEntryModel, type FinanceEntry } from './finance-entry';
export { IdempotencyRecordModel, type IdempotencyRecord } from './idempotency-record';
export { IngredientModel, type Ingredient } from './ingredient';
export { InventoryLineModel, type InventoryLine } from './inventory-line';
export { InventoryModel, type Inventory } from './inventory';
export { LoginAttemptModel, type LoginAttempt } from './login-attempt';
export { SupplierProduct, PurchaseRequest } from './marketplace';
export { MembershipStatus } from './membership';
export { NotificationModel, NotificationType, type Notification } from './notification';
export { OrderModel, OrderCounterModel, type Order, type OrderCounter } from './order';
export {
  OrganizationModel,
  OrganizationStatus,
  PaymentMethod,
  slugify,
  DEFAULT_TIMEZONE,
} from './organization';
export { PasswordRecoveryMailModel, type PasswordRecoveryMail } from './password-recovery-mail';
export { PublicRateLimitModel } from './public-rate-limit';
export { Recipe, StockItem, ProductionRun, ProductionMovement, DishImage, DishModel } from './production';
export { RegistrationStatus, OnboardingMailModel } from './registration';
export { RestaurantSettingsModel } from './restaurant-settings';
export { QueueEntryModel, QueueCounterModel, QueueSettingsModel, QueueNotificationLogModel } from './queue';
export { RestaurantTableModel } from './restaurant-table';
export { StockAlertModel, type StockAlert } from './stock-alert';
export { StockLotModel, type StockLot } from './stock-lot';
export { StockMovementModel, type StockMovement } from './stock-movement';
export { TaxSettingsModel, type TaxSettings } from './tax-settings';

// --- Alias courts (modeles Mongoose) attendus par src/lib/auth/password-reset.ts, ---
// --- src/lib/onboarding/api.ts et src/lib/public-rate-limit.ts.                   ---
// --- (Les types homonymes, ex. `type User`, restent importables depuis chaque     ---
// --- fichier de modele directement.)                                              ---
export { AuditLogModel as AuditLog } from './audit-log';
export { MembershipModel as Membership } from './membership';
export { OrganizationModel as Organization } from './organization';
export { PublicRateLimitModel as PublicApiRateLimit } from './public-rate-limit';
export { RegistrationModel as Registration } from './registration';
export { RestaurantSettingsModel as RestaurantSettings } from './restaurant-settings';
export { SessionModel as Session } from './session';
export { UserModel as User } from './user';
