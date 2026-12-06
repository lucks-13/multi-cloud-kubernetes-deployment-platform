from datetime import datetime, timezone

providers = {"aws", "azure", "gcp"}

def build_cluster_spec(n : str, p : str, r : str) -> dict:
    c_p = p.strip().lower()
    if c_p not in providers:
        raise ValueError(f"Unsupported provider : {p}")
    c_n = n.strip()
    c_r = r.strip()
    if not c_n or not c_r:
        raise ValueError("Name and region are required")
    return {
        "name" : c_n,
        "provider" : c_p,
        "region" : 
        "status" : "PROVISIONING",
        "nodes" : 2,
        "created_at" : datetime.now(timezone.utc).isoformat(),
    }

if __name__ == "__main__":
    print(build_cluster_spec("eks-prod-01", "AWS", "us-east-1"))