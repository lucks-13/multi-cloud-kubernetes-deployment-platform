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
            
            region : ""
        }
    ]
}