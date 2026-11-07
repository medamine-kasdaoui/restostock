/** RestoStock Trace : formes renvoyees par /api/trace/* et /api/public/trace/:id. */
export type TraceStatus = "DRAFT" | "REGISTERED" | "SHIPPED" | "RECEIVED";
export type TraceStep = "REGISTER" | "SHIP" | "RECEIVE";
export type TraceTx = { hash: string; blockNumber: number; at: string } | null;

export type TraceDocument = { id: string; step: TraceStep; name: string; mimeType: string; size: number; sha256: string; anchored: boolean; uploadedAt: string };
export type TraceParty = { organizationId: string; name: string; address: string };

export type TraceLot = {
  id: string;
  chainLotId: string;
  lotCode: string;
  product: { name: string; quantity: number; unit: string; origin: string; productionDate: string | null; expiryDate: string | null; storage: string };
  notes?: string;
  status: TraceStatus;
  supplier: TraceParty;
  restaurant: TraceParty;
  documents: TraceDocument[];
  transactions: { register: TraceTx; ship: TraceTx; receive: TraceTx };
  chainMismatch: string | null;
  createdAt: string;
  role: "SUPPLIER" | "RESTAURANT" | null;
};

export type PublicTraceLot = Omit<TraceLot, "notes" | "role"> & { contract: { address: string; chainId: number; deployBlock: number } };

export type TraceWallet = {
  address: string | null;
  organizationType: "RESTAURANT" | "SUPPLIER";
  authorizedSupplier: boolean | null;
  canLink: boolean;
  message: string | null;
  contract: { address: string; chainId: number };
};

export type TraceRestaurant = { id: string; name: string; address: string };

/** Ecrit par `npm run deploy` (blockchain/) dans trace-deployment.json. */
export type TraceDeployment = { address: string; chainId: number; deployBlock: number; abi: unknown[] };

export const STATUS_LABEL: Record<TraceStatus, string> = {
  DRAFT: "Brouillon (pas encore sur la blockchain)",
  REGISTERED: "Enregistré",
  SHIPPED: "Expédié",
  RECEIVED: "Reçu",
};
export const STEP_LABEL: Record<TraceStep, string> = { REGISTER: "Enregistrement", SHIP: "Expédition", RECEIVE: "Réception" };

export const shortHex = (value: string, size = 6) => (value.length > size * 2 + 2 ? `${value.slice(0, size + 2)}…${value.slice(-size)}` : value);
