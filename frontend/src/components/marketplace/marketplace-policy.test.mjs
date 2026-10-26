import assert from "node:assert/strict";
import test from "node:test";
import { canAddToPurchaseCart, defaultReceiptDraft, marketplaceTabs, purchaseTabForStatus, remainingPurchaseQuantity } from "./marketplace-policy.mjs";

test("les onglets s’adaptent au restaurant et au fournisseur", () => {
  assert.deepEqual(marketplaceTabs(false).map(tab => tab.label), ["Catalogue", "Demandes", "À réceptionner", "Historique"]);
  assert.deepEqual(marketplaceTabs(true).map(tab => tab.label), ["Catalogue", "Commandes reçues", "Paiements"]);
});

test("un produit indisponible ou sans fournisseur ne peut pas rejoindre le panier", () => {
  assert.equal(canAddToPurchaseCart({ available: true, supplierOrganizationId: "supplier-1", priceTnd: 12 }), true);
  assert.equal(canAddToPurchaseCart({ available: false, supplierOrganizationId: "supplier-1", priceTnd: 12 }), false);
  assert.equal(canAddToPurchaseCart({ available: true, priceTnd: 12 }), false);
});

test("les demandes changent d’onglet après validation, expédition et réception", () => {
  assert.equal(purchaseTabForStatus("PENDING_APPROVAL", false), "REQUESTS");
  assert.equal(purchaseTabForStatus("SHIPPED", false), "RECEIVE");
  assert.equal(purchaseTabForStatus("RECEIVED", false), "HISTORY");
  assert.equal(purchaseTabForStatus("PENDING_APPROVAL", true), null);
  assert.equal(purchaseTabForStatus("CLOSED", false), "HISTORY");
});

test("le formulaire propose le reliquat réel et exclut les quantités déjà annulées", () => {
  const line = { quantity: 5, receivedQuantity: 1.5, cancelledQuantity: 0.5 };
  assert.equal(remainingPurchaseQuantity(line), 3);
  assert.deepEqual(defaultReceiptDraft(line), { received: "3", accepted: "3", discrepancy: "NONE", note: "" });
});
