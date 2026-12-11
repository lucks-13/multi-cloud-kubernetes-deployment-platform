# Multi Cloud Kubernetes Deployment Platform

Hello everyone! This is my new project built to provision, manage and monitor AWS EKS, Azure AKS, GCP GKE clusters alongside ArgoCD Gitops workloads. all at one place

# What my project does

its a multi tenant kubernetes control plane with gitops deployment dashboard that lets a team to provision and scale clusters across AWS, Azure and GCP it also generate Terraform HCL configurations, estimate monthly cluster costs, deploy application via ArgoCD with revision sync/rollback, you can also inspect Helm values.yaml and pod logs also monitor live cpu / memory metrics and prometheus SLA alerts.

# How to run this online

```

```
for backend connect postgresql via DATABASE_URL and set JWT_SECRET, SUPER_ADMIN_USERNAME and SUPER_ADMIN_PASSWORD in env 

# To run this project locally

```
git clone https://github.com/lucks-13/multi-cloud-kubernetes-deployment-platform.git
cd multi-cloud-kubernetes-deployment-platform
```
## Run the Backend

```
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Run the 