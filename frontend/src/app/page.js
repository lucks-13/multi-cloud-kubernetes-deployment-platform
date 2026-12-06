"use client";
import { useEffect, useState } from "react";
const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export default function Dashboard() {
  const [clusters, setClusters] = useState([]);
  const [deployments, setDeployments] = useState([]);
  const [metrics, setMetrics] = useState([]);
  const [error, setError] = useState("");
  const [cName, setCName] = useState("");
  const [provider, setProvider] = useState("aws");
  const [region, setRegion] = useState("us-east-1");
  const [clusterId, setClusterId] = useState("");
  const [appName, setAppName] = useState("");
  const [repoUrl, setReportUrl] = useState("https://github.com/argoproj/argocd-example-apps");
  const [replicas, setReplicas] = useState(2);

  const fetchAll = async () => {
    try {
      const [cRes, dRes, mRes] = await Promise.all([
        fetch(`${API}/api/clusters`),
        fetch(`${API}/api/deployments`),
        fetch(`${API}/api/metrics`)
      ]);
      if (cRes.ok) {
        const cData = await cRes.json();
        setClusters(cData);
        setClusterId((prev) => (!prev && cData.length > 0 ? String(cData[0].id) : prev));
      }
      if (dRes.ok) setDeployments(await dRes.json());
      if (mRes.ok) setMetrics(await mRes.json());
      setError("");
    } catch {
      setError("Backend unreachable. Ensure FastAPI server is running.");
    }
  };
  useEffect(() => {
    fetchAll();
    const timer = setInterval(fetchAll, 3000);
    return () => clearInterval(timer);
  }, []);
  const handleCreateCluster = async (e) => {
    e.preventDefault();
    setError("");
    const res = await fetch(`${API}/api/clusters`, {
      method : "POST",
      headers : { "Content-Type" : "application/json" },
      body : JSON.stringify({ name : cName, provider, region })
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Failed to provision cluster");
      return;
    }
    setCName("");
    fetchAll();
  };
  const handleDeleteCluster = async (id) => {
    await fetch(`${API}/api/clusters/${id}`, { method : "DELETE" });
    fetchAll();
  };
  const handleDeploy = async (e) => {
    e.preventDefault();
    setError("");
    const res = await fetch(`${API}/api/deployments`, {
      method : "POST",
      headers : { "Content-Type" : "application/json" },
      body : JSON.stringify({
        cluster_id : Number(clusterId),
        app_name : appName,
        repo_url : repoUrl,
        replicas : Number(replicas)
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Failed to trigger gitops sync");
      return;
    }
    setAppName("");
    fetchAll();
  };
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="border-b border-slate-800 pb-4 flex flex-col md:flex-row md:justify-between md:items-center gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Muti Cloud Kubernetes Deployments Platform
            </h1>
          </div>
        </header>
      </div>
    </main>
  )
}