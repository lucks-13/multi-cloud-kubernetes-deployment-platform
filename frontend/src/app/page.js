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
  const [entryTab, setEntryTab] = useState("login");
  const [drawer, setDrawer] = useState(null);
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
    setDrawer(null);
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
      setDrawer(null);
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
      setTfCode(data.hcl);
      syncLocalState([...clusters, newCluster], deployments, nextLogs);
      setCName("");
      setDrawer(null);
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
    setDrawer(null);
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
      setDrawer(null);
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
      setDrawer(null);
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
    setDrawer(null);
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
      <div className = "entry-viewport">
        <div className = "passport-card">
          <div className = "passport-header">
            <div className = "brand-lockup">
              <span className = "brand-emblem">K8</span>
              <div>
                <strong>HarborPlane</strong>
                <span>Multi-Cloud Kubernetes Console</span>
              </div>
            </div>
            <p className = "passport-lead">
              Provision managed EKS, AKS, and GKE clusters, sync ArgoCD workloads, and monitor live node health.
            </p>
          </div>

          <div className = "passport-tabs" role = "tablist">
            <button
              type = "button"
              role = "tab"
              aria-selected = {entryTab === "login"}
              className = {entryTab === "login" ? "ptab active" : "ptab"}
              onClick = {() => { setEntryTab("login"); setError(""); }}
            >
              Team Sign In
            </button>
            <button
              type = "button"
              role = "tab"
              aria-selected = {entryTab === "byok"}
              className = {entryTab === "byok" ? "ptab active" : "ptab"}
              onClick = {() => { setEntryTab("byok"); setError(""); }}
            >
              API Key (BYOK)
            </button>
            <button
              type = "button"
              role = "tab"
              aria-selected = {entryTab === "sandbox"}
              className = {entryTab === "sandbox" ? "ptab active" : "ptab"}
              onClick = {() => { setEntryTab("sandbox"); setError(""); }}
            >
              Live Sandbox
            </button>
          </div>

          {error && <div className = "notice-error" role = "alert">{error}</div>}

          {entryTab === "login" && (
            <form onSubmit = {handleLogin} className = "passport-form">
              <label className = "control-field">
                <span>Username</span>
                <input
                  type = "text"
                  placeholder = "admin"
                  value = {authUser}
                  onChange = {(e) => setAuthUser(e.target.value)}
                  required
                />
              </label>
              <label className = "control-field">
                <span>Password</span>
                <input
                  type = "password"
                  placeholder = "••••••••"
                  value = {authPass}
                  onChange = {(e) => setAuthPass(e.target.value)}
                  required
                />
              </label>
              <button type = "submit" className = "btn-teal full-width">Sign in to workspace</button>
            </form>
          )}

          {entryTab === "byok" && (
            <form onSubmit = {handleStartByok} className = "passport-form">
              <p className = "helper-note">
                Run Terraform and Helm generators statelessly using a personal API key stored only in your browser.
              </p>
              <label className = "control-field">
                <span>Personal API key</span>
                <input
                  type = "password"
                  placeholder = "Minimum 8 characters"
                  value = {apiKeyInput}
                  onChange = {(e) => setApiKeyInput(e.target.value)}
                  required
                />
              </label>
              <button type = "submit" className = "btn-teal full-width">Start BYOK session</button>
            </form>
          )}

          {entryTab === "sandbox" && (
            <div className = "passport-form">
              <p className = "helper-note">
                Explore pre-loaded AWS EKS and GCP GKE clusters, scale worker nodes, and test GitOps rollbacks in browser memory without signing in.
              </p>
              <button type = "button" onClick = {enterSandbox} className = "btn-teal full-width">
                Open interactive sandbox
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className = "console-shell">
      <aside className = "side-rail">
        <div className = "rail-top">
          <div className = "brand-lockup">
            <span className = "brand-emblem">K8</span>
            <div>
              <strong>HarborPlane</strong>
              <span>Control Plane</span>
            </div>
          </div>

          <div className = "rail-actions">
            <button
              type = "button"
              className = "btn-teal full-width"
              onClick = {() => setDrawer(drawer === "cluster" ? null : "cluster")}
            >
              + Provision cluster
            </button>
            <button
              type = "button"
              className = "btn-outline full-width"
              onClick = {() => setDrawer(drawer === "deploy" ? null : "deploy")}
              disabled = {clusters.length === 0}
            >
              + Deploy workload
            </button>
          </div>

          <nav className = "rail-nav" aria-label = "Workspace views">
            <button
              type = "button"
              className = {activeTab === "overview" ? "rail-link active" : "rail-link"}
              onClick = {() => setActiveTab("overview")}
            >
              <span>Overview</span>
            </button>
            <button
              type = "button"
              className = {activeTab === "clusters" ? "rail-link active" : "rail-link"}
              onClick = {() => setActiveTab("clusters")}
            >
              <span>Clusters</span>
              <em>{clusters.length}</em>
            </button>
            <button
              type = "button"
              className = {activeTab === "gitops" ? "rail-link active" : "rail-link"}
              onClick = {() => setActiveTab("gitops")}
            >
              <span>Deployments</span>
              <em>{deployments.length}</em>
            </button>
            <button
              type = "button"
              className = {activeTab === "observability" ? "rail-link active" : "rail-link"}
              onClick = {() => setActiveTab("observability")}
            >
              <span>Health &amp; Audit</span>
              {alerts.length > 0 && <em className = "alert-pill">{alerts.length}</em>}
            </button>
            {mode === "auth" && (role === "super_admin" || role === "admin") && (
              <button
                type = "button"
                className = {activeTab === "rbac" ? "rail-link active" : "rail-link"}
                onClick = {() => setActiveTab("rbac")}
              >
                <span>Access Control</span>
              </button>
            )}
          </nav>
        </div>

        <div className = "rail-footer">
          <div className = "identity-box">
            <div className = "identity-line">
              <span className = "online-indicator" />
              <strong>{username}</strong>
            </div>
            <span className = "identity-role">{mode === "auth" ? role.replace("_", " ") : `${mode} session`}</span>
          </div>
          <button type = "button" onClick = {handleLogout} className = "btn-quiet full-width">
            Sign out
          </button>
        </div>
      </aside>

      <main className = "main-stage">
        <header className = "stage-header">
          <div>
            <h1>
              {activeTab === "overview" && "Fleet Overview"}
              {activeTab === "clusters" && "Kubernetes Clusters"}
              {activeTab === "gitops" && "GitOps Workloads"}
              {activeTab === "observability" && "Health Alerts & Audit Trail"}
              {activeTab === "rbac" && "Team Access Control"}
            </h1>
            <p>
              {mode === "sandbox" && "Sandbox environment · Changes persist locally in your browser"}
              {mode === "byok" && "Stateless BYOK mode · Terraform and Helm configs generated with your personal key"}
              {mode === "auth" && "Live organization control plane · Auto-syncing every 3 seconds"}
            </p>
          </div>
        </header>

        {error && <div className = "notice-error" role = "alert">{error}</div>}

        {drawer === "cluster" && (
          <section className = "panel drawer-panel">
            <div className = "panel-head">
              <h3>Provision New Cluster</h3>
              <button type = "button" className = "btn-quiet" onClick = {() => setDrawer(null)}>Close</button>
            </div>
            <form onSubmit = {handleCreateCluster} className = "grid-form">
              <label className = "control-field">
                <span>Cluster name</span>
                <input type = "text" placeholder = "e.g. prod-eu-west" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
              </label>
              <label className = "control-field">
                <span>Cloud provider</span>
                <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
                  <option value = "aws">AWS (EKS)</option>
                  <option value = "azure">Azure (AKS)</option>
                  <option value = "gcp">Google Cloud (GKE)</option>
                </select>
              </label>
              <label className = "control-field">
                <span>Region</span>
                <input type = "text" placeholder = "e.g. us-east-1" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
              </label>
              <div className = "form-action">
                <button type = "submit" className = "btn-teal">Create cluster</button>
              </div>
            </form>
          </section>
        )}

        {drawer === "deploy" && (
          <section className = "panel drawer-panel">
            <div className = "panel-head">
              <h3>Deploy GitOps Workload</h3>
              <button type = "button" className = "btn-quiet" onClick = {() => setDrawer(null)}>Close</button>
            </div>
            <form onSubmit = {handleDeploy} className = "grid-form deploy-grid">
              <label className = "control-field">
                <span>Target cluster</span>
                <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required>
                  <option value = "">Select cluster</option>
                  {clusters.map((c) => (
                    <option key = {c.id} value = {c.id}>
                      {c.name} ({c.provider.toUpperCase()})
                    </option>
                  ))}
                </select>
              </label>
              <label className = "control-field">
                <span>Application name</span>
                <input type = "text" placeholder = "e.g. billing-service" value = {appName} onChange = {(e) => setAppName(e.target.value)} required />
              </label>
              <label className = "control-field">
                <span>Git repository URL</span>
                <input type = "text" placeholder = "https://github.com/..." value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required />
              </label>
              <label className = "control-field">
                <span>Replicas</span>
                <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} />
              </label>
              <div className = "form-action">
                <button type = "submit" className = "btn-teal" disabled = {clusters.length === 0 || String(clusterId).length === 0}>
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
          <section className = "panel">
            <div className = "panel-head">
              <h3>Managed Clusters ({clusters.length})</h3>
              <span className = "badge-subtle">Terraform IaC</span>
            </div>

            {clusters.length === 0 ? (
              <div className = "empty-state-box">
                <p>No Kubernetes clusters are currently provisioned.</p>
                <button type = "button" className = "btn-outline" onClick = {() => setDrawer("cluster")}>
                  + Provision first cluster
                </button>
              </div>
            ) : (
              <div className = "table-wrap">
                <table className = "ledger-table">
                  <thead>
                    <tr>
                      <th>Cluster</th>
                      <th>Provider</th>
                      <th>Region</th>
                      <th>Status</th>
                      <th>Nodes</th>
                      <th>Monthly</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clusters.map((c) => (
                      <tr key = {c.id}>
                        <td data-label = "Cluster">
                          <strong>{c.name}</strong>
                          <span className = "cell-sub">Owner: {c.created_by}</span>
                        </td>
                        <td data-label = "Provider">
                          <span className = {`tag-cloud c-${c.provider}`}>{c.provider.toUpperCase()}</span>
                        </td>
                        <td data-label = "Region" className = "mono">{c.region}</td>
                        <td data-label = "Status">
                          <span className = {`tag-state st-${c.status.toLowerCase()}`}>{c.status}</span>
                        </td>
                        <td data-label = "Nodes" className = "mono">{c.nodes}</td>
                        <td data-label = "Monthly" className = "mono">${c.monthly_cost}</td>
                        <td data-label = "Actions">
                          <div className = "row-actions">
                            <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes + 1)} className = "btn-cell">+1</button>
                            <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes - 1)} disabled = {c.nodes <= 1} className = "btn-cell">-1</button>
                            <button type = "button" onClick = {() => handleViewTerraform(c.id)} className = "btn-cell">HCL</button>
                            <button type = "button" onClick = {() => handleDeleteCluster(c.id)} className = "btn-cell danger">Destroy</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tfCode && (
              <div className = "code-viewer">
                <div className = "code-viewer-bar">
                  <span>main.tf — Terraform HCL</span>
                  <button type = "button" onClick = {() => setTfCode("")} className = "btn-quiet">Close</button>
                </div>
                <pre>{tfCode}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "gitops") && (
          <section className = "panel">
            <div className = "panel-head">
              <h3>GitOps Workloads ({deployments.length})</h3>
              <span className = "badge-subtle">ArgoCD</span>
            </div>

            {deployments.length === 0 ? (
              <div className = "empty-state-box">
                <p>No applications have been deployed to a cluster yet.</p>
                {clusters.length > 0 && (
                  <button type = "button" className = "btn-outline" onClick = {() => setDrawer("deploy")}>
                    + Deploy first workload
                  </button>
                )}
              </div>
            ) : (
              <div className = "table-wrap">
                <table className = "ledger-table">
                  <thead>
                    <tr>
                      <th>Application</th>
                      <th>Cluster</th>
                      <th>Status</th>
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
                          <span className = "cell-sub">{d.repo_url}</span>
                        </td>
                        <td data-label = "Cluster" className = "mono">{clusterNameById[d.cluster_id] || `#${d.cluster_id}`}</td>
                        <td data-label = "Status">
                          <span className = {`tag-state st-${d.sync_status.toLowerCase()}`}>{d.sync_status}</span>
                        </td>
                        <td data-label = "Revision" className = "mono">v{d.revision}</td>
                        <td data-label = "Replicas" className = "mono">{d.replicas}</td>
                        <td data-label = "Actions">
                          <div className = "row-actions">
                            <button type = "button" onClick = {() => handleResync(d.id)} className = "btn-cell">Sync</button>
                            <button type = "button" onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1} className = "btn-cell">Rollback</button>
                            <button type = "button" onClick = {() => handleViewHelm(d.id)} className = "btn-cell">Helm</button>
                            <button type = "button" onClick = {() => handleViewPodLogs(d.id)} className = "btn-cell">Logs</button>
                            <button type = "button" onClick = {() => handleDeleteDeployment(d.id)} className = "btn-cell danger">Remove</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {helmYaml && (
              <div className = "code-viewer">
                <div className = "code-viewer-bar">
                  <span>values.yaml — Helm Chart</span>
                  <button type = "button" onClick = {() => setHelmYaml("")} className = "btn-quiet">Close</button>
                </div>
                <pre>{helmYaml}</pre>
              </div>
            )}

            {podLogs.length > 0 && (
              <div className = "code-viewer">
                <div className = "code-viewer-bar">
                  <span>Pod Health Output</span>
                  <button type = "button" onClick = {() => setPodLogs([])} className = "btn-quiet">Close</button>
                </div>
                <pre>{podLogs.join("\n")}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "observability") && (
          <div className = "telemetry-columns">
            <section className = "panel">
              <div className = "panel-head">
                <h3>Health Alerts ({alerts.length})</h3>
                <span className = "badge-subtle">Prometheus</span>
              </div>
              {alerts.length === 0 ? (
                <div className = "healthy-strip">
                  <span className = "online-indicator" />
                  <span>All active clusters operating within normal CPU, memory, and replica thresholds.</span>
                </div>
              ) : (
                <ul className = "feed-list">
                  {alerts.map((a, idx) => (
                    <li key = {idx} className = {`feed-alert sev-${a.severity.toLowerCase()}`}>
                      <div className = "feed-top">
                        <strong>{a.cluster}</strong>
                        <span>{a.severity}</span>
                      </div>
                      <p>{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className = "panel">
              <div className = "panel-head">
                <h3>Audit Trail ({logs.length})</h3>
                <span className = "badge-subtle">Recent events</span>
              </div>
              {logs.length === 0 ? (
                <p className = "empty-copy">No control plane actions recorded yet.</p>
              ) : (
                <ul className = "feed-list">
                  {logs.map((l) => (
                    <li key = {l.id} className = "feed-event">
                      <div className = "feed-top">
                        <strong>{l.action}</strong>
                        <span>{l.actor}</span>
                      </div>
                      <div className = "feed-target">{l.target}</div>
                      <time>{l.timestamp}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {mode === "auth" && role === "super_admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "panel">
            <div className = "panel-head">
              <h3>Organization Admins ({admins.length})</h3>
              <span className = "badge-subtle">Super Admin</span>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "grid-form account-grid">
              <label className = "control-field">
                <span>Admin username</span>
                <input type = "text" placeholder = "e.g. org_ops" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "control-field">
                <span>Password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "form-action">
                <button type = "submit" className = "btn-teal">Create admin</button>
              </div>
            </form>
            <div className = "table-wrap">
              <table className = "ledger-table">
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
                        <button type = "button" onClick = {() => handleDeleteManagedAccount(a.id)} className = "btn-cell danger">Revoke</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {mode === "auth" && role === "admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "panel">
            <div className = "panel-head">
              <h3>Workspace Members ({children.length})</h3>
              <span className = "badge-subtle">Admin</span>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "grid-form account-grid">
              <label className = "control-field">
                <span>Member username</span>
                <input type = "text" placeholder = "e.g. dev_priya" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "control-field">
                <span>Password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "form-action">
                <button type = "submit" className = "btn-teal">Add member</button>
              </div>
            </form>
            <div className = "table-wrap">
              <table className = "ledger-table">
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
                        <button type = "button" onClick = {() => handleDeleteManagedAccount(u.id)} className = "btn-cell danger">Remove</button>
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