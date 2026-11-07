const LotTraceability = artifacts.require('LotTraceability');

const Status = { None: 0, Registered: 1, Shipped: 2, Received: 3 };
const lotId = (label) => web3.utils.soliditySha3(`restostock-trace:${label}`);
const docHash = (label) => web3.utils.sha3(`document:${label}`);

/** Attend un echec du contrat avec ce message de revert. */
async function expectRevert(promise, reason) {
  try {
    await promise;
  } catch (error) {
    assert.include(error.message, reason, `revert attendu « ${reason} », recu : ${error.message}`);
    return;
  }
  assert.fail(`la transaction aurait du echouer avec « ${reason} »`);
}

function eventOf(tx, name) {
  const log = tx.logs.find(l => l.event === name);
  assert.ok(log, `evenement ${name} absent`);
  return log.args;
}

contract('LotTraceability', (accounts) => {
  const [admin, supplier, restaurant, otherRestaurant, otherSupplier] = accounts;
  let trace;

  beforeEach(async () => {
    trace = await LotTraceability.new({ from: admin });
    await trace.setSupplierAuthorization(supplier, true, { from: admin });
    await trace.setSupplierAuthorization(otherSupplier, true, { from: admin });
  });

  it('parcours complet : enregistre, expedie puis recu, avec un evenement a chaque etape', async () => {
    const id = lotId('complet');
    const docs = [docHash('certificat'), docHash('analyse')];

    const registered = await trace.registerLot(id, restaurant, docs, { from: supplier });
    const r = eventOf(registered, 'LotRegistered');
    assert.equal(r.lotId, id);
    assert.equal(r.supplier, supplier);
    assert.equal(r.restaurant, restaurant);
    assert.deepEqual(r.documentHashes, docs);

    const shipped = await trace.markShipped(id, docHash('bon-de-livraison'), { from: supplier });
    const s = eventOf(shipped, 'LotShipped');
    assert.equal(s.lotId, id);
    assert.equal(s.supplier, supplier);
    assert.equal(s.documentHash, docHash('bon-de-livraison'));

    const received = await trace.confirmReceipt(id, docHash('pv-reception'), { from: restaurant });
    const c = eventOf(received, 'LotReceived');
    assert.equal(c.lotId, id);
    assert.equal(c.restaurant, restaurant);

    const lot = await trace.getLot(id);
    assert.equal(lot.supplier, supplier);
    assert.equal(lot.restaurant, restaurant);
    assert.equal(Number(lot.status), Status.Received);
    assert.ok(Number(lot.registeredAt) > 0 && Number(lot.shippedAt) >= Number(lot.registeredAt) && Number(lot.receivedAt) >= Number(lot.shippedAt));
    assert.deepEqual(await trace.getDocuments(id), [...docs, docHash('bon-de-livraison'), docHash('pv-reception')]);
  });

  it('un autre restaurant ne peut pas confirmer la reception', async () => {
    const id = lotId('autre-restaurant');
    await trace.registerLot(id, restaurant, [], { from: supplier });
    await trace.markShipped(id, '0x' + '0'.repeat(64), { from: supplier });
    await expectRevert(trace.confirmReceipt(id, '0x' + '0'.repeat(64), { from: otherRestaurant }), 'Reserve au restaurant destinataire');
    assert.equal(Number((await trace.getLot(id)).status), Status.Shipped);
  });

  it('un lot ne peut pas etre recu avant son expedition', async () => {
    const id = lotId('pas-expedie');
    await trace.registerLot(id, restaurant, [], { from: supplier });
    await expectRevert(trace.confirmReceipt(id, '0x' + '0'.repeat(64), { from: restaurant }), 'Lot pas encore expedie');
    assert.equal(Number((await trace.getLot(id)).status), Status.Registered);
  });

  it('seul un fournisseur autorise peut creer un lot', async () => {
    await expectRevert(trace.registerLot(lotId('non-autorise'), restaurant, [], { from: otherRestaurant }), 'Fournisseur non autorise');
    await trace.setSupplierAuthorization(otherSupplier, false, { from: admin });
    await expectRevert(trace.registerLot(lotId('retire'), restaurant, [], { from: otherSupplier }), 'Fournisseur non autorise');
  });

  it("seul l'administrateur autorise les fournisseurs", async () => {
    await expectRevert(trace.setSupplierAuthorization(otherRestaurant, true, { from: supplier }), "Reserve a l'administrateur");
    const tx = await trace.setSupplierAuthorization(otherRestaurant, true, { from: admin });
    assert.equal(eventOf(tx, 'SupplierAuthorizationChanged').authorized, true);
  });

  it('seul le fournisseur createur declare l expedition', async () => {
    const id = lotId('createur');
    await trace.registerLot(id, restaurant, [], { from: supplier });
    await expectRevert(trace.markShipped(id, '0x' + '0'.repeat(64), { from: otherSupplier }), 'Reserve au fournisseur du lot');
    await expectRevert(trace.markShipped(id, '0x' + '0'.repeat(64), { from: restaurant }), 'Reserve au fournisseur du lot');
  });

  it('refuse les etapes repetees, les doublons et les lots inconnus', async () => {
    const id = lotId('repetitions');
    await trace.registerLot(id, restaurant, [], { from: supplier });
    await expectRevert(trace.registerLot(id, restaurant, [], { from: supplier }), 'Lot deja enregistre');
    await trace.markShipped(id, '0x' + '0'.repeat(64), { from: supplier });
    await expectRevert(trace.markShipped(id, '0x' + '0'.repeat(64), { from: supplier }), 'Lot deja expedie');
    await trace.confirmReceipt(id, '0x' + '0'.repeat(64), { from: restaurant });
    await expectRevert(trace.confirmReceipt(id, '0x' + '0'.repeat(64), { from: restaurant }), 'Lot deja recu');
    await expectRevert(trace.markShipped(lotId('inconnu'), '0x' + '0'.repeat(64), { from: supplier }), 'Lot inconnu');
  });

  it('refuse un destinataire invalide', async () => {
    await expectRevert(trace.registerLot(lotId('soi-meme'), supplier, [], { from: supplier }), 'Restaurant destinataire invalide');
    await expectRevert(trace.registerLot(lotId('zero'), '0x' + '0'.repeat(40), [], { from: supplier }), 'Restaurant destinataire invalide');
  });
});
