from datetime import datetime, timezone

providers = {"aws", "azure", "gcp"}

def build_cluster_spec(n : str, p : str, r : str) -> dict:
    c_p = p.strip().lower()
    if c_p not in providers:
        raise ValueError(f"Unsupported provider : {p}")
    c_n = n.strip()
    c_r = r.strip()
    if not c_n or c_r:
        raise ValueError("Name and region ara")

if __name__ == "__main__":
    print(build_cluster_spec("eks-prod-01", "AWS", "us-east-1"))