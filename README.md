# RestoStock AI 🍽️

**A complete restaurant management platform with stock, kitchen, orders, suppliers, staff and finance in one app, plus AI assistants and a blockchain that proves where every food lot comes from.**

RestoStock is built with **Next.js 16**, **React 19**, **TypeScript** and **MongoDB**. Each restaurant and each supplier is its own organisation, with its own team, roles and data. The app runs in the browser, installs as a **PWA**, and ships as an **Android app** with push notifications.

## 🎥 Demo — My modules (Med Amine Kasdaoui)

<p align="center"><img width="760" alt="RestoStock_Trace_README" src="https://github.com/user-attachments/assets/c125371f-0553-462b-98c4-3ad885531f20" /></p>

**My contribution:** **RestoStock Trace** (Solidity smart contract `LotTraceability.sol`, MetaMask signing, SHA-256 document fingerprints, public QR verification page, 8 Truffle tests) and the **Finance module** (cash flow, supplier payment calendar, financial health score, anomaly detector, 7-day cash forecast, VAT, and an AI assistant on NVIDIA NIM).

```text
restostock/
├── frontend/     Next.js 16 web app, PWA and Android app (Capacitor)
├── backend/      Next.js 16 API (route handlers), MongoDB, AI services
│   └── blockchain/   RestoStock Trace: Solidity smart contract, Truffle, Ganache
├── finance/      Stand-alone prototype of the finance and reporting module
└── docs/         RestoStock Trace presentation (PDF)
```

---

## ⛓️ RestoStock Trace: food traceability on the blockchain

Restaurants need to prove where their food comes from and that it arrived safely. **RestoStock Trace** records every lot's journey from **supplier → restaurant** on an Ethereum blockchain, so nobody can change the history afterwards.

### How it works

```text
 Supplier (MetaMask)                Blockchain (LotTraceability.sol)              Restaurant (MetaMask)
 ───────────────────                ────────────────────────────────              ─────────────────────
 1. Create lot + attach PDF ──────► registerLot(lotId, restaurant, hashes)
                                    status: Registered   ⇒ event LotRegistered
 2. Declare shipment ─────────────► markShipped(lotId, deliveryNoteHash)
                                    status: Shipped      ⇒ event LotShipped
                                    confirmReceipt(lotId, receiptHash) ◄─────────── 3. Confirm reception
                                    status: Received     ⇒ event LotReceived
                                                │
                                                ▼
                         Public page /trace/<id> + QR code: anyone can check the history
```

### What goes where

| Stored on the blockchain | Stored in MongoDB |
| --- | --- |
| Lot ID (bytes32), supplier and restaurant addresses | Lot details: product, quantity, dates, storage conditions |
| **SHA-256 fingerprints** of every document (invoice, delivery note, reception report) | The document files themselves |
| Steps **registered → shipped → received** with their dates | Each organisation's linked MetaMask account |

Only the fingerprints go on-chain. If anyone changes a PDF later, its fingerprint no longer matches, and the public page shows it.

### Rules written in the smart contract

The contract `backend/blockchain/contracts/LotTraceability.sol` (Solidity 0.8.21) enforces:

- Only a **supplier authorised** by the contract owner can register a lot.
- Only **the supplier who created the lot** can declare it shipped.
- Only **the destination restaurant** can confirm reception, and only **after** shipment.
- Every step emits an event (`LotRegistered`, `LotShipped`, `LotReceived`) so the history can be replayed.

### In the app

- Each organisation links its **MetaMask** wallet by signing a message. No password is involved.
- The supplier creates a lot and signs the transaction in MetaMask. The app offers to add the local Ganache network on the first click.
- The **History & QR** page, `/trace/<id>`, is public. It reads the lot straight from the blockchain and re-checks every document fingerprint. The printed **QR code** opens the same page, so a customer or an inspector can scan it.

### Tests

- `npm test` in `backend/blockchain`: **8 Truffle tests** on the contract (permissions, order of the steps, events).
- `npm run test:trace` in `backend`: the full flow through the API and the blockchain, which cleans up its data at the end.

The full walkthrough with two MetaMask test accounts is in [`backend/blockchain/README.md`](backend/blockchain/README.md), and the slides are in [`docs/RestoStock-Trace-Blockchain.pdf`](docs/RestoStock-Trace-Blockchain.pdf).

---

## 🤖 AI in RestoStock

| Feature | What it does | Technology |
| --- | --- | --- |
| **Finance assistant** | Answers questions about revenue and spending, scores the restaurant's financial health, forecasts revenue and helps with taxes (VAT) | NVIDIA NIM (Nemotron LLM) |
| **Staff insights** | Detects anomalies in clock-ins and shifts and suggests schedules | NVIDIA NIM |
| **New dish ideas** | Suggests dishes that aren't on the menu yet, using only ingredients in stock | Google Gemini |
| **3D dishes** | Turns a dish photo into a 3D model that customers can rotate in the menu | Stability AI, Tripo or V2Fun, shown with `<model-viewer>` |
| **Invoice scanning** | Reads supplier invoices and barcodes (EAN) to fill in stock entries | Internal OCR service |

Every AI feature is optional. If its key isn't set, the app keeps working without it.

---

## 📱 Features

| Module | What's inside |
| --- | --- |
| **1. Accounts and administration** | Login, sessions, unlimited restaurants and suppliers, roles (owner, chef, cashier, delivery, supplier, client, tech admin) and permissions, action history, restaurant settings, rate limiting |
| **2. Stock and ingredients** | Ingredients, categories, lots with expiry dates, stock movements, inventories, low-stock alerts, scans |
| **3. Production and recipes** | Recipes with cost, production runs that consume stock, dish photos and 3D models |
| **4. Orders and customers** | Dine-in, takeaway and delivery orders, kitchen screen, waiting list and tables, reservations, QR pickup codes, online payments (Konnect, Paymee, demo mode), customer app |
| **5. Marketplace** | Supplier catalogues, supplier sign-up, purchases between restaurants and suppliers |
| **6. Finance** | Revenue and expenses, supplier payment calendar, taxes, forecasts, financial health, exports |
| **Staff** | Team, shifts, clock-in and clock-out, leave requests, notifications, anomalies |
| **Traceability** | RestoStock Trace (see above) |

The app works on phones too: it installs as a **PWA** with an offline page, and as a native **Android app** (`tn.restostock.app`) built with **Capacitor**, with **Firebase** push notifications.

---

## 🛠️ Tech stack

| Part | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PWA |
| Mobile | Capacitor 7 (Android), Firebase Cloud Messaging |
| Backend | Next.js 16 route handlers, Mongoose, class-validator, bcrypt, Nodemailer |
| Database | MongoDB 7 **replica set** (needed for transactions) |
| Blockchain | Solidity 0.8.21, Truffle, Ganache, ethers.js, MetaMask |
| AI | NVIDIA NIM, Google Gemini, Stability AI / Tripo / V2Fun, OCR |
| Payments | Konnect, Paymee, demo mode |

```text
Browser / phone (PWA, Android)
        │  one address: http://localhost:3000
        ▼
frontend  (Next.js, port 3000) ── /api/* is forwarded ──► backend (Next.js API, port 4200)
                                                              │
                         ┌────────────────────────────────────┼─────────────────────┐
                         ▼                                    ▼                     ▼
                 MongoDB (replica set)              Ganache blockchain        AI and payment APIs
                                                   (LotTraceability)
```

---

## 🚀 Run it locally

**Requirements:** Node.js 20.9+, MongoDB 7+ running as a replica set, and Chrome with MetaMask for the blockchain part.

### 1. MongoDB (replica set)

```bash
brew services start mongodb-community
mongosh --eval 'rs.initiate({_id:"rs0", members:[{_id:0, host:"127.0.0.1:27017"}]})'   # first time only
```

### 2. Backend

```bash
cd backend
cp .env.example .env      # set SEED_PASSWORD; AI and payment keys are optional
npm install
npm run seed:all          # demo restaurants, suppliers, stock, orders
npm run dev               # http://localhost:4200
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev               # open http://localhost:3000
```

### 4. Blockchain (optional)

```bash
cd backend/blockchain
npm install
npm run ganache           # terminal 1: local Ethereum chain on port 8545
npm test                  # 8 contract tests
npm run deploy            # deploys the contract and writes trace-deployment.json for both apps
```

Then add the network `http://127.0.0.1:8545` (chain ID 1337) in MetaMask and import two Ganache test accounts: one for the supplier, one for the restaurant.

### 5. Finance prototype (optional)

```bash
cd finance
npm install
npm run dev
```

### Tests

```bash
cd backend  && npm test
cd frontend && npm test
```

More guides: [`frontend/README.md`](frontend/README.md) (detailed setup, in French), [`frontend/INTEGRATION.md`](frontend/INTEGRATION.md) (how modules plug in), [`frontend/ANDROID.md`](frontend/ANDROID.md) (Android build).

---

## 👥 Team

University project built by a team of 6 at ESPRIT, one module each. Contributors include Youssef Hammami, Mahdi Nattour, Rayhana Briki, Mohamed Chamseddine Bejaoui and Med Amine Kasdaoui.
