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
  const [authMode, setAuthMode] = useState("login");
  const [openComposer, setOpenComposer] = useState(null);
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
        setError(data.detail || "Invalid username or password.");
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
      setError("Could not reach the platform server. Check that the backend is running.");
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
    setOpenComposer(null);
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
      setError("Lost connection to the platform server.");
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
      setOpenComposer(null);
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
        setError(data.detail || "Could not create cluster.");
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
      setOpenComposer(null);
      return;
    }
    const res = await fetch(`${API}/api/clusters`, {
      method : "POST",
      headers : authHeaders(),
      body : JSON.stringify({ name : cName, provider, region })
    });
    if (!res.ok) {
      const err = await res.json();
      setError(err.detail || "Could not create cluster.");
      return;
    }
    setCName("");
    setOpenComposer(null);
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
      setOpenComposer(null);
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
      setOpenComposer(null);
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
    setOpenComposer(null);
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
      <div className = "login-page">
        <div className = "login-layout">
          <div className = "login-intro">
            <div className = "logo-mark">
              <span className = "logo-square">K8</span>
              <span>CloudPlane</span>
            </div>
            <h1>Manage Kubernetes across AWS, Azure, and Google Cloud.</h1>
            <p className = "intro-text">
              Provision managed clusters, roll out applications with ArgoCD GitOps, and keep track of live cluster health and spend in one calm workspace.
            </p>

            <div className = "demo-box">
              <div>
                <strong>Want to look around first?</strong>
                <p>Open an interactive sandbox with pre-configured EKS and GKE clusters. Nothing is saved to a server.</p>
              </div>
              <button type = "button" onClick = {enterSandbox} className = "btn-secondary">
                Try interactive sandbox
              </button>
            </div>
          </div>

          <div className = "login-card">
            <div className = "auth-switcher" role = "tablist">
              <button
                type = "button"
                role = "tab"
                aria-selected = {authMode === "login"}
                className = {authMode === "login" ? "switch-btn active" : "switch-btn"}
                onClick = {() => { setAuthMode("login"); setError(""); }}
              >
                Team Sign In
              </button>
              <button
                type = "button"
                role = "tab"
                aria-selected = {authMode === "byok"}
                className = {authMode === "byok" ? "switch-btn active" : "switch-btn"}
                onClick = {() => { setAuthMode("byok"); setError(""); }}
              >
                Use Personal API Key
              </button>
            </div>

            {error && <div className = "error-box" role = "alert">{error}</div>}

            {authMode === "login" ? (
              <form onSubmit = {handleLogin} className = "clean-form">
                <div className = "form-heading">
                  <h2>Sign in to your organization</h2>
                  <p>Enter your Super Admin, Admin, or team member credentials.</p>
                </div>

                <label className = "field">
                  <span>Username</span>
                  <input
                    type = "text"
                    placeholder = "e.g. admin"
                    value = {authUser}
                    onChange = {(e) => setAuthUser(e.target.value)}
                    required
                  />
                </label>

                <label className = "field">
                  <span>Password</span>
                  <input
                    type = "password"
                    placeholder = "Enter your password"
                    value = {authPass}
                    onChange = {(e) => setAuthPass(e.target.value)}
                    required
                  />
                </label>

                <button type = "submit" className = "btn-primary btn-block">Sign in</button>
              </form>
            ) : (
              <form onSubmit = {handleStartByok} className = "clean-form">
                <div className = "form-heading">
                  <h2>Start a stateless BYOK session</h2>
                  <p>Your API key stays in your browser’s local storage and runs Terraform and Helm workflows without creating an account.</p>
                </div>

                <label className = "field">
                  <span>Personal API key</span>
                  <input
                    type = "password"
                    placeholder = "Minimum 8 characters"
                    value = {apiKeyInput}
                    onChange = {(e) => setApiKeyInput(e.target.value)}
                    required
                  />
                </label>

                <button type = "submit" className = "btn-primary btn-block">Continue with API key</button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className = "workspace">
      <header className = "top-nav">
        <div className = "top-nav-inner">
          <div className = "nav-left">
            <div className = "logo-mark">
              <span className = "logo-square">K8</span>
              <span>CloudPlane</span>
            </div>

            <nav className = "nav-links" aria-label = "Primary">
              <button
                type = "button"
                className = {activeTab === "overview" ? "nav-link active" : "nav-link"}
                onClick = {() => setActiveTab("overview")}
              >
                Overview
              </button>
              <button
                type = "button"
                className = {activeTab === "clusters" ? "nav-link active" : "nav-link"}
                onClick = {() => setActiveTab("clusters")}
              >
                Clusters <span className = "count-badge">{clusters.length}</span>
              </button>
              <button
                type = "button"
                className = {activeTab === "gitops" ? "nav-link active" : "nav-link"}
                onClick = {() => setActiveTab("gitops")}
              >
                Deployments <span className = "count-badge">{deployments.length}</span>
              </button>
              <button
                type = "button"
                className = {activeTab === "observability" ? "nav-link active" : "nav-link"}
                onClick = {() => setActiveTab("observability")}
              >
                Activity &amp; Alerts {alerts.length > 0 && <span className = "count-badge warn">{alerts.length}</span>}
              </button>
              {mode === "auth" && (role === "super_admin" || role === "admin") && (
                <button
                  type = "button"
                  className = {activeTab === "rbac" ? "nav-link active" : "nav-link"}
                  onClick = {() => setActiveTab("rbac")}
                >
                  Team Access
                </button>
              )}
            </nav>
          </div>

          <div className = "nav-right">
            <span className = "session-pill">
              <span className = "status-dot" />
              {username} · {mode === "auth" ? role.replace("_", " ") : mode}
            </span>
            <button type = "button" onClick = {handleLogout} className = "btn-quiet">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className = "page-container">
        <div className = "page-header">
          <div>
            <h1>
              {activeTab === "overview" && "Infrastructure Overview"}
              {activeTab === "clusters" && "Kubernetes Clusters"}
              {activeTab === "gitops" && "GitOps Deployments"}
              {activeTab === "observability" && "Activity & Health Alerts"}
              {activeTab === "rbac" && "Team & Organization Access"}
            </h1>
            <p className = "page-subtitle">
              {mode === "sandbox" && "Interactive sandbox mode — changes stay locally in this browser."}
              {mode === "byok" && "Stateless BYOK mode — generating Terraform and Helm configs with your personal key."}
              {mode === "auth" && "Connected to organization control plane."}
            </p>
          </div>

          <div className = "header-actions">
            <button
              type = "button"
              className = {openComposer === "cluster" ? "btn-secondary active-toggle" : "btn-secondary"}
              onClick = {() => setOpenComposer(openComposer === "cluster" ? null : "cluster")}
            >
              + New cluster
            </button>
            <button
              type = "button"
              className = {openComposer === "deploy" ? "btn-primary active-toggle" : "btn-primary"}
              onClick = {() => setOpenComposer(openComposer === "deploy" ? null : "deploy")}
              disabled = {clusters.length === 0}
            >
              + Deploy workload
            </button>
          </div>
        </div>

        {error && <div className = "error-box" role = "alert">{error}</div>}

        {openComposer === "cluster" && (
          <section className = "card composer-card">
            <div className = "card-header">
              <div>
                <h3>Provision a new Kubernetes cluster</h3>
                <p className = "card-subtitle">Starts with 2 worker nodes and generates Terraform configuration automatically.</p>
              </div>
              <button type = "button" className = "btn-quiet" onClick = {() => setOpenComposer(null)}>Cancel</button>
            </div>
            <form onSubmit = {handleCreateCluster} className = "horizontal-form">
              <label className = "field">
                <span>Cluster name</span>
                <input type = "text" placeholder = "e.g. prod-us-east" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
              </label>
              <label className = "field">
                <span>Cloud provider</span>
                <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
                  <option value = "aws">AWS (EKS)</option>
                  <option value = "azure">Azure (AKS)</option>
                  <option value = "gcp">Google Cloud (GKE)</option>
                </select>
              </label>
              <label className = "field">
                <span>Region</span>
                <input type = "text" placeholder = "e.g. us-east-1" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
              </label>
              <div className = "form-submit-cell">
                <button type = "submit" className = "btn-primary">Create cluster</button>
              </div>
            </form>
          </section>
        )}

        {openComposer === "deploy" && (
          <section className = "card composer-card">
            <div className = "card-header">
              <div>
                <h3>Deploy an application via ArgoCD</h3>
                <p className = "card-subtitle">Sync a Git repository onto an active cluster with configurable pod replicas.</p>
              </div>
              <button type = "button" className = "btn-quiet" onClick = {() => setOpenComposer(null)}>Cancel</button>
            </div>
            <form onSubmit = {handleDeploy} className = "horizontal-form deploy-cols">
              <label className = "field">
                <span>Target cluster</span>
                <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required>
                  <option value = "">Choose a cluster</option>
                  {clusters.map((c) => (
                    <option key = {c.id} value = {c.id}>
                      {c.name} ({c.provider.toUpperCase()})
                    </option>
                  ))}
                </select>
              </label>
              <label className = "field">
                <span>Application name</span>
                <input type = "text" placeholder = "e.g. checkout-api" value = {appName} onChange = {(e) => setAppName(e.target.value)} required />
              </label>
              <label className = "field">
                <span>Git repository URL</span>
                <input type = "text" placeholder = "https://github.com/..." value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required />
              </label>
              <label className = "field">
                <span>Replicas</span>
                <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} />
              </label>
              <div className = "form-submit-cell">
                <button type = "submit" className = "btn-primary" disabled = {clusters.length === 0 || String(clusterId).length === 0}>
                  Deploy app
                </button>
              </div>
            </form>
          </section>
        )}

        {activeTab === "overview" && (
          <TelemetryCharts clusters = {clusters} deployments = {deployments} metrics = {metrics} />
        )}

        {(activeTab === "overview" || activeTab === "clusters") && (
          <section className = "card">
            <div className = "card-header">
              <div>
                <h3>Clusters ({clusters.length})</h3>
                <p className = "card-subtitle">Scale worker nodes, inspect Terraform HCL, or decommission clusters</p>
              </div>
            </div>

            {clusters.length === 0 ? (
              <div className = "empty-box">
                <p>No clusters created yet.</p>
                <button type = "button" className = "btn-secondary" onClick = {() => setOpenComposer("cluster")}>
                  Create your first cluster
                </button>
              </div>
            ) : (
              <div className = "item-list">
                {clusters.map((c) => (
                  <div key = {c.id} className = "item-row">
                    <div className = "item-main">
                      <div className = "item-title-line">
                        <strong>{c.name}</strong>
                        <span className = {`provider-badge p-${c.provider}`}>{c.provider.toUpperCase()}</span>
                        <span className = {`state-pill s-${c.status.toLowerCase()}`}>{c.status}</span>
                      </div>
                      <div className = "item-meta">
                        <span>Region: {c.region}</span>
                        <span>Nodes: {c.nodes}</span>
                        <span>Est. cost: ${c.monthly_cost}/mo</span>
                        <span>Owner: {c.created_by}</span>
                      </div>
                    </div>

                    <div className = "item-actions">
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes + 1)} className = "btn-table">+ Node</button>
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes - 1)} disabled = {c.nodes <= 1} className = "btn-table">- Node</button>
                      <button type = "button" onClick = {() => handleViewTerraform(c.id)} className = "btn-table">Terraform</button>
                      <button type = "button" onClick = {() => handleDeleteCluster(c.id)} className = "btn-table danger">Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tfCode && (
              <div className = "code-panel">
                <div className = "code-panel-head">
                  <span>Terraform Configuration (main.tf)</span>
                  <button type = "button" onClick = {() => setTfCode("")} className = "btn-quiet">Close</button>
                </div>
                <pre>{tfCode}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "gitops") && (
          <section className = "card">
            <div className = "card-header">
              <div>
                <h3>GitOps Deployments ({deployments.length})</h3>
                <p className = "card-subtitle">Manage ArgoCD sync revisions, Helm values, and live pod logs</p>
              </div>
            </div>

            {deployments.length === 0 ? (
              <div className = "empty-box">
                <p>No applications deployed yet.</p>
                {clusters.length > 0 && (
                  <button type = "button" className = "btn-secondary" onClick = {() => setOpenComposer("deploy")}>
                    Deploy your first workload
                  </button>
                )}
              </div>
            ) : (
              <div className = "item-list">
                {deployments.map((d) => (
                  <div key = {d.id} className = "item-row">
                    <div className = "item-main">
                      <div className = "item-title-line">
                        <strong>{d.app_name}</strong>
                        <span className = "rev-badge">Rev {d.revision}</span>
                        <span className = {`state-pill s-${d.sync_status.toLowerCase()}`}>{d.sync_status}</span>
                      </div>
                      <div className = "item-meta">
                        <span>Cluster: {clusterNameById[d.cluster_id] || `#${d.cluster_id}`}</span>
                        <span>Replicas: {d.replicas}</span>
                        <span className = "repo-link">{d.repo_url}</span>
                      </div>
                    </div>

                    <div className = "item-actions">
                      <button type = "button" onClick = {() => handleResync(d.id)} className = "btn-table">Re-sync</button>
                      <button type = "button" onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1} className = "btn-table">Rollback</button>
                      <button type = "button" onClick = {() => handleViewHelm(d.id)} className = "btn-table">Helm</button>
                      <button type = "button" onClick = {() => handleViewPodLogs(d.id)} className = "btn-table">Logs</button>
                      <button type = "button" onClick = {() => handleDeleteDeployment(d.id)} className = "btn-table danger">Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {helmYaml && (
              <div className = "code-panel">
                <div className = "code-panel-head">
                  <span>Helm values.yaml</span>
                  <button type = "button" onClick = {() => setHelmYaml("")} className = "btn-quiet">Close</button>
                </div>
                <pre>{helmYaml}</pre>
              </div>
            )}

            {podLogs.length > 0 && (
              <div className = "code-panel">
                <div className = "code-panel-head">
                  <span>Pod Health Logs</span>
                  <button type = "button" onClick = {() => setPodLogs([])} className = "btn-quiet">Close</button>
                </div>
                <pre>{podLogs.join("\n")}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "observability") && (
          <div className = "two-col-grid">
            <section className = "card">
              <div className = "card-header">
                <div>
                  <h3>Health Alerts ({alerts.length})</h3>
                  <p className = "card-subtitle">Automated checks for CPU, memory, and high availability</p>
                </div>
              </div>
              {alerts.length === 0 ? (
                <div className = "all-clear">
                  <span className = "status-dot" />
                  <span>All active clusters are healthy and operating within normal thresholds.</span>
                </div>
              ) : (
                <ul className = "clean-list">
                  {alerts.map((a, idx) => (
                    <li key = {idx} className = {`alert-row a-${a.severity.toLowerCase()}`}>
                      <div className = "alert-row-top">
                        <strong>{a.cluster}</strong>
                        <span>{a.severity}</span>
                      </div>
                      <p>{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className = "card">
              <div className = "card-header">
                <div>
                  <h3>Recent Activity ({logs.length})</h3>
                  <p className = "card-subtitle">Audit log of cluster and deployment actions</p>
                </div>
              </div>
              {logs.length === 0 ? (
                <p className = "muted-empty">No recent activity recorded yet.</p>
              ) : (
                <ul className = "clean-list">
                  {logs.map((l) => (
                    <li key = {l.id} className = "log-row">
                      <div className = "log-row-top">
                        <strong>{l.action}</strong>
                        <span>by {l.actor}</span>
                      </div>
                      <div className = "log-target">{l.target}</div>
                      <time>{l.timestamp}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {mode === "auth" && role === "super_admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "card">
            <div className = "card-header">
              <div>
                <h3>Organization Admins ({admins.length})</h3>
                <p className = "card-subtitle">Create or remove tenant administrators</p>
              </div>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "horizontal-form account-cols">
              <label className = "field">
                <span>Admin username</span>
                <input type = "text" placeholder = "e.g. org_platform" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "field">
                <span>Temporary password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "form-submit-cell">
                <button type = "submit" className = "btn-primary">Add admin</button>
              </div>
            </form>
            <div className = "item-list">
              {admins.map((a) => (
                <div key = {a.id} className = "item-row">
                  <div className = "item-main">
                    <strong>{a.username}</strong>
                    <div className = "item-meta">
                      <span>{a.child_count} child accounts</span>
                      <span>{a.cluster_count} clusters</span>
                    </div>
                  </div>
                  <div className = "item-actions">
                    <button type = "button" onClick = {() => handleDeleteManagedAccount(a.id)} className = "btn-table danger">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {mode === "auth" && role === "admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "card">
            <div className = "card-header">
              <div>
                <h3>Team Member Accounts ({children.length})</h3>
                <p className = "card-subtitle">Manage members who can deploy and scale inside your workspace</p>
              </div>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "horizontal-form account-cols">
              <label className = "field">
                <span>Member username</span>
                <input type = "text" placeholder = "e.g. dev_alex" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              </label>
              <label className = "field">
                <span>Temporary password</span>
                <input type = "password" placeholder = "Minimum 4 characters" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              </label>
              <div className = "form-submit-cell">
                <button type = "submit" className = "btn-primary">Add member</button>
              </div>
            </form>
            <div className = "item-list">
              {children.map((u) => (
                <div key = {u.id} className = "item-row">
                  <div className = "item-main">
                    <strong>{u.username}</strong>
                    <div className = "item-meta">
                      <span>Workspace member</span>
                    </div>
                  </div>
                  <div className = "item-actions">
                    <button type = "button" onClick = {() => handleDeleteManagedAccount(u.id)} className = "btn-table danger">Remove</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}