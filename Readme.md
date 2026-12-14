# Multi Cloud Kubernetes Deployment Platform

Hello everyone! This is my new project built to provision, manage and monitor AWS EKS, Azure AKS, GCP GKE clusters alongside ArgoCD Gitops workloads. all at one place

# What my project does

its a multi tenant kubernetes control plane with gitops deployment dashboard that lets a team to provision and scale clusters across AWS, Azure and GCP it also generate Terraform HCL configurations, estimate monthly cluster costs, deploy application via ArgoCD with revision sync/rollback, you can also inspect Helm values.yaml and pod logs also monitor live cpu / memory metrics and prometheus SLA alerts.

# How to run this online

1. Open the deployed frontend URL (or use **Sandbox** / **API Key (BYOK)** mode directly in the browser without backend login).
2. To run your own hosted backend, deploy `backend/` on Render / Railway / Fly.io and `frontend/` on Vercel with `NEXT_PUBLIC_API_URL` pointing to your backend URL.

- **Live Dashboard :** https://multi-cloud-kubernetes-deployment-p.vercel.app
- **Live Backend API & Swagger Docs :** https://k8s-platform-api.onrender.com/docs

```env
DATABASE_URL=postgresql://user:password@host:5432/k8s_platform
JWT_SECRET=your-secret-key
SUPER_ADMIN_USERNAME=admin
SUPER_ADMIN_PASSWORD=your-strong-password
CORS_ORIGINS=https://multi-cloud-kubernetes-deployment-p.vercel.app
EXECUTION_MODE=simulation
```
# Demo Image
![alt text](frontend/src/app/image.png)

for backend connect postgresql via DATABASE_URL and set JWT_SECRET, SUPER_ADMIN_USERNAME and SUPER_ADMIN_PASSWORD in env

# To run this project locally

```
git clone https://github.com/lucks-13/multi-cloud-kubernetes-deployment-platform.git
cd multi-cloud-kubernetes-deployment-platform
```
## To run a fullstack using Docker

```
docker-compose up --build
```
Services started:

* Frontend UI: `http://localhost:3000`
* FastAPI Backend & Docs: `http://localhost:8000` (`http://localhost:8000/docs`)
* Prometheus: `http://localhost:9090`
* Grafana: `http://localhost:3001` (login: `admin` / `admin`)


## Run the Backend

on a new terminal 
```
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Run the frontend

on a new terminal
```
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Run Tests

```bash
cd backend
python -m pytest -v

```

# Key features and Endpoints

## Authentication and 3 role RBAC hierarchy

```
POST   /api/auth/login
GET    /api/super-admin/admins
POST   /api/super-admin/admins
DELETE /api/super-admin/admins/{admin_id}
GET    /api/admin/children
POST   /api/admin/children
DELETE /api/admin/children/{child_id}
```

it issues JWT tokens and enforces strict tenant isolation across super admins, org admins and child users.

## Multi cloud cluster lifecycle and terraform HCL

```
GET    /api/clusters
POST   /api/clusters
PATCH  /api/clusters/{cluster_id}/scale
GET    /api/clusters/{cluster_id}/terraform
DELETE /api/clusters/{cluster_id}
```

it supports aws, azure and gcp providers, dynamic node scaling (1 - 10 nodes), monthly cost estimation and terraform hcl generation.

## ArgoCD Gitops workloads, Helm and Pod logs

```
GET    /api/deployments
POST   /api/deployments
POST   /api/deployments/{dep_id}/sync
POST   /api/deployments/{dep_id}/rollback
GET    /api/deployments/{dep_id}/helm
GET    /api/deployments/{dep_id}/logs
DELETE /api/deployments/{dep_id}
```

## Stateless Public Byok endpoints

```
POST   /api/public/clusters
POST   /api/public/clusters/inspect
POST   /api/public/deployments
POST   /api/public/deployments/artifacts
POST   /api/public/telemetry
```

it requires X-User-API-Key header ( minimum 8 characters ) to run stateless provisioning and telemetry without storing user data on the server.

## Observability, Audit Logs and Health

```
GET    /
GET    /metrics
GET    /api/metrics
GET    /api/alerts
GET    /api/logs
```

`/metrics` exposes prometheus scrape metrics, real time cpu / memory utilization, automated SLA alerts and audit logs.

# What I have learned.

* Designing a multi tenant control plane with a 3 role based access control and JWT authentication in FastAPI.
* Modelling multi cloud kubernetes specifications ( AWS EKS, Azure AKS, GCP GKE ) with terraform HCL generation and monthly cost estimation.
* Building Gitops deployment workflows with revision tracking, rollback validation, Helm value templating and asynchronous background tasks via celery and redis.
* exposing prometheus metrics and building a modular next.js + zustand frontend supporting authentication, sandbox and stateless byok modes.

# Ai Disclosure

I used chatgpt alot as my learning assistence to understand multi cloud kubernetes architecture, FastAPI RBAC patterns, next.js stat emanagement etc.

Boilerplate configuration files such as Dockerfile, docker-compose.yml, github actions ci workflows, prometheus config and ui ux styling were ai generated.