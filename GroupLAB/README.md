# ThreadSync Hybrid Cloud Apparel Retail Lab

This workspace contains the implementation for the SIA 101 ThreadSync laboratory.

## Projects

- `threadsync-infrastructure`: Docker PostgreSQL configuration and cloud/local SQL scripts
- `cloud-api`: Express API for Neon, Cloudinary, checkout, inventory, product management, and cloud sync
- `local-api`: Express API and sync engine for the local PostgreSQL database
- `online-store`: React/Vite customer store and admin interface
- `local-pos`: React/Vite local point-of-sale interface

## Local setup

1. Start Docker Desktop.
2. Copy `local-api/.env.example` to `local-api/.env`.
3. Start PostgreSQL:
   - `cd threadsync-infrastructure`
   - `docker-compose up -d`
   - `docker exec -i local-pos-db psql -U admin -d threadsync_local < init-local.sql`
4. Start local API:
   - `cd local-api`
   - `npm start`
5. Start local POS:
   - `cd local-pos`
   - copy `.env.example` to `.env`
   - `npm run dev`

## Cloud setup

1. Create the Neon database and run `threadsync-infrastructure/init-cloud.sql`.
2. Copy `cloud-api/.env.example` to `cloud-api/.env` and replace placeholders.
3. Run `cd cloud-api && npm start`.
4. Deploy `cloud-api` to Render.
5. Copy `online-store/.env.example` to `online-store/.env` and set `VITE_API_URL` to the Render URL.
6. Run `cd online-store && npm run dev`, or deploy it to Vercel.

Set `CLOUD_URL` in `local-api/.env` to the deployed Render URL.

## Validation

Run `npm run check` in both API folders and `npm run build` in both Vite folders. Never commit `.env` files.
