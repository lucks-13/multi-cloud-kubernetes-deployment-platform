export const initial_sandbox_state = {
    clusters : [
        {
            id : 101,
            name : "eks-sandbox-prod",
            provider : "aws",
            region : "us-east-1",
            status : "ACTIVE",
            nodes : 3,
            created_by : "sandbox-visitor",
            monthly_cost : 164.11
        },
        {
            id : 102,
            name : "gke-sandbox-analytics",
            provider : "gcp",
            region : "us-central1",
            status : "ACTIVE",
            nodes : 2,
            created_by : "sandbox-visitor",
            monthly_cost : 121.9
        },
    ],
    deployments : [
        {
            id : 201,
            cluster_id : 101,
            app_name : "checkout-service",
            repo_url : "https://github.com/argoproj/argocd-example-apps",
            replicas : 3,
            revision : 2,
            sync_status : ""
        }
    ]
}