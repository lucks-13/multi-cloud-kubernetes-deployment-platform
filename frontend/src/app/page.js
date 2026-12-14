"use client";
import { useEffect, useState } from "react";
import { usePlatformStore } from "@/store/usePlatformStore";
import { buildSandboxHcl, buildSandboxHelm, buildSandboxLogs, computeSandboxTelemetry, estimateSandboxCost } from "@/data/mockSandbox";
import TelemetryCharts from "@/components/TelemetryCharts";

const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export default function Dashboard() {
  const {
    mode, token, username, role, byokKey, admins, children, clusters, deployments, metrics, logs, alerts, setAuth, enterSandbox, enterByok, clearSession, setTelemetry
  } = usePlatformStore();

  const [activeTab, setActiveTab] = useState("overview");
  const [entryMode, setEntryMode] = useState("login");
  const [composer, setComposer] = useState(null);
  const [authUser, setAuthUser] = useState("");
  const [authPass, setAuthPass] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [newAccountUser, setNewAccountUser] = useState("");
  const [newAccountPass, setNewAccountPass] = useState("");
  const [tfCode, setTfCode] = useState("");
  const [helmYaml, setHelmYaml] = useState("");
  const [podLogs, setPodLogs] = useState([]);
  const [error, setError] = useState("");
  const [cName, setCName] = useState("");
  const [provider, setProvider] = useState("aws");
  const [region, setRegion] = useState("us-east-1");
  const [clusterId, setClusterId] = useState("");
  const [appName, setAppName] = useState("");
  const [repoUrl, setRepoUrl] = useState("https://github.com/argoproj/argocd-example-apps");
  const [replicas, setReplicas] = useState(2);

  useEffect(() => {
    const savedToken = localStorage.getItem("k8s_token");
    const savedUser = localStorage.getItem("k8s_user");
    const savedRole = localStorage.getItem("k8s_role");
    if (savedToken && savedRole) {
      setAuth(savedToken, savedUser || "", savedRole);
      return;
    }
    const savedByok = localStorage.getItem("k8s_byok_key");
    if (savedByok) {
      let savedState = null;
      try {
        savedState = JSON.parse(localStorage.getItem("k8s_byok_state") || "null");
      } catch {
        savedState = null;
      }
      enterByok(savedByok, savedState);
    }
  }, [setAuth, enterByok]);

  const persistByokState = (nextClusters, nextDeployments, nextLogs) => {
    if (mode !== "byok") return;
    localStorage.setItem("k8s_byok_state", JSON.stringify({
      clusters : nextClusters,
      deployments : nextDeployments,
      logs : nextLogs,
    }));
  };

  const syncLocalState = (nextClusters, nextDeployments, nextLogs) => {
    const { metrics : nextMetrics, alerts : nextAlerts } = computeSandboxTelemetry(nextClusters);
    setTelemetry({
      clusters : nextClusters,
      deployments : nextDeployments,
      logs : nextLogs,
      metrics : nextMetrics,
      alerts : nextAlerts,
    });
    setClusterId((prev) =>
      nextClusters.some((c) => String(c.id) === prev)
        ? prev
        : nextClusters[0]
        ? String(nextClusters[0].id)
        : ""
    );
    persistByokState(nextClusters, nextDeployments, nextLogs);
  };

  const authHeaders = (t = token) => ({
    "Content-Type" : "application/json",
    Authorization : `Bearer ${t}`
  });

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch(`${API}/api/auth/login`, {
        method : "POST",
        headers : { "Content-Type" : "application/json" },
        body : JSON.stringify({ username : authUser, password : authPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Authentication failed.");
        return;
      }
      localStorage.removeItem("k8s_byok_key");
      localStorage.removeItem("k8s_byok_state");
      localStorage.setItem("k8s_token", data.token);
      localStorage.setItem("k8s_user", data.username);
      localStorage.setItem("k8s_role", data.role);
      setAuth(data.token, data.username, data.role);
      setAuthUser("");
      setAuthPass("");
    } catch {
      setError("Server unreachable. Verify the FastAPI backend is running.");
    }
  };

  const handleStartByok = (e) => {
    e.preventDefault();
    setError("");
    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 8) {
      setError("Please enter an API key with at least 8 characters.");
      return;
    }
    localStorage.setItem("k8s_byok_key", trimmed);
    let savedState = null;
    try {
      savedState = JSON.parse(localStorage.getItem("k8s_byok_state") || "null");
    } catch {
      savedState = null;
    }
    enterByok(trimmed, savedState);
    setApiKeyInput("");
  };

  const handleLogout = () => {
    localStorage.removeItem("k8s_token");
    localStorage.removeItem("k8s_user");
    localStorage.removeItem("k8s_role");
    localStorage.removeItem("k8s_byok_key");
    localStorage.removeItem("k8s_byok_state");
    setTfCode("");
    setHelmYaml("");
    setPodLogs([]);
    setComposer(null);
    setError("");
    clearSession();
  };

  const fetchAll = async () => {
    if (mode !== "auth" || !token) return;
    try {
      const headers = { Authorization : `Bearer ${token}` };
      const requests = [
        fetch(`${API}/api/clusters`, { headers }),
        fetch(`${API}/api/deployments`, { headers }),
        fetch(`${API}/api/metrics`, { headers }),
        fetch(`${API}/api/logs`, { headers }),
        fetch(`${API}/api/alerts`, { headers }),
      ];
      if (role === "super_admin") {
        requests.push(fetch(`${API}/api/super-admin/admins`, { headers }));
      } else if (role === "admin") {
        requests.push(fetch(`${API}/api/admin/children`, { headers }));
      }

      const [cRes, dRes, mRes, lRes, aRes, acctRes] = await Promise.all(requests);
      if (cRes.status === 401) {
        handleLogout();
        return;
      }
      const updates = {};
      if (cRes.ok) {
        const cData = await cRes.json();
        updates.clusters = cData;
        setClusterId((prev) => cData.some((c) => String(c.id) === prev) ? prev : cData[0] ? String(cData[0].id) : "");
      }
      if (dRes.ok) updates.deployments = await dRes.json();
      if (mRes.ok) updates.metrics = await mRes.json();
      if (lRes.ok) updates.logs = await lRes.json();
      if (aRes.ok) updates.alerts = await aRes.json();
      if (acctRes && acctRes.ok) {
        const acctData = await acctRes.json();
        if (role === "super_admin") updates.admins = acctData;
        if (role === "admin") updates.children = acctData;
      }
      setTelemetry(updates);
      setError("");
    } catch {
      setError("Connection to backend lost.");
    }
  };

  const fetchByokTelemetry = async (activeClusters = clusters) => {
    if (mode !== "byok") return;
    try {
      const res = await fetch(`${API}/api/public/telemetry`, {
        method : "POST",
        headers : { "Content-Type" : "application/json" },
        body : JSON.stringify({
          clusters : activeClusters.map((c) => ({
            name : c.name,
            provider : c.provider,
            region : c.region,
            nodes : c.nodes,
            status : c.status,
          })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setTelemetry({ metrics : data.metrics, alerts : data.alerts });
      }
    } catch {
      // Keep local metrics if backend is temporarily unreachable
    }
  };

  useEffect(() => {
    if (mode === "sandbox") {
      setClusterId((prev) =>
        clusters.some((c) => String(c.id) === prev) ? prev : clusters[0] ? String(clusters[0].id) : ""
      );
      return;
    }
    if (mode === "byok") {
      setClusterId((prev) =>
        clusters.some((c) => String(c.id) === prev) ? prev : clusters[0] ? String(clusters[0].id) : ""
      );
      fetchByokTelemetry(clusters);
      const timer = setInterval(() => fetchByokTelemetry(clusters), 4000);
      return () => clearInterval(timer);
    }
    if (mode !== "auth" || !token) return;
    fetchAll();
    const timer = setInterval(fetchAll, 3000);
    return () => clearInterval(timer);
  }, [mode, token, role, clusters.length]);

  const handleCreateManagedAccount = async (e) => {
    e.preventDefault();
    setError("");
    const endpoint = role === "super_admin" ? "/api/super-admin/admins" : "/api/admin/children";
    const res = await fetch(`${API}${endpoint}`, {
      method : "POST",
      headers : authHeaders(),
      body : JSON.stringify({ username : newAccountUser, password : newAccountPass })
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Unable to create account.");
      return;
    }
    setNewAccountUser("");
    setNewAccountPass("");
    fetchAll();
  };

  const handleDeleteManagedAccount = async (id) => {
    setError("");
    const endpoint = role === "super_admin" ? `/api/super-admin/admins/${id}` : `/api/admin/children/${id}`;
    const res = await fetch(`${API}${endpoint}`, {
      method : "DELETE",
      headers : authHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Unable to remove account.");
      return;
    }
    fetchAll();
  };

  const handleCreateCluster = async (e) => {
    e.preventDefault();
    setError("");
    if (mode === "sandbox") {
      const cleanName = cName.trim();
      if (!cleanName || !region.trim()) return;
      const newCluster = {
        id : Date.now(),
        name : cleanName,
        provider,
        region : region.trim(),
        status : "ACTIVE",
        nodes : 2,
        created_by : "sandbox-visitor",
        monthly_cost : estimateSandboxCost(provider, 2)
      };
      const nextLogs = [
        {
          id : Date.now() + 1,
          actor : "sandbox-visitor",
          action : "TERRAFORM_APPLY",
          target : `${newCluster.name} (${provider})`,
          timestamp : new Date().toISOString()
        },
        ...logs
      ].slice(0, 15);
      syncLocalState([...clusters, newCluster], deployments, nextLogs);
      setCName("");
      setComposer(null);
      return;
    }
    if (mode === "byok") {
      const res = await fetch(`${API}/api/public/clusters`, {
        method : "POST",
        headers : {
          "Content-Type" : "application/json",
          "X-User-API-Key" : byokKey
        },
        body : JSON.stringify({ name : cName, provider, region })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Could not provision cluster.");
        return;
      }
      const newCluster = {
        id : Date.now(),
        name : data.name,
        provider : data.provider,
        region : data.region,
        nodes : data.nodes,
        monthly_cost : data.monthly_cost,
        status : "ACTIVE",
        created_by : "byok-user"
      };
      const nextLogs = [
        {
          id : Date.now() + 1,
          actor : "byok-user",
          action : "BYOK_TERRAFORM_APPLY",
          target : `${newCluster.name} (${newCluster.provider})`,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15);
      const nextClusters = [...clusters, newCluster];
      setTfCode(data.hcl);
      syncLocalState(nextClusters, deployments, nextLogs);
      fetchByokTelemetry(nextClusters);
      setCName("");
      setComposer(null);
      return;
    }
    const res = await fetch(`${API}/api/clusters`, {
      method : "POST",
      headers : authHeaders(),
      body : JSON.stringify({ name : cName, provider, region })
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Could not provision cluster.");
      return;
    }
    setCName("");
    setComposer(null);
    fetchAll();
  };

  const handleScaleCluster = async (id, nodes) => {
    if (nodes < 1 || nodes > 10) return;
    if (mode === "sandbox") {
      const target = clusters.find((c) => c.id === id);
      if (!target) return;
      const nextClusters = clusters.map((c) => c.id === id ? { ...c, nodes, monthly_cost : estimateSandboxCost(c.provider, nodes) } : c);
      const nextLogs = [
        {
          id : Date.now(),
          actor : username,
          action : "CLUSTER_SCALED",
          target : `${target.name} -> ${nodes} nodes`,
          timestamp : new Date().toISOString(),
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(nextClusters, deployments, nextLogs);
      return;
    }
    if (mode === "byok") {
      const target = clusters.find((c) => c.id === id);
      if (!target) return;
      const res = await fetch(`${API}/api/public/clusters/inspect`, {
        method : "POST",
        headers : { "Content-Type" : "application/json", "X-User-API-Key" : byokKey },
        body : JSON.stringify({ name : target.name, provider : target.provider, region : target.region, nodes, status : target.status }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const nextClusters = clusters.map((c) => c.id === id ? { ...c, nodes, monthly_cost : data.monthly_cost } : c);
      const nextLogs = [
        {
          id : Date.now(),
          actor : username,
          action : "BYOK_CLUSTER_SCALED",
          target : `${target.name} -> ${nodes} nodes`,
          timestamp : new Date().toISOString(),
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(nextClusters, deployments, nextLogs);
      fetchByokTelemetry(nextClusters);
      return;
    }
    await fetch(`${API}/api/clusters/${id}/scale`, {
      method : "PATCH",
      headers : authHeaders(),
      body : JSON.stringify({ nodes })
    });
    fetchAll();
  };

  const handleViewTerraform = async (id) => {
    if (mode === "sandbox") {
      const target = clusters.find((c) => c.id === id);
      if (target) setTfCode(buildSandboxHcl(target));
      return;
    }
    if (mode === "byok") {
      const target = clusters.find((c) => c.id === id);
      if (!target) return;
      const res = await fetch(`${API}/api/public/clusters/inspect`, {
        method : "POST",
        headers : { "Content-Type" : "application/json", "X-User-API-Key" : byokKey },
        body : JSON.stringify({ name : target.name, provider : target.provider, region : target.region, nodes : target.nodes, status : target.status }),
      });
      if (res.ok) {
        const data = await res.json();
        setTfCode(data.hcl);
      }
      return;
    }
    const res = await fetch(`${API}/api/clusters/${id}/terraform`, {
      headers : authHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      setTfCode(data.hcl);
    }
  };

  const handleDeleteCluster = async (id) => {
    if (mode === "sandbox" || mode === "byok") {
      const target = clusters.find((c) => c.id === id);
      const nextClusters = clusters.filter((c) => c.id !== id);
      const nextDeployments = deployments.filter((d) => d.cluster_id !== id);
      const nextLogs = target ? [{ id : Date.now(), actor : username, action : "TERRAFORM_DESTROY", target : target.name, timestamp : new Date().toISOString() }, ...logs].slice(0, 15) : logs;
      syncLocalState(nextClusters, nextDeployments, nextLogs);
      if (mode === "byok") fetchByokTelemetry(nextClusters);
      return;
    }
    await fetch(`${API}/api/clusters/${id}`, {
      method : "DELETE",
      headers : authHeaders(),
    });
    fetchAll();
  };

  const handleDeploy = async (e) => {
    e.preventDefault();
    setError("");
    const targetCluster = clusters.find((c) => String(c.id) === String(clusterId));
    if (!targetCluster) return;
    if (mode === "sandbox") {
      const newDep = {
        id : Date.now(),
        cluster_id : targetCluster.id,
        app_name : appName.trim(),
        repo_url : repoUrl.trim(),
        replicas : Number(replicas),
        revision : 1,
        sync_status : "SYNCED"
      };
      const nextLogs = [
        {
          id : Date.now() + 1,
          actor : "sandbox-visitor",
          action : "ARGOCD_DEPLOY",
          target : `${newDep.app_name} -> ${targetCluster.name}`,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(clusters, [...deployments, newDep], nextLogs);
      setAppName("");
      setComposer(null);
      return;
    }
    if (mode === "byok") {
      const res = await fetch(`${API}/api/public/deployments`, {
        method : "POST",
        headers : {
          "Content-Type" : "application/json",
          "X-User-API-Key" : byokKey
        },
        body : JSON.stringify({ cluster_name : targetCluster.name, app_name : appName, repo_url : repoUrl, replicas : Number(replicas) })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Deployment failed.");
        return;
      }
      const newDep = {
        id : Date.now(),
        cluster_id : targetCluster.id,
        app_name : data.app_name,
        repo_url : data.repo_url,
        replicas : data.replicas,
        revision : 1,
        sync_status : "SYNCED"
      };
      const nextLogs = [
        {
          id : Date.now() + 1,
          actor : "byok-user",
          action : "BYOK_ARGOCD_DEPLOY",
          target : `${newDep.app_name} -> ${targetCluster.name}`,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15);
      setHelmYaml(data.helm);
      syncLocalState(clusters, [...deployments, newDep], nextLogs);
      setAppName("");
      setComposer(null);
      return;
    }
    const res = await fetch(`${API}/api/deployments`, {
      method : "POST",
      headers : authHeaders(),
      body : JSON.stringify({
        cluster_id : Number(clusterId),
        app_name : appName,
        repo_url : repoUrl,
        replicas : Number(replicas)
      })
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Deployment failed.");
      return;
    }
    setAppName("");
    setComposer(null);
    fetchAll();
  };

  const handleResync = async (id) => {
    if (mode === "sandbox" || mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (!target) return;
      const nextRev = target.revision + 1;
      const nextDeployments = deployments.map((d) => d.id === id ? { ...d, revision : nextRev, sync_status : "SYNCED" } : d);
      const nextLogs = [
        {
          id : Date.now(),
          actor : username,
          action : "ARGOCD_RESYNC",
          target : `${target.app_name} (rev ${nextRev})`,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(clusters, nextDeployments, nextLogs);
      return;
    }
    await fetch(`${API}/api/deployments/${id}/sync`, {
      method : "POST",
      headers : authHeaders()
    });
    fetchAll();
  };

  const handleRollback = async (id) => {
    setError("");
    if (mode === "sandbox" || mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (!target || target.revision <= 1) return;
      const nextRev = target.revision - 1;
      const nextDeployments = deployments.map((d) => d.id === id ? { ...d, revision : nextRev, sync_status : "SYNCED" } : d);
      const nextLogs = [
        {
          id : Date.now(),
          actor : username,
          action : "ARGOCD_ROLLBACK",
          target : `${target.app_name} -> rev ${nextRev}`,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(clusters, nextDeployments, nextLogs);
      return;
    }
    const res = await fetch(`${API}/api/deployments/${id}/rollback`, {
      method : "POST",
      headers : authHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Rollback failed.");
      return;
    }
    fetchAll();
  };

  const handleViewHelm = async (id) => {
    if (mode === "sandbox") {
      const target = deployments.find((d) => d.id === id);
      if (target) setHelmYaml(buildSandboxHelm(target));
      return;
    }
    if (mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (!target) return;
      const params = new URLSearchParams({
        app_name : target.app_name,
        repo_url : target.repo_url,
        replicas : String(target.replicas),
        revision : String(target.revision),
      });
      const res = await fetch(`${API}/api/public/deployments/artifacts?${params.toString()}`, {
        method : "POST",
        headers : { "X-User-API-Key" : byokKey },
      });
      if (res.ok) {
        const data = await res.json();
        setHelmYaml(data.helm);
      }
      return;
    }
    const res = await fetch(`${API}/api/deployments/${id}/helm`, {
      headers : authHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      setHelmYaml(data.values);
    }
  };

  const handleViewPodLogs = async (id) => {
    if (mode === "sandbox") {
      const target = deployments.find((d) => d.id === id);
      if (target) setPodLogs(buildSandboxLogs(target));
      return;
    }
    if (mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (!target) return;
      const params = new URLSearchParams({
        app_name : target.app_name,
        repo_url : target.repo_url,
        replicas : String(target.replicas),
        revision : String(target.revision),
      });
      const res = await fetch(`${API}/api/public/deployments/artifacts?${params.toString()}`, {
        method : "POST",
        headers : { "X-User-API-Key" : byokKey },
      });
      if (res.ok) {
        const data = await res.json();
        setPodLogs(data.logs);
      }
      return;
    }
    const res = await fetch(`${API}/api/deployments/${id}/logs`, {
      headers : authHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      setPodLogs(data.logs);
    }
  };

  const handleDeleteDeployment = async (id) => {
    if (mode === "sandbox" || mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      const nextDeployments = deployments.filter((d) => d.id !== id);
      const nextLogs = target ? [
        {
          id : Date.now(),
          actor : username,
          action : "WORKLOAD_REMOVED",
          target : target.app_name,
          timestamp : new Date().toISOString()
        },
        ...logs,
      ].slice(0, 15) : logs;
      syncLocalState(clusters, nextDeployments, nextLogs);
      return;
    }
    await fetch(`${API}/api/deployments/${id}`, {
      method : "DELETE",
      headers : authHeaders()
    });
    fetchAll();
  };

  const clusterNameById = Object.fromEntries(clusters.map((c) => [c.id, c.name]));

  if (!mode) {
    return (
      <div className = "entry-screen">
        <div className = "entry-split">
          <div className = "entry-story">
            <h1>Multi cloud Kubernetes orchestration with clear operational visibility.</h1>
            <p>
              Provision managed EKS, AKS, and GKE clusters with Terraform, reconcile workloads via ArgoCD GitOps, and track fleet spend and node capacity in real time.
            </p>
            <div className = "entry-highlights">
              <div>
                <strong>Terraform IaC</strong>
                <span>Automated HCL generation for AWS, Azure, and GCP</span>
              </div>
              <div>
                <strong>ArgoCD GitOps</strong>
                <span>One-click sync, revision rollback, and Helm values</span>
              </div>
              <div>
                <strong>FinOps &amp; SLA</strong>
                <span>Live spend allocation and CPU/Memory telemetry</span>
              </div>
            </div>
          </div>

          <div className = "entry-panel">
            <div className = "mode-tabs" role = "tablist">
              <button
                type = "button"
                role = "tab"
                aria-selected = {entryMode === "login"}
                className = {entryMode === "login" ? "mode-tab active" : "mode-tab"}
                onClick = {() => { setEntryMode("login"); setError(""); }}
              >
                Team Login
              </button>
              <button
                type = "button"
                role = "tab"
                aria-selected = {entryMode === "byok"}
                className = {entryMode === "byok" ? "mode-tab active" : "mode-tab"}
                onClick = {() => { setEntryMode("byok"); setError(""); }}
              >
                API Key
              </button>
              <button
                type = "button"
                role = "tab"
                aria-selected = {entryMode === "sandbox"}
                className = {entryMode === "sandbox" ? "mode-tab active" : "mode-tab"}
                onClick = {() => { setEntryMode("sandbox"); setError(""); }}
              >
                Sandbox
              </button>
            </div>

            {error && <div className = "error-banner" role = "alert">{error}</div>}

            {entryMode === "login" && (
              <form onSubmit = {handleLogin} className = "auth-stack">
                <div>
                  <h2>Sign in to your workspace</h2>
                  <p className = "sub-copy">Use your Super Admin, Admin, or team member credentials.</p>
                </div>
                <label className = "form-field">
                  <span>Username</span>
                  <input type = "text" placeholder = "admin" value = {authUser} onChange = {(e) => setAuthUser(e.target.value)} required />
                </label>
                <label className = "form-field">
                  <span>Password</span>
                  <input type = "password" placeholder = "••••••••" value = {authPass} onChange = {(e) => setAuthPass(e.target.value)} required />
                </label>
                <button type = "submit" className = "btn-indigo full">Sign in</button>
              </form>
            )}

            {entryMode === "byok" && (
              <form onSubmit = {handleStartByok} className = "auth-stack">
                <div>
                  <h2>Stateless BYOK Session</h2>
                  <p className = "sub-copy">Generate Terraform and Helm manifests using a personal key saved locally in your browser.</p>
                </div>
                <label className = "form-field">
                  <span>Personal API Key</span>
                  <input type = "password" placeholder = "Minimum 8 characters" value = {apiKeyInput} onChange = {(e) => setApiKeyInput(e.target.value)} required />
                </label>
                <button type = "submit" className = "btn-indigo full">Continue with API key</button>
              </form>
            )}

            {entryMode === "sandbox" && (
              <div className = "auth-stack">
                <div>
                  <h2>Interactive Browser Sandbox</h2>
                  <p className = "sub-copy">Test cluster scaling, FinOps charts, and GitOps rollbacks on pre-loaded EKS and GKE clusters with zero backend setup.</p>
                </div>
                <button type = "button" onClick = {enterSandbox} className = "btn-indigo full">Launch sandbox workspace</button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className = "app-layout">
      <header className = "top-header">
        <div className = "header-inner">
          <nav className = "tab-strip" aria-label = "Main navigation">
            <button
              type = "button"
              className = {activeTab === "overview" ? "tab-btn active" : "tab-btn"}
              onClick = {() => setActiveTab("overview")}
            >
              Overview
            </button>
            <button
              type = "button"
              className = {activeTab === "clusters" ? "tab-btn active" : "tab-btn"}
              onClick = {() => setActiveTab("clusters")}
            >
              Clusters <span>{clusters.length}</span>
            </button>
            <button
              type = "button"
              className = {activeTab === "gitops" ? "tab-btn active" : "tab-btn"}
              onClick = {() => setActiveTab("gitops")}
            >
              GitOps <span>{deployments.length}</span>
            </button>
            <button
              type = "button"
              className = {activeTab === "observability" ? "tab-btn active" : "tab-btn"}
              onClick = {() => setActiveTab("observability")}
            >
              Alerts &amp; Logs {alerts.length > 0 && <span className = "warn-dot">{alerts.length}</span>}
            </button>
            {mode === "auth" && (role === "super_admin" || role === "admin") && (
              <button
                type = "button"
                className = {activeTab === "rbac" ? "tab-btn active" : "tab-btn"}
                onClick = {() => setActiveTab("rbac")}
              >
                Team Access
              </button>
            )}
          </nav>

          <div className = "header-user">
            <span className = "user-badge">
              <i className = "pulse-dot" />
              {username} · {mode === "auth" ? role.replace("_", " ") : mode}
            </span>
            <button type = "button" onClick = {handleLogout} className = "btn-ghost">Sign out</button>
          </div>
        </div>
      </header>

      <main className = "workspace-body">
        <div className = "title-bar">
          <div>
            <h1>
              {activeTab === "overview" && "Infrastructure & Telemetry Overview"}
              {activeTab === "clusters" && "Kubernetes Clusters"}
              {activeTab === "gitops" && "ArgoCD GitOps Workloads"}
              {activeTab === "observability" && "Health Alerts & Audit Log"}
              {activeTab === "rbac" && "Organization & Team Access"}
            </h1>
            <p>
              {mode === "sandbox" && "Interactive sandbox — all cluster and deployment changes remain in browser memory."}
              {mode === "byok" && "Stateless BYOK mode — generating Terraform HCL and Helm manifests using your API key."}
              {mode === "auth" && "Live multi-cloud control plane synchronized every 3 seconds."}
            </p>
          </div>

          <div className = "title-actions">
            <button
              type = "button"
              className = "btn-secondary"
              onClick = {() => setComposer(composer === "cluster" ? null : "cluster")}
            >
              + New cluster
            </button>
            <button
              type = "button"
              className = "btn-indigo"
              onClick = {() => setComposer(composer === "deploy" ? null : "deploy")}
              disabled = {clusters.length === 0}
            >
              + Deploy workload
            </button>
          </div>
        </div>

        {error && <div className = "error-banner" role = "alert">{error}</div>}

        {composer === "cluster" && (
          <section className = "card-box drawer-box">
            <div className = "graph-header">
              <div>
                <h3>Provision New Kubernetes Cluster</h3>
                <p>Creates a 2-node cluster and generates Terraform HCL configuration</p>
              </div>
              <button type = "button" className = "btn-ghost" onClick = {() => setComposer(null)}>Cancel</button>
            </div>
            <form onSubmit = {handleCreateCluster} className = "inline-grid">
              <label className = "form-field">
                <span>Cluster Name</span>
                <input type = "text" placeholder = "e.g. prod-us-east" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
              </label>
              <label className = "form-field">
                <span>Cloud Provider</span>
                <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
                  <option value = "aws">AWS (EKS)</option>
                  <option value = "azure">Azure (AKS)</option>
                  <option value = "gcp">Google Cloud (GKE)</option>
                </select>
              </label>
              <label className = "form-field">
                <span>Region</span>
                <input type = "text" placeholder = "e.g. us-east-1" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
              </label>
              <div className = "submit-col">
                <button type = "submit" className = "btn-indigo">Provision cluster</button>
              </div>
            </form>
          </section>
        )}

        {composer === "deploy" && (
          <section className = "card-box drawer-box">
            <div className = "graph-header">
              <div>
                <h3>Deploy GitOps Application</h3>
                <p>Reconciles a Git repository onto a target cluster via ArgoCD</p>
              </div>
              <button type = "button" className = "btn-ghost" onClick = {() => setComposer(null)}>Cancel</button>
            </div>
            <form onSubmit = {handleDeploy} className = "inline-grid deploy-cols">
              <label className = "form-field">
                <span>Target Cluster</span>
                <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required>
                  <option value = "">Select cluster</option>
                  {clusters.map((c) => (
                    <option key = {c.id} value = {c.id}>
                      {c.name} ({c.provider.toUpperCase()})
                    </option>
                  ))}
                </select>
              </label>
              <label className = "form-field">
                <span>Application Name</span>
                <input type = "text" placeholder = "e.g. checkout-api" value = {appName} onChange = {(e) => setAppName(e.target.value)} required />
              </label>
              <label className = "form-field">
                <span>Git Repository URL</span>
                <input type = "text" placeholder = "https://github.com/..." value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required />
              </label>
              <label className = "form-field">
                <span>Replicas</span>
                <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} />
              </label>
              <div className = "submit-col">
                <button type = "submit" className = "btn-indigo" disabled = {clusters.length === 0 || String(clusterId).length === 0}>
                  Sync workload
                </button>
              </div>
            </form>
          </section>
        )}

        {activeTab === "overview" && (
          <TelemetryCharts clusters = {clusters} deployments = {deployments} metrics = {metrics} />
        )}

        {(activeTab === "overview" || activeTab === "clusters") && (
          <section className = "card-box">
            <div className = "graph-header">
              <div>
                <h3>Kubernetes Clusters ({clusters.length})</h3>
                <p>Scale worker node pools, inspect Terraform HCL, or destroy clusters</p>
              </div>
            </div>

            {clusters.length === 0 ? (
              <div className = "empty-panel">
                <p>No clusters provisioned yet.</p>
                <button type = "button" className = "btn-secondary" onClick = {() => setComposer("cluster")}>
                  + Create first cluster
                </button>
              </div>
            ) : (
              <div className = "responsive-table">
                <table>
                  <thead>
                    <tr>
                      <th>Cluster Name</th>
                      <th>Provider</th>
                      <th>Region</th>
                      <th>Status</th>
                      <th>Nodes</th>
                      <th>Est. Monthly</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clusters.map((c) => (
                      <tr key = {c.id}>
                        <td data-label = "Cluster">
                          <strong>{c.name}</strong>
                          <span className = "sub-line">Created by {c.created_by}</span>
                        </td>
                        <td data-label = "Provider">
                          <span className = {`pill-cloud p-${c.provider}`}>{c.provider.toUpperCase()}</span>
                        </td>
                        <td data-label = "Region" className = "mono">{c.region}</td>
                        <td data-label = "Status">
                          <span className = {`pill-status st-${c.status.toLowerCase()}`}>{c.status}</span>
                        </td>
                        <td data-label = "Nodes" className = "mono">{c.nodes}</td>
                        <td data-label = "Est. Monthly" className = "mono">${c.monthly_cost}</td>
                        <td data-label = "Actions">
                          <div className = "action-group">
                            <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes + 1)} className = "btn-mini">+ Node</button>
                            <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes - 1)} disabled = {c.nodes <= 1} className = "btn-mini">- Node</button>
                            <button type = "button" onClick = {() => handleViewTerraform(c.id)} className = "btn-mini">Terraform</button>
                            <button type = "button" onClick = {() => handleDeleteCluster(c.id)} className = "btn-mini danger">Destroy</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tfCode && (
              <div className = "inspector-drawer">
                <div className = "inspector-bar">
                  <span>Terraform Configuration (main.tf)</span>
                  <button type = "button" onClick = {() => setTfCode("")} className = "btn-ghost">Close</button>
                </div>
                <pre>{tfCode}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "gitops") && (
          <section className = "card-box">
            <div className = "graph-header">
              <div>
                <h3>GitOps Deployments ({deployments.length})</h3>
                <p>Reconcile Git revisions, inspect Helm values.yaml, and stream pod logs</p>
              </div>
            </div>

            {deployments.length === 0 ? (
              <div className = "empty-panel">
                <p>No workloads deployed yet.</p>
                {clusters.length > 0 && (
                  <button type = "button" className = "btn-secondary" onClick = {() => setComposer("deploy")}>
                    + Deploy first workload
                  </button>
                )}
              </div>
            ) : (
              <div className = "responsive-table">
                <table>
                  <thead>
                    <tr>
                      <th>Application</th>
                      <th>Target Cluster</th>
                      <th>Sync Status</th>
                      <th>Revision</th>
                      <th>Replicas</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deployments.map((d) => (
                      <tr key = {d.id}>
                        <td data-label = "Application">
                          <strong>{d.app_name}</strong>
                          <span className = "sub-line">{d.repo_url}</span>
                        </td>
                        <td data-label = "Cluster" className = "mono">{clusterNameById[d.cluster_id] || `#${d.cluster_id}`}</td>
                        <td data-label = "Status">
                          <span className = {`pill-status st-${d.sync_status.toLowerCase()}`}>{d.sync_status}</span>
                        </td>
                        <td data-label = "Revision" className = "mono">v{d.revision}</td>
                        <td data-label = "Replicas" className = "mono">{d.replicas}</td>
                        <td data-label = "Actions">
                          <div className = "action-group">
                            <button type = "button" onClick = {() => handleResync(d.id)} className = "btn-mini">Re-sync</button>
                            <button type = "button" onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1} className = "btn-mini">Rollback</button>
                            <button type = "button" onClick = {() => handleViewHelm(d.id)} className = "btn-mini">Helm</button>
                            <button type = "button" onClick = {() => handleViewPodLogs(d.id)} className = "btn-mini">Logs</button>
                            <button type = "button" onClick = {() => handleDeleteDeployment(d.id)} className = "btn-mini danger">Remove</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {helmYaml && (
              <div className = "inspector-drawer">
                <div className = "inspector-bar">
                  <span>Helm Chart Values (values.yaml)</span>
                  <button type = "button" onClick = {() => setHelmYaml("")} className = "btn-ghost">Close</button>
                </div>
                <pre>{helmYaml}</pre>
              </div>
            )}

            {podLogs.length > 0 && (
              <div className = "inspector-drawer">
                <div className = "inspector-bar">
                  <span>Loki Pod Health Stream</span>
                  <button type = "button" onClick = {() => setPodLogs([])} className = "btn-ghost">Close</button>
                </div>
                <pre>{podLogs.join("\n")}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "observability") && (
          <div className = "graphs-secondary">
            <section className = "card-box">
              <div className = "graph-header">
                <div>
                  <h3>Prometheus Alerts ({alerts.length})</h3>
                  <p>Real-time SLA threshold checks</p>
                </div>
              </div>
              {alerts.length === 0 ? (
                <div className = "healthy-notice">
                  <span className = "pulse-dot" />
                  <span>All active clusters operating within normal CPU, memory, and HA thresholds.</span>
                </div>
              ) : (
                <ul className = "log-stream">
                  {alerts.map((a, idx) => (
                    <li key = {idx} className = {`alert-card sev-${a.severity.toLowerCase()}`}>
                      <div className = "stream-meta">
                        <strong>{a.cluster}</strong>
                        <span>{a.severity}</span>
                      </div>
                      <p>{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className = "card-box">
              <div className = "graph-header">
                <div>
                  <h3>Control Plane Audit Log ({logs.length})</h3>
                  <p>Chronological mutation history</p>
                </div>
              </div>
              {logs.length === 0 ? (
                <p className = "graph-empty">No actions recorded yet.</p>
              ) : (
                <ul className = "log-stream">
                  {logs.map((l) => (
                    <li key = {l.id} className = "event-card">
                      <div className = "stream-meta">
                        <strong>{l.action}</strong>
                        <span>by {l.actor}</span>
                      </div>
                      <div className = "event-target">{l.target}</div>
                      <time>{l.timestamp}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {mode === "auth" && role === "super_admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "card-box">
            <div className = "graph-header">
              <div>
                <h3>Organization Admins ({admins.length})</h3>
                <p>Provision or revoke tenant administrator accounts</p>
              </div>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "inline-grid account-cols">
              <label className = "form-field">
                <span>Admin Username</span>
                <input type = "text" placeholder = "e.g. org_platform" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "form-field">
                <span>Temporary Password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "submit-col">
                <button type = "submit" className = "btn-indigo">Create admin</button>
              </div>
            </form>
            <div className = "responsive-table">
              <table>
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Child Accounts</th>
                    <th>Clusters</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.map((a) => (
                    <tr key = {a.id}>
                      <td data-label = "Username"><strong>{a.username}</strong></td>
                      <td data-label = "Child Accounts" className = "mono">{a.child_count}</td>
                      <td data-label = "Clusters" className = "mono">{a.cluster_count}</td>
                      <td data-label = "Actions">
                        <button type = "button" onClick = {() => handleDeleteManagedAccount(a.id)} className = "btn-mini danger">Revoke</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {mode === "auth" && role === "admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "card-box">
            <div className = "graph-header">
              <div>
                <h3>Workspace Team Members ({children.length})</h3>
                <p>Manage members authorized to deploy and scale inside your tenant</p>
              </div>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "inline-grid account-cols">
              <label className = "form-field">
                <span>Member Username</span>
                <input type = "text" placeholder = "e.g. dev_alex" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "form-field">
                <span>Temporary Password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "submit-col">
                <button type = "submit" className = "btn-indigo">Add member</button>
              </div>
            </form>
            <div className = "responsive-table">
              <table>
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Role</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {children.map((u) => (
                    <tr key = {u.id}>
                      <td data-label = "Username"><strong>{u.username}</strong></td>
                      <td data-label = "Role" className = "mono">Member</td>
                      <td data-label = "Actions">
                        <button type = "button" onClick = {() => handleDeleteManagedAccount(u.id)} className = "btn-mini danger">Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}