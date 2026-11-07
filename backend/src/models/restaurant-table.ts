import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Table du restaurant (module Reservation). Une table est une ressource physique
 * de CAPACITE : c'est elle qui determine combien de couverts le restaurant peut
 * accueillir a un instant donne. Le calcul de disponibilite se fait cote serveur
 * (somme des capacites actives - couverts deja reserveres), jamais cote client.
 */
export const RestaurantTableSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    /** Nom affiche (« Table 1 », « Terrasse 2 »). */
    label: { type: String, required: true, maxlength: 60 },
    /** Nombre de couverts accueillis par cette table. */
    capacity: { type: Number, required: true, min: 1, max: 50 },
    /** Table retirable du plan sans supprimer l'historique des reservations. */
    active: { type: Boolean, default: true, required: true },
    /** Occupation physique partagee avec la file d'attente (les reservations restent calculees). */
    state: { type: String, enum: ['FREE', 'OCCUPIED'], default: 'FREE', required: true },
    /** Groupe installe ; conserve comme historique sur l'entree de file. */
    queueEntryId: { type: String, default: null, maxlength: 36 },
    /** Table retenue pour un groupe appele pendant sa fenetre de 5 minutes. */
    heldByQueueEntryId: { type: String, default: null, maxlength: 36 },
    heldUntil: { type: Date, default: null },
  },
  { timestamps: true, collection: 'restaurant_tables' },
);

// « Table 3 » deux fois dans le meme restaurant : refus par l'index unique.
RestaurantTableSchema.index({ organizationId: 1, label: 1 }, { unique: true, name: 'uq_table_label' });

export type RestaurantTable = InferSchemaType<typeof RestaurantTableSchema>;
export const RestaurantTableModel: Model<RestaurantTable> =
  (models.RestaurantTable as Model<RestaurantTable>) || model<RestaurantTable>('RestaurantTable', RestaurantTableSchema);
