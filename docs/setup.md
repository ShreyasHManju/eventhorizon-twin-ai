# Installation & Setup Guide (Windows)

## Prerequisites
- Python 3.11+ (tested on Python 3.13.14)
- Node.js 20+ & npm (tested on Node v24.18.1, npm 11.16.0)
- Optional: PostgreSQL 15+ with PostGIS 3+ (defaults to SQLite local fallback if not installed)

## 1. Backend Setup
```powershell
cd "eventhorizon-twin-ai\backend"
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.eventhorizon.train
```

## 2. Frontend Setup (including Cesium ion)
```powershell
cd "eventhorizon-twin-ai\frontend"
Copy-Item .env.example .env.local
# Edit .env.local and paste your Cesium ion token:
# VITE_CESIUM_ION_TOKEN=your_token_here
npm install
npm run build
```
*(If `VITE_CESIUM_ION_TOKEN` is left empty or invalid, the 3D map displays a clear warning notice and keeps a fallback 3D globe + local OSM 3D buildings active. Never commit `.env.local` to GitHub.)*

## 3. Running Locally (Windows PowerShell)
Start the **Backend** (Terminal 1):
```powershell
cd "eventhorizon-twin-ai\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Start the **Frontend** (Terminal 2):
```powershell
cd "eventhorizon-twin-ai\frontend"
npm run dev
```
Open `http://127.0.0.1:5173` in your browser.

## 4. Stopping Servers (Windows)
Press `Ctrl + C` in each terminal, or stop processes by port:
```powershell
Get-NetTCPConnection -LocalPort 8000,5173 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## 5. Optional PostgreSQL + PostGIS Setup
1. Create database `eventhorizon_twin` and run `backend/app/database/postgis_schema.sql`.
2. Update `DATABASE_URL=postgresql+psycopg2://postgres:postgres@localhost:5432/eventhorizon_twin` in `backend/.env`.
*(Difference: SQLite runs locally without spatial `GEOMETRY` columns/GIST indexes, storing bounding boxes/coordinates as numeric/JSON fields via SQLAlchemy ORM; PostgreSQL + PostGIS adds native spatial indexing and `GEOMETRY` columns.)*
