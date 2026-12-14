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
        setError(data.detail || "Authentication failed");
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
      setError("Backend unreachable. Ensure FastAPI server is running.");
    }
  };

  const handleStartByok = (e) => {
    e.preventDefault();
    setError("");
    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 8) {
      setError("API key must be at least 8 characters.");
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
      setError("Backend unreachable. Ensure FastAPI server is running.");
    }
  };

  useEffect(() => {
    if (mode === "sandbox" || mode === "byok") {
      setClusterId((prev) =>
        clusters.some((c) => String(c.id) === prev) ? prev : clusters[0] ? String(clusters[0].id) : ""
      );
      return;
    }
    if (mode !== "auth" || !token) return;
    fetchAll();
    const timer = setInterval(fetchAll, 3000);
    return () => clearInterval(timer);
  }, [mode, token, role]);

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
      setError(err.detail || "Failed to create account");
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
      setError(err.detail || "Failed to delete account");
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
        setError(data.detail || "BYOK cluster provisioning failed");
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
      setTfCode(data.hcl);
      syncLocalState([...clusters, newCluster], deployments, nextLogs);
      setCName("");
      return;
    }
    const res = await fetch(`${API}/api/clusters`, {
      method : "POST",
      headers : authHeaders(),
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

  const handleScaleCluster = async (id, nodes) => {
    if (nodes < 1 || nodes > 10) return;
    if (mode === "sandbox" || mode === "byok") {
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
    await fetch(`${API}/api/clusters/${id}/scale`, {
      method : "PATCH",
      headers : authHeaders(),
      body : JSON.stringify({ nodes })
    });
    fetchAll();
  };

  const handleViewTerraform = async (id) => {
    if (mode === "sandbox" || mode === "byok") {
      const target = clusters.find((c) => c.id === id);
      if (target) setTfCode(buildSandboxHcl(target));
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
        setError(data.detail || "BYOK deployment failed");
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
      setError(err.detail || "Failed to trigger gitops sync");
      return;
    }
    setAppName("");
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
      setError(err.detail || "Rollback failed");
      return;
    }
    fetchAll();
  };

  const handleViewHelm = async (id) => {
    if (mode === "sandbox" || mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (target) setHelmYaml(buildSandboxHelm(target));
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
    if (mode === "sandbox" || mode === "byok") {
      const target = deployments.find((d) => d.id === id);
      if (target) setPodLogs(buildSandboxLogs(target));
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
      <div className = "auth-shell">
        <header className = "auth-hero">
          <span className = "eyebrow-badge">MULTI CLOUD KUBERNETES CONTROL PLANE</span>
          <h1>Multi Cloud Kubernetes Deployment Platform</h1>
          <p>Provision, scale and observe AWS EKS, Azure AKS and GCP GKE workspaces with ArgoCD GitOps workflows.</p>
        </header>

        {error && <div className = "banner-error" role = "alert">{error}</div>}

        <div className = "auth-grid">
          <section className = "panel auth-card">
            <span className = "panel-eyebrow">01 · ENTERPRISE RBAC</span>
            <h2>Organization Login</h2>
            <p className = "muted-text">Sign in with your Super Admin, Admin, or Child Account credentials.</p>
            <form onSubmit = {handleLogin} className = "stack-form">
              <label className = "field-label">
                <span>Username</span>
                <input type = "text" placeholder = "admin" value = {authUser} onChange = {(e) => setAuthUser(e.target.value)} required />
              </label>
              <label className = "field-label">
                <span>Password</span>
                <input type = "password" placeholder = "••••••••" value = {authPass} onChange = {(e) => setAuthPass(e.target.value)} required />
              </label>
              <button type = "submit" className = "btn-primary">Sign In to Workspace</button>
            </form>
          </section>

          <section className = "panel auth-card">
            <span className = "panel-eyebrow">02 · INSTANT DEMO</span>
            <h2>Sample Sandbox</h2>
            <p className = "muted-text">Explore pre loaded AWS EKS &amp; GCP GKE clusters, live telemetry and ArgoCD pipelines locally.</p>
            <ul className = "feature-checklist">
              <li>Pre-configured EKS &amp; GKE clusters</li>
              <li>Interactive node scaling &amp; cost estimator</li>
              <li>Zero backend setup required</li>
            </ul>
            <button type = "button" onClick = {enterSandbox} className = "btn-accent">Launch Sample Sandbox</button>
          </section>

          <section className = "panel auth-card">
            <span className = "panel-eyebrow">03 · STATELESS SESSION</span>
            <h2>Bring Your Own Key (BYOK)</h2>
            <p className = "muted-text">Run stateless Terraform &amp; Helm workflows using your personal key stored in browser storage.</p>
            <form onSubmit = {handleStartByok} className = "stack-form">
              <label className = "field-label">
                <span>Personal API Key (8+ chars)</span>
                <input type = "password" placeholder = "Enter your API key" value = {apiKeyInput} onChange = {(e) => setApiKeyInput(e.target.value)} required />
              </label>
              <button type = "submit" className = "btn-secondary">Start BYOK Session</button>
            </form>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className = "app-shell">
      <header className = "topbar">
        <div className = "topbar-brand">
          <span className = "brand-mark" aria-hidden = "true">K8s</span>
          <div>
            <h1>Multi-Cloud Control Plane</h1>
            <span className = "topbar-sub">EKS · AKS · GKE &amp; ArgoCD GitOps</span>
          </div>
        </div>

        <div className = "topbar-meta">
          <span className = {`status-pill mode-${mode}`}>{mode.toUpperCase()}</span>
          <span className = "user-chip">
            <strong>{username}</strong> · {role.toUpperCase()}
          </span>
          <button type = "button" onClick = {handleLogout} className = "btn-ghost">Exit / Logout</button>
        </div>
      </header>

      <nav className = "workspace-nav" aria-label = "Control Plane Sections">
        <button
          type = "button"
          className = {activeTab === "overview" ? "nav-tab active" : "nav-tab"}
          onClick = {() => setActiveTab("overview")}
        >
          Overview &amp; Charts
        </button>
        <button
          type = "button"
          className = {activeTab === "clusters" ? "nav-tab active" : "nav-tab"}
          onClick = {() => setActiveTab("clusters")}
        >
          Clusters ({clusters.length})
        </button>
        <button
          type = "button"
          className = {activeTab === "gitops" ? "nav-tab active" : "nav-tab"}
          onClick = {() => setActiveTab("gitops")}
        >
          GitOps ({deployments.length})
        </button>
        <button
          type = "button"
          className = {activeTab === "observability" ? "nav-tab active" : "nav-tab"}
          onClick = {() => setActiveTab("observability")}
        >
          Logs &amp; Alerts {alerts.length > 0 ? `(${alerts.length})` : ""}
        </button>
        {mode === "auth" && (role === "super_admin" || role === "admin") && (
          <button
            type = "button"
            className = {activeTab === "rbac" ? "nav-tab active" : "nav-tab"}
            onClick = {() => setActiveTab("rbac")}
          >
            RBAC Accounts
          </button>
        )}
      </nav>

      <main className = "workspace-main">
        {error && <div className = "banner-error" role = "alert">{error}</div>}

        {activeTab === "overview" && (
          <>
            <TelemetryCharts clusters = {clusters} deployments = {deployments} metrics = {metrics} />

            <div className = "dual-grid">
              <section className = "panel">
                <div className = "panel-header">
                  <span className = "panel-eyebrow">INFRASTRUCTURE AS CODE</span>
                  <h2>Provision Cluster</h2>
                </div>
                <form onSubmit = {handleCreateCluster} className = "inline-form">
                  <input type = "text" placeholder = "Cluster name (e.g. eks-prod-01)" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
                  <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
                    <option value = "aws">AWS (EKS)</option>
                    <option value = "azure">Azure (AKS)</option>
                    <option value = "gcp">GCP (GKE)</option>
                  </select>
                  <input type = "text" placeholder = "Region (e.g. us-east-1)" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
                  <button type = "submit" className = "btn-primary">Create Cluster</button>
                </form>
              </section>

              <section className = "panel">
                <div className = "panel-header">
                  <span className = "panel-eyebrow">ARGOCD CONTINUOUS DELIVERY</span>
                  <h2>Deploy Workload</h2>
                </div>
                <form onSubmit = {handleDeploy} className = "inline-form">
                  <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required>
                    <option value = "">Select Target Cluster</option>
                    {clusters.map((c) => (
                      <option key = {c.id} value = {c.id}>
                        {c.name} ({c.provider.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  <input type = "text" placeholder = "App Name" value = {appName} onChange = {(e) => setAppName(e.target.value)} required />
                  <input type = "text" placeholder = "Git Repo URL" value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required />
                  <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} aria-label = "Replicas" />
                  <button type = "submit" className = "btn-primary" disabled = {clusters.length === 0 || String(clusterId).length === 0}>Deploy App</button>
                </form>
              </section>
            </div>
          </>
        )}

        {(activeTab === "overview" || activeTab === "clusters") && (
          <section className = "panel">
            <div className = "panel-header">
              <span className = "panel-eyebrow">MANAGED KUBERNETES FLEET</span>
              <h2>Active Clusters ({clusters.length})</h2>
            </div>

            {clusters.length === 0 ? (
              <p className = "empty-state">No clusters provisioned yet. Use the Provision Cluster form to launch your first EKS, AKS, or GKE cluster.</p>
            ) : (
              <div className = "resource-grid">
                {clusters.map((c) => (
                  <article key = {c.id} className = "resource-card">
                    <div className = "card-top">
                      <div>
                        <span className = {`provider-tag prov-${c.provider}`}>{c.provider.toUpperCase()}</span>
                        <h3>{c.name}</h3>
                      </div>
                      <span className = {`status-pill status-${c.status.toLowerCase()}`}>{c.status}</span>
                    </div>

                    <dl className = "spec-list">
                      <div><dt>Region</dt><dd>{c.region}</dd></div>
                      <div><dt>Nodes</dt><dd>{c.nodes} workers</dd></div>
                      <div><dt>Est. Cost</dt><dd>${c.monthly_cost} / mo</dd></div>
                      <div><dt>Owner</dt><dd>{c.created_by}</dd></div>
                    </dl>

                    <div className = "card-actions">
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes + 1)} className = "btn-sm">+ Node</button>
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes - 1)} disabled = {c.nodes <= 1} className = "btn-sm">- Node</button>
                      <button type = "button" onClick = {() => handleViewTerraform(c.id)} className = "btn-sm btn-outline">Terraform HCL</button>
                      <button type = "button" onClick = {() => handleDeleteCluster(c.id)} className = "btn-sm btn-danger">Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {tfCode && (
              <div className = "inspector-box">
                <div className = "inspector-header">
                  <h3>Generated Terraform Configuration</h3>
                  <button type = "button" onClick = {() => setTfCode("")} className = "btn-sm">Close HCL</button>
                </div>
                <pre>{tfCode}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "gitops") && (
          <section className = "panel">
            <div className = "panel-header">
              <span className = "panel-eyebrow">CONTINUOUS DELIVERY</span>
              <h2>GitOps Deployments ({deployments.length})</h2>
            </div>

            {deployments.length === 0 ? (
              <p className = "empty-state">No workloads deployed yet. Select an active cluster and deploy a Git repository above.</p>
            ) : (
              <div className = "resource-grid">
                {deployments.map((d) => (
                  <article key = {d.id} className = "resource-card">
                    <div className = "card-top">
                      <div>
                        <span className = "provider-tag prov-gitops">REV {d.revision}</span>
                        <h3>{d.app_name}</h3>
                      </div>
                      <span className = {`status-pill status-${d.sync_status.toLowerCase()}`}>{d.sync_status}</span>
                    </div>

                    <dl className = "spec-list">
                      <div><dt>Cluster</dt><dd>{clusterNameById[d.cluster_id] || `#${d.cluster_id}`}</dd></div>
                      <div><dt>Replicas</dt><dd>{d.replicas} pods</dd></div>
                      <div className = "spec-wide"><dt>Repository</dt><dd className = "truncate-text">{d.repo_url}</dd></div>
                    </dl>

                    <div className = "card-actions">
                      <button type = "button" onClick = {() => handleResync(d.id)} className = "btn-sm">Re-Sync</button>
                      <button type = "button" onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1} className = "btn-sm">Rollback</button>
                      <button type = "button" onClick = {() => handleViewHelm(d.id)} className = "btn-sm btn-outline">Helm Values</button>
                      <button type = "button" onClick = {() => handleViewPodLogs(d.id)} className = "btn-sm btn-outline">Pod Logs</button>
                      <button type = "button" onClick = {() => handleDeleteDeployment(d.id)} className = "btn-sm btn-danger">Remove</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {helmYaml && (
              <div className = "inspector-box">
                <div className = "inspector-header">
                  <h3>Helm values.yaml</h3>
                  <button type = "button" onClick = {() => setHelmYaml("")} className = "btn-sm">Close Helm</button>
                </div>
                <pre>{helmYaml}</pre>
              </div>
            )}

            {podLogs.length > 0 && (
              <div className = "inspector-box">
                <div className = "inspector-header">
                  <h3>Loki Pod Logs</h3>
                  <button type = "button" onClick = {() => setPodLogs([])} className = "btn-sm">Close Logs</button>
                </div>
                <pre>{podLogs.join("\n")}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "observability") && (
          <div className = "dual-grid">
            <section className = "panel">
              <div className = "panel-header">
                <span className = "panel-eyebrow">SLA MONITORING</span>
                <h2>Prometheus Alerts ({alerts.length})</h2>
              </div>
              {alerts.length === 0 ? (
                <p className = "sla-ok">All active clusters operating within normal SLA thresholds.</p>
              ) : (
                <ul className = "event-list">
                  {alerts.map((a, idx) => (
                    <li key = {idx} className = {`alert-item alert-${a.severity.toLowerCase()}`}>
                      <strong>[{a.severity}] {a.cluster}</strong>
                      <span>{a.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className = "panel">
              <div className = "panel-header">
                <span className = "panel-eyebrow">SECURITY &amp; GOVERNANCE</span>
                <h2>Control Plane Audit Logs ({logs.length})</h2>
              </div>
              {logs.length === 0 ? (
                <p className = "empty-state">No audit events recorded in this session yet.</p>
              ) : (
                <ul className = "event-list">
                  {logs.map((l) => (
                    <li key = {l.id} className = "audit-item">
                      <div className = "audit-top">
                        <span className = "audit-action">{l.action}</span>
                        <span className = "audit-actor">by {l.actor}</span>
                      </div>
                      <div className = "audit-target">{l.target}</div>
                      <time className = "audit-time">{l.timestamp}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {mode === "auth" && role === "super_admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "panel">
            <div className = "panel-header">
              <span className = "panel-eyebrow">TENANT ISOLATION</span>
              <h2>Super Admin — Manage Admins ({admins.length})</h2>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "inline-form">
              <input type = "text" placeholder = "New Admin Username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              <button type = "submit" className = "btn-primary">Create Admin</button>
            </form>
            <ul className = "account-list">
              {admins.map((a) => (
                <li key = {a.id} className = "account-row">
                  <div>
                    <strong>{a.username}</strong>
                    <span className = "muted-text"> · Children: {a.child_count} · Clusters: {a.cluster_count}</span>
                  </div>
                  <button type = "button" onClick = {() => handleDeleteManagedAccount(a.id)} className = "btn-sm btn-danger">Delete Admin</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {mode === "auth" && role === "admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "panel">
            <div className = "panel-header">
              <span className = "panel-eyebrow">TEAM ACCESS CONTROL</span>
              <h2>Admin — Manage Child Accounts ({children.length})</h2>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "inline-form">
              <input type = "text" placeholder = "New Child Username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              <button type = "submit" className = "btn-primary">Create Child Account</button>
            </form>
            <ul className = "account-list">
              {children.map((u) => (
                <li key = {u.id} className = "account-row">
                  <div>
                    <strong>{u.username}</strong>
                    <span className = "muted-text"> · Child User</span>
                  </div>
                  <button type = "button" onClick = {() => handleDeleteManagedAccount(u.id)} className = "btn-sm btn-danger">Remove Child</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}