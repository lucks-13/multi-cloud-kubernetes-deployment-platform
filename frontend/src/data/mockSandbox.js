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
        }
    ],
    deployments : [
        {
            id : 201,
            cluster_id : 101,
            app_name : "checkout-service",
            repo_url : "https://github.com/argoproj/argocd-example-apps",
            replicas : 3,
            revision : 2,
            sync_status : "SYNCED"
        },
        {
            id : 202,
            cluster_id : 102,
            app_name : "telemetry-worker",
            repo_url : "https://github.com/argoproj/argocd-example-apps",
            replicas : 2,
            revision : 1,
            sync_status : "SYNCED"
        }
    ],
    logs : [
        {
            id : 301,
            actor : "sandbox-visitor",
            action : "GITOPS_SYNCED",
            target : "checkout-service (rev 2)",
            timestamp: "2026-01-01T10:05:00Z"
        },
        {
            id : 302,
            actor : "sandbox-visitor",
            action : "CLUSTER_ACTIVE",
            target : "eks-sandbox-prod [SANDBOX]",
            timestamp: "2026-01-01T10:00:00Z"
        }
    ]
};

export function estimateSandboxCost(provider, nodes) {
    const rates = {
        aws : [73.0, 30.37],
        azure : [0.0, 29.2],
        gcp : [73.0, 24.45]
    };
    const [cp, perNode] = rates[provider] || [73.0, 30.0];
    return Number((cp + perNode * nodes).toFixed(2));
}

export function buildSandboxHcl(cluster) {
        const map = {
        aws : ["aws_eks_cluster", "desired_size"],
        azure : ["azurerm_kubernetes_cluster", "node_count"],
        gcp : ["google_container_cluster", "initial_node_count"]
    };
    const [res, key] = map[cluster.provider] || ["aws_eks_cluster", "desired_size"];
    return `resource "${res}" "${cluster.name}" {\n  name = "${cluster.name}"\n  location = "${cluster.region}"\n  ${key} = ${cluster.nodes}\n}`;
}

export function buildSandboxHelm(dep) {
    return (`appName : ${dep.app_name}\n revision : ${dep.revision}\n replicaCount : ${dep.replicas}\n repository : ${dep.repo_url}\n service : \n type : ClusterIP\n port : 8080`);
}

export function buildSandboxLogs(dep) {
    const now = new Date().toISOString();
    const lines = [
        `${now} [INFO] [${dep.app_name}-pod-0] Starting service revision = ${dep.revision} replicas = ${dep.replicas}`
    ];
    for (let i = 0; i < dep.replicas; i += 1 ) {
        lines.push(
            `${now} [INFO] [${dep.app_name}-pod-${i}] Health check /health -> 200 ok ( latency = ${5 + i * 3}ms )`
        );
    }
    return lines;
}

export function computeSandboxTelemetry(clusters) {
    const active = clusters.filter((c) => c.status === "ACTIVE");
    const metrics = active.map((c) => ({
        cluster_name : c.name,
        cpu_percent : Number((24 + c.nodes * 6.5).toFixed(1)),
        memory_percent : Number((35 + c.nodes * 5.2).toFixed(1)),
        running_pods : c.nodes * 5,
        status : "HEALTHY"
    }));
    const now = new Date().toISOString();
    const alerts = [];
    for (const c of active) {
        if (c.nodes < 2) {
            alerts.push({severity : "WARNING", cluster : c.name, message : "Single node cluster lacks High Availability ( HA )", timestamp : now});
        }
    }
    return { metrics, alerts };
}