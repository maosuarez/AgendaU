# Deployment and Configuration

> Operational runbook. For architecture and system behavior, see
> [AGENTS.md](../AGENTS.md) and [`openspec/specs/`](../openspec/specs/).

## Local Development

### Prerequisites

- **Docker 20+** and **Docker Compose 2+** installed
- **Git** configured
- (Optional) **Node.js 18+** and **Python 3.11+** if running services without Docker

### Starting with Docker (Recommended)

```bash
# Development: hot-reload, SQLite in-memory, no external dependencies
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Available URLs:
# Frontend: http://localhost:3000
# Backend API: http://localhost:8000
# Interactive API Docs: http://localhost:8000/docs
```

**What it does**:
- Next.js frontend on port 3000 (with hot-reload)
- FastAPI backend on port 8000 (with automatic reload)
- SQLite in-memory DB (cleared on shutdown)
- Mounted volumes (code changes reflect immediately)

### Starting without Docker (Optional)

#### Frontend

```bash
cd frontend
npm install
npm run dev
# Available at http://localhost:3000
```

#### Backend

```bash
cd backend
pip install -r requirements.txt
export DB_ENGINE=sqlite  # On Windows: set DB_ENGINE=sqlite
export ENV=local
uvicorn app.main:app --reload
# Available at http://localhost:8000
```

### Environment Variables (Development)

Create `.env` at root or in each service:

**Frontend** (`.env.local`):
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

**Backend** (`.env`):
```
ENV=local
DB_ENGINE=sqlite
SECRET_KEY=dev-secret-key-change-in-production
ALGORITHM=HS256
FRONTEND_URL=http://localhost:3000
```

---

## Testing

### Backend

```bash
cd backend

# All tests with coverage
pytest -vv --cov=app

# A specific file
pytest tests/test_schedule.py -vv

# A specific test
pytest tests/test_schedule.py::test_generate_no_conflict -vv
```

**Important note**: `tests/test_database.py` must be imported first in any test. It configures `ENV=test` and injects in-memory SQLite for `get_db()`.

```python
# In conftest.py or at top of test_*.py
from tests.test_database import TestingSessionLocal  # IMPORT FIRST
from app.database import get_db
from fastapi.testclient import TestClient

app.dependency_overrides[get_db] = lambda: TestingSessionLocal()
```

---

## Production

### Production Stack

```bash
# All external dependencies (MySQL + optimized frontend)
docker compose up --build
```

**What it includes**:
- Next.js frontend (optimized build, without hot-reload)
- FastAPI backend (Uvicorn multiworker)
- MySQL 8.0 (persistent DB)

### Production Environment Variables

**Backend** (Azure App Service env vars):
```
ENV=production
DB_ENGINE=mysql
DB_USER=<azure-user>
DB_PASS=<azure-password>
DB_HOST=<mysql-host>.mysql.database.azure.com
DB_PORT=3306
DB_NAME=schedule_db
SECRET_KEY=<generate-strong-random-key>
ALGORITHM=HS256
FRONTEND_URL=https://yourdomain.com
```

**Frontend** (build-time env vars):
```
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

**SSL Note**: The backend in Docker already includes the Baltimore Cyber Trust certificate (`/app/certs/BaltimoreCyberTrustRoot.crt.pem`). The MySQL URL is automatically constructed with `ssl_ca=...`.

### Deployment to Azure App Service

#### 1. Prepare Docker Image

```bash
# Local build
docker build -t creacion-horarios-frontend frontend/
docker build -t creacion-horarios-backend backend/

# Push to Azure Container Registry (ACR)
az acr build --registry <registry-name> --image creacion-horarios-frontend:latest frontend/
az acr build --registry <registry-name> --image creacion-horarios-backend:latest backend/
```

#### 2. Create App Service

```bash
# Frontend
az appservice plan create --name plan-frontend --sku B2 --is-linux
az webapp create --resource-group mygroup --plan plan-frontend --name myapp-frontend

# Backend
az appservice plan create --name plan-backend --sku B2 --is-linux
az webapp create --resource-group mygroup --plan plan-backend --name myapp-backend
```

#### 3. Configure Environment Variables

```bash
# Backend
az webapp config appsettings set --resource-group mygroup --name myapp-backend   --settings ENV=production DB_ENGINE=mysql DB_USER=... SECRET_KEY=...
```

#### 4. Deploy Container

```bash
az webapp config container set --resource-group mygroup --name myapp-backend   --docker-custom-image-name creacion-horarios-backend:latest   --docker-registry-server-url https://<registry>.azurecr.io
```

---

## Deployment Alternatives

### Vercel (Frontend Only)

```bash
# Connect GitHub repository
# Vercel automatically detects Next.js
# Automatic deploy on push to main
```

**Advantages**: Free tier, automatic HTTPS, global CDN.

### AWS ECS (Containers)

```bash
# Build and push to ECR
aws ecr create-repository --repository-name creacion-horarios
docker tag creacion-horarios-backend:latest <account>.dkr.ecr.<region>.amazonaws.com/creacion-horarios:latest
docker push <account>.dkr.ecr.<region>.amazonaws.com/creacion-horarios:latest

# Create ECS cluster and task definition
# Configure RDS (managed MySQL)
```

### Google Cloud Run

```bash
# Build and deploy
gcloud builds submit --tag gcr.io/myproject/creacion-horarios
gcloud run deploy creacion-horarios --image gcr.io/myproject/creacion-horarios
```

---

## Database

### SQLite (Development)

```bash
# File is created at ./data/dev.db
# Cleaned on each restart if using `ENV=test`
```

**Backup/Restore**:
```bash
# Backup
cp ./data/dev.db ./data/dev.db.backup

# Restore
cp ./data/dev.db.backup ./data/dev.db
```

### MySQL (Production)

#### Create Initial DB

```bash
# In MySQL development container
docker exec creacion-horarios-mysql mysql -uroot -ppassword << EOF
CREATE DATABASE IF NOT EXISTS schedule_db CHARACTER SET utf8mb4;
EOF
```

#### Migrations (Manual)

Currently without Alembic. Steps if schema changes are needed:

1. **Backup**: `mysqldump -u root -p schedule_db > backup.sql`
2. **Alter models**: Modify `app/models/*.py`
3. **Manual script**: Create `migrations/001_add_column.sql`
4. **Execute**: `mysql schedule_db < migrations/001_add_column.sql`
5. **Verify**: Test in dev first

#### Monitoring

```bash
# Connect to DB
mysql -h <host> -u <user> -p schedule_db

# Useful queries
SHOW TABLES;
SELECT COUNT(*) FROM profiles;
SELECT COUNT(*) FROM courses;
SHOW PROCESSLIST;  # View active connections
```

---

## SSL Certificates

### Development

Not needed. Local HTTP is sufficient.

### Production (Azure)

The Baltimore Cyber Trust certificate is already included in the Docker image at `/app/certs/BaltimoreCyberTrustRoot.crt.pem`.

**If renewal is needed**:
```bash
# Download updated cert from Azure
curl https://cacerts.digicert.com/BaltimoreCyberTrustRoot.crt.pem   -o BaltimoreCyberTrustRoot.crt.pem

# Copy to Docker
COPY BaltimoreCyberTrustRoot.crt.pem /app/certs/

# Rebuild and redeploy
```

---

## Monitoring and Logging

### Development

Direct console logs:
```bash
docker compose logs -f backend
docker compose logs -f frontend
```

### Production (Azure)

```bash
# View App Service logs
az webapp log tail --resource-group mygroup --name myapp-backend

# Configure Application Insights
az monitor app-insights component create --app myapp --location <region>
```

---

## Scaling

### Horizontal (Multiple Instances)

**Azure App Service**:
```bash
az appservice plan update --name plan-backend --sku S1  # Scale SKU
az webapp update --name myapp-backend --plan plan-backend  # Assign new plan
```

**Considerations**:
- Backend is stateless (JWT on client) → Scales well
- Frontend is stateless (SSG) → Scales well
- MySQL: Use Azure Database for MySQL (managed, auto-backup)

### Vertical (Higher Capacity)

Increase CPU/RAM in App Service SKU (B2 → S1 → S2, etc.).

---

## Troubleshooting

### Frontend cannot find Backend

**Symptom**: Browser console errors "CORS" or "Failed to fetch"

**Cause**: Incorrect `NEXT_PUBLIC_API_URL`

**Solution**:
- Local: `NEXT_PUBLIC_API_URL=http://localhost:8000`
- Production: `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`
- Verify in `next build` output or browser Network tab

### Backend does not connect to MySQL

**Symptom**: `[MYSQL] Connection refused` or `ssl: CERTIFICATE_VERIFY_FAILED`

**Cause**: Incorrect credentials or SSL certificate

**Solution**:
```bash
# Test connection
mysql -h <host> -u <user> -p <database>

# Check in logs
docker logs creacion-horarios-backend
```

### Tests fail with "database locked"

**Symptom**: `sqlite3.OperationalError: database is locked`

**Cause**: Multiple processes accessing SQLite simultaneously

**Solution**:
```bash
# Use in-memory in tests (already configured in conftest.py)
# or increase timeout:
pytest --timeout=10
```

---

## Checklists

### Before Deploying to Production

- [ ] All environment variables configured
- [ ] Strong secret key (`SECRET_KEY` with 32+ random characters)
- [ ] MySQL DB created and accessible
- [ ] Valid SSL certificate
- [ ] Correct CORS origin (`FRONTEND_URL`)
- [ ] Tests pass: `pytest -vv --cov=app`
- [ ] Frontend build without warnings: `npm run build`
- [ ] Docker images built and tested

### After Deploying

- [ ] URLs accessible without CORS errors
- [ ] Login works: register user, obtain token
- [ ] Schedule generation works without errors
- [ ] Excel download works
- [ ] Real-time logs monitored
- [ ] Automated DB backup confirmed
