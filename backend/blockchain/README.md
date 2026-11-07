# RestoStock Trace — contrat `LotTraceability`

Suivi d'un lot alimentaire du fournisseur au restaurant, sur une blockchain Ethereum locale (Ganache).

| Où | Ce qui est stocké |
|---|---|
| **Blockchain** (`contracts/LotTraceability.sol`) | identifiant du lot (bytes32), adresses du fournisseur et du restaurant, empreintes SHA-256 des documents, étapes **enregistré → expédié → reçu** et leurs dates |
| **MongoDB** (`trace_lots`, `trace_documents`, `trace_wallets`) | détails du lot (produit, quantité, dates, conservation…), fichiers des documents, compte MetaMask de chaque organisation |

Règles du contrat : seul un **fournisseur autorisé** (par le compte qui a déployé le contrat) crée un lot ; seul **son créateur** déclare l'expédition ; seul **le restaurant destinataire** confirme la réception, et uniquement **après** l'expédition. Chaque étape émet un événement (`LotRegistered`, `LotShipped`, `LotReceived`).

## Démonstration complète sur ce Mac

Prérequis : MongoDB et les deux serveurs RestoStock (`npm run dev:local` dans `restostock-backend`), l'extension MetaMask dans Chrome.

```bash
cd restostock-backend/blockchain
npm install
npm run ganache        # terminal 1 : à laisser ouvert (chaîne conservée dans .ganache-db/)
```

```bash
cd restostock-backend/blockchain
npm test               # 8 tests Truffle sur Ganache
npm run deploy         # déploie, autorise le compte (1) comme fournisseur, écrit trace-deployment.json
```

`npm run deploy` écrit `trace-deployment.json` (adresse + ABI) dans `restostock-backend/` et `restostock-frontend/` : rien à copier à la main. Après un redéploiement, les lots déjà créés pointent vers l'ancien contrat.

### MetaMask (deux comptes de test)

1. MetaMask → Réseaux → **Ajouter un réseau manuellement** : nom `Ganache local`, RPC `http://127.0.0.1:8545`, chain ID `1337`, symbole `ETH`. (RestoStock propose aussi de l'ajouter au premier clic sur « Connecter MetaMask ».)
2. **Importer un compte** deux fois avec les clés privées (1) et (2) affichées par `npm run ganache` (section *Private Keys*) :
   - compte (1) `0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0` → **fournisseur** (déjà autorisé par `npm run deploy`) ;
   - compte (2) `0x22d491Bde2303f2f43325b2108D26f1eAbA1e32b` → **restaurant**.

   Ce sont des comptes de test Ganache publics : ne jamais y envoyer de vrais fonds.

### Parcours

1. Connexion `fournisseur@restostock.test` → **RestoStock Trace** → *Connecter MetaMask* (compte 1) → *Lier … à mon organisation* (signature).
2. Connexion `patron@restostock.test` (fenêtre privée ou autre profil) → *Connecter MetaMask* (compte 2) → *Lier*.
3. Fournisseur : *Nouveau lot* → choisir le restaurant, joindre un PDF → *Créer et signer dans MetaMask*.
4. Fournisseur : *Déclarer l'expédition* (bon de livraison facultatif) → signer.
5. Restaurant : *Confirmer la réception* (PV facultatif) → signer.
6. *Historique & QR* : page publique `/trace/<id>` qui relit la blockchain et vérifie les empreintes. Le QR code ouvre cette même page.

Pour scanner le QR avec un téléphone sur le même Wi-Fi : lancer Ganache avec `--server.host 0.0.0.0`, et dans `restostock-frontend/.env.local` mettre `NEXT_PUBLIC_APP_URL=http://<IP du Mac>:3000` et `NEXT_PUBLIC_TRACE_RPC_URL=http://<IP du Mac>:8545`.

### Autoriser un autre fournisseur

```bash
TRACE_SUPPLIERS=0xAdresse1,0xAdresse2 npm run deploy   # redéploie et autorise ces adresses
```

## Tests

- `npm test` (ici) : 8 tests Truffle du contrat sur Ganache.
- `npm run test:trace` (dans `restostock-backend`, Ganache + MongoDB lancés) : parcours complet backend + blockchain avec les comptes Ganache 5, 6 et 7 ; supprime ses données à la fin.
