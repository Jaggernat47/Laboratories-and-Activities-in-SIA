# Grand Horizon Hotel Management System — Lab Activity 5

A local integration lab for SIA 101. It models three separate MySQL databases:

- **PMS** — hotels, rooms, guests, reservations, and room folios.
- **POS** — independent food, beverage, and service charges.
- **MDM** — ETL-generated guest records and a synchronization audit log.

The Express application integrates the databases through REST endpoints, fuzzy guest-name matching, Socket.IO live events, transactional reservation changes, an idempotent POS endpoint, an ETL pipeline, and a cross-database checkout query.

## Requirements

- Node.js 18 or newer and npm.
- MySQL Server 8.0 or newer, running locally and accepting connections.
- A MySQL account allowed to create databases and tables. For the supplied defaults, use `root`.
- A browser. Chart.js is loaded from jsDelivr, so an internet connection is needed for the dashboard charts.

> **Important:** `sql/setup.sql` drops and recreates only `pms_db`, `pos_db`, and `mdm_db`. It permanently removes existing databases with those names. Back up anything important first, and do not run the script against another project's databases.

## First-time setup (Windows)

1. Start your MySQL Server service (for example, **MySQL80** or **MySQL90**).
2. Open PowerShell or the VS Code terminal and move into this project:

   ```powershell
   cd "C:\Users\Jaggernat\OneDrive\Documents\My Web Sites\all laboratory in SIA\LAB5"
   ```

3. Install the Node dependencies:

   ```powershell
   npm install
   ```

4. Create the three lab databases. **MySQL Workbench (recommended):** open `sql\setup.sql`, connect to the local server, and execute the full script. Alternatively, if the MySQL command-line client is installed and on `PATH`, run:

   ```powershell
   cmd /c "mysql -u root -p < sql\setup.sql"
   ```

   Enter the MySQL password when prompted. If `mysql` is not recognized, use Workbench/DBeaver or add the MySQL `bin` directory to PATH; the Node application itself does not need the CLI.

5. Create the environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

   Open `.env` and set `DB_PASS` to your MySQL password. The default connection is `127.0.0.1:3306`, user `root`. Keep `.env` private; it is excluded by `.gitignore`.

6. Start the app:

   ```powershell
   npm start
   ```

   Wait for `Grand Horizon Hotel Management System running at http://localhost:3000`, then open **http://localhost:3000** in your browser. Keep the terminal open while using the app; press **Ctrl+C** to stop it.

## Run it again later

Start MySQL, open a terminal in the LAB5 folder, and run:

```powershell
npm start
```

Then visit http://localhost:3000. Do not execute `setup.sql` again unless you intend to reset and reseed the three databases.

## Verify the setup

- The dashboard should show two hotels, 20 rooms, and activity cards/charts.
- Bookings should contain 15 seed reservations.
- Rooms should show 20 color-coded cards.
- The POS view should list five checked-in guests.
- MDM starts empty. Select **MDM Hub → Run ETL** to create 20 golden records.
- **Advanced Labs** contains the safe/unsafe concurrent folio tests and a virtualized receipt query.
- **Sync Log** persists events in `mdm_db.sync_events` and also updates live over Socket.IO.
- Health endpoint: `http://localhost:3000/api/health` (reports database connectivity).

Run the built-in JavaScript syntax checks from the project folder:

```powershell
npm run check
```

Run the focused name-matching tests:

```powershell
npm test
```

## Lab tasks in the application

1. Use the Dashboard, Bookings, Rooms, POS Terminal, MDM Hub, Advanced Labs, and Sync Log for the guided tasks.
2. For a new reservation, select a hotel and room, dates, and guest. Check-in/out and cancel actions update the reservation and room together.
3. To run a POS charge, enter a checked-in guest name and a positive amount. A name that cannot be reconciled is retained in the POS database and shown as a failed sync.
4. In MDM, run ETL; its result lists guest count, orphan count, and the specific orphan transactions. Re-running ETL updates existing records rather than duplicating them.
5. Run `sql\investigation.sql` in your MySQL client to examine the seeded data-quality issues. The queries are read-only.
6. Use Advanced Labs to compare the deliberately unsafe read/modify/write with an atomic SQL increment. Run ETL first before generating a checkout receipt.
7. The reset button removes dynamically created POS rows, resets active folios, clears MDM records and event history, and preserves the 25 seeded POS transactions, 20 guests, and 15 reservations.

## API checks / Postman Task 11

The server listens on port 3000 by default. For each charge request use `POST http://localhost:3000/api/pos/charge`, select **Body → raw → JSON**, and provide a distinct idempotency key if you want each charge to be a new operation:

```json
{
  "customer_name": "ROBERT SMITH",
  "amount": 80,
  "idempotency_key": "postman-robert-smith-001"
}
```

Matching is case-insensitive and accent-insensitive. Similarity percentages are calculated by the installed `string-similarity` package and may differ from the worksheet's illustrative percentages; for example, the provided package scores `Micheal Scott` vs. `Michael Scott` at about 73%, not 92%. The match still clears the lab's 55% live-charge threshold.

Suggested Task 11 checks:

- Charge 1: `ROBERT SMITH`, amount `80`
- Charge 2: `MICHAEL SCOTT`, amount `120`
- Charge 3: `Micheal Scott`, amount `95`
- Review events: `GET http://localhost:3000/api/sync/log?limit=20`
- Verify folios: `GET http://localhost:3000/api/pms/data`
- Export/save the Postman collection and responses as required by your worksheet.

For a deliberate retry test, send the same request twice with the **same** idempotency key. The second response indicates it was ignored. Use a new key for a separate charge.

## Troubleshooting

- **Server says it cannot connect to MySQL:** confirm the MySQL service is running, `.env` credentials/port are correct, and all three databases exist. Check `http://localhost:3000/api/health` after starting.
- **`mysql` command not found:** use Workbench to run `sql\setup.sql`; the command-line client is optional.
- **Address already in use:** stop the other service using port 3000 or set a different `PORT` in `.env`, then use that port in the browser.
- **Charts are blank but the app works:** allow access to `cdn.jsdelivr.net`, then refresh the page.
- **Forgot to start the server:** navigate to the LAB5 folder and run `npm start`.

## Project layout

```text
LAB5/
  config/db.js
  public/index.html
  public/style.css
  public/app.js
  sql/setup.sql
  sql/investigation.sql
  .env.example
  server.js
  package.json
  README.md
```
