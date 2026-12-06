from datetime import datetime, timezone

providers = {"aws", "azure", "gcp"}

def build_cluster_spec(name : str, provider : str, region : str) -> dict:
    pass

if __name__ == "__main__":
    print(build_cluster_spec("eks-prod-01", "AWS", "us-east-1"))