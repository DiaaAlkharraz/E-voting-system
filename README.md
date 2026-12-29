# ULFG E-Voting System

A student council e-voting web app built for 5 academic years (Years 1–5). Each student signs in, votes for 1 candidate from their own year, and the top 2 candidates per year win (10 winners total).

It uses Solidity, Hardhat, Merkle trees, RSA-2048 blind signatures, commit-reveal hashing, Node.js/Express, and React.

## Requirements

- **With Docker (easiest):** Docker Desktop
- **Without Docker:** Node.js (v18 or newer) and npm

## Run with Docker

1. Open **Docker Desktop** and make sure it is running.
2. Open a terminal inside the project folder and run:
   ```bash
   docker compose up --build
   ```
3. Wait until the containers finish starting, then open your browser and go to:
   **http://localhost:5173/**

To stop the app, press `Ctrl + C` (or run `docker compose down`).

## Quick Start (Windows PowerShell, without Docker)

From the project root folder, run:

```powershell
.\start-demo.ps1
```

That script will generate the dataset (if missing), compile and deploy the smart contract on a local Hardhat node, start the backend server on port `3001`, and start the frontend on port `5173`.

Once it finishes, open:
http://localhost:5173

## Manual Setup

If you prefer running the steps yourself in separate terminals:

1. **Install dependencies** (only needed once):
   ```powershell
   npm install
   cd frontend
   npm install
   cd ..
   ```

2. **Generate the virtual student list, candidates, Merkle roots, and RSA keys:**
   ```powershell
   node scripts/generate-data.js
   ```

3. **Start the local Hardhat blockchain** (Terminal 1):
   ```powershell
   npx hardhat node
   ```

4. **Deploy the smart contract** (Terminal 2):
   ```powershell
   npx hardhat run scripts/deploy.js --network localhost
   ```

5. **Start the backend server** (Terminal 2):
   ```powershell
   node server/authority.js
   ```

6. **Start the frontend** (Terminal 3):
   ```powershell
   cd frontend
   npm run dev
   ```

Then open http://localhost:5173.

## How to Use It

- **As a student:**
  - Click **Vote**, pick your academic year and name, and enter your **first name** as the password (case-insensitive).
  - Register during the **Registration** phase (1-hour timer).
  - Vote for 1 candidate from your year during the **Commit** phase (1-hour timer).
  - Confirm your ballot during the **Reveal** phase.
  - Check **Results** once the **Tally** phase starts.

- **As an admin:**
  - Click **Admin** in the top-right corner.
  - Password: `admin`
  - From there you can monitor turnout, view the student roster and passwords, skip the 1-hour phase timers to move through phases, inspect the audit log, verify the tally, or reset the election.

## Running Tests

To run the automated smart contract tests:

```powershell
npx hardhat test
```

## Notes

- On Windows PowerShell, if `npm` or `npx` is blocked by execution policy, use `npm.cmd` and `npx.cmd`.
- The backend runs on `http://127.0.0.1:3001` and the local blockchain runs on `http://127.0.0.1:8545`.
- To deploy to Sepolia testnet instead of localhost, copy `.env.example` to `.env`, add your `SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY`, and run:
  ```powershell
  npx hardhat run scripts/deploy.js --network sepolia
  ```
