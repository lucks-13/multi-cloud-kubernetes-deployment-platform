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
      <div className = "gateway-canvas">
        <div className = "gateway-container">
          <div className = "gateway-editorial">
            <div className = "status-ribbon">
              <span className = "live-dot" />
              <span>KUBERNETES FLEET ORCHESTRATOR · v2.4</span>
            </div>
            <h1>Declarative Multi-Cloud Infrastructure Control Plane.</h1>
            <p className = "lead-copy">
              Provision Terraform-backed EKS, AKS, and GKE clusters, reconcile ArgoCD GitOps manifests, and inspect live Prometheus telemetry from one unified surface.
            </p>

            <div className = "architecture-strip">
              <div className = "arch-node">
                <span className = "mono-tag">IAC ENGINE</span>
                <strong>Terraform HCL</strong>
                <span>AWS · Azure · GCP</span>
              </div>
              <div className = "arch-node">
                <span className = "mono-tag">CONTINUOUS SYNC</span>
                <strong>ArgoCD + Helm</strong>
                <span>Zero-drift rollbacks</span>
              </div>
              <div className = "arch-node">
                <span className = "mono-tag">OBSERVABILITY</span>
                <strong>Prometheus + Loki</strong>
                <span>SLA &amp; pod log streams</span>
              </div>
            </div>

            <div className = "sandbox-callout">
              <div>
                <span className = "mono-tag">INSTANT SANDBOX</span>
                <h3>Explore Pre-Loaded Multi-Cloud Topology</h3>
                <p>Interactive EKS &amp; GKE clusters with live node scaling, FinOps cost modeling, and GitOps rollbacks in browser memory.</p>
              </div>
              <button type = "button" onClick = {enterSandbox} className = "btn-contrast">
                Launch Sandbox →
              </button>
            </div>
          </div>

          <div className = "gateway-console">
            {error && <div className = "alert-banner" role = "alert">{error}</div>}

            <section className = "surface-card">
              <div className = "surface-head">
                <div>
                  <span className = "mono-tag">01 · ENTERPRISE RBAC</span>
                  <h2>Organization Workspace</h2>
                </div>
                <span className = "mono-muted">JWT</span>
              </div>
              <form onSubmit = {handleLogin} className = "form-stack">
                <label className = "input-group">
                  <span>Account Username</span>
                  <input type = "text" placeholder = "admin" value = {authUser} onChange = {(e) => setAuthUser(e.target.value)} required />
                </label>
                <label className = "input-group">
                  <span>Password</span>
                  <input type = "password" placeholder = "••••••••" value = {authPass} onChange = {(e) => setAuthPass(e.target.value)} required />
                </label>
                <button type = "submit" className = "btn-contrast full-w">Sign In to Control Plane</button>
              </form>
            </section>

            <section className = "surface-card">
              <div className = "surface-head">
                <div>
                  <span className = "mono-tag">02 · STATELESS BYOK</span>
                  <h2>Bring Your Own Key</h2>
                </div>
                <span className = "mono-muted">LOCAL</span>
              </div>
              <p className = "card-desc">Execute stateless Terraform &amp; Helm generators using a personal key stored locally in your browser.</p>
              <form onSubmit = {handleStartByok} className = "form-stack">
                <label className = "input-group">
                  <span>Personal API Key (min 8 chars)</span>
                  <input type = "password" placeholder = "sk-k8s-••••••••" value = {apiKeyInput} onChange = {(e) => setApiKeyInput(e.target.value)} required />
                </label>
                <button type = "submit" className = "btn-subtle full-w">Initialize BYOK Session</button>
              </form>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className = "studio-shell">
      <header className = "command-bar">
        <div className = "brand-cluster">
          <div className = "brand-glyph" aria-hidden = "true">
            <span />
            <span />
          </div>
          <div>
            <h1>KubePlane</h1>
            <span className = "brand-meta">Multi-Cloud Orchestrator</span>
          </div>
        </div>

        <nav className = "segmented-nav" aria-label = "Control Plane Sections">
          <button
            type = "button"
            className = {activeTab === "overview" ? "seg-item active" : "seg-item"}
            onClick = {() => setActiveTab("overview")}
          >
            Overview
          </button>
          <button
            type = "button"
            className = {activeTab === "clusters" ? "seg-item active" : "seg-item"}
            onClick = {() => setActiveTab("clusters")}
          >
            Clusters <em>{clusters.length}</em>
          </button>
          <button
            type = "button"
            className = {activeTab === "gitops" ? "seg-item active" : "seg-item"}
            onClick = {() => setActiveTab("gitops")}
          >
            GitOps <em>{deployments.length}</em>
          </button>
          <button
            type = "button"
            className = {activeTab === "observability" ? "seg-item active" : "seg-item"}
            onClick = {() => setActiveTab("observability")}
          >
            Telemetry {alerts.length > 0 && <em className = "warn">{alerts.length}</em>}
          </button>
          {mode === "auth" && (role === "super_admin" || role === "admin") && (
            <button
              type = "button"
              className = {activeTab === "rbac" ? "seg-item active" : "seg-item"}
              onClick = {() => setActiveTab("rbac")}
            >
              Access
            </button>
          )}
        </nav>

        <div className = "session-cluster">
          <span className = {`mode-badge mode-${mode}`}>{mode}</span>
          <span className = "session-user">{username} <small>({role})</small></span>
          <button type = "button" onClick = {handleLogout} className = "btn-quiet">Sign out</button>
        </div>
      </header>

      <main className = "studio-canvas">
        {error && <div className = "alert-banner" role = "alert">{error}</div>}

        {activeTab === "overview" && (
          <>
            <TelemetryCharts clusters = {clusters} deployments = {deployments} metrics = {metrics} />

            <div className = "action-workbench">
              <section className = "surface-card">
                <div className = "surface-head">
                  <div>
                    <span className = "mono-tag">TERRAFORM PROVISIONER</span>
                    <h2>Provision Kubernetes Cluster</h2>
                  </div>
                  <span className = "mono-muted">HCL</span>
                </div>
                <form onSubmit = {handleCreateCluster} className = "workbench-form">
                  <input type = "text" placeholder = "Cluster name (e.g. eks-prod-01)" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
                  <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
                    <option value = "aws">AWS (EKS)</option>
                    <option value = "azure">Azure (AKS)</option>
                    <option value = "gcp">GCP (GKE)</option>
                  </select>
                  <input type = "text" placeholder = "Region (e.g. us-east-1)" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
                  <button type = "submit" className = "btn-contrast">Apply Infrastructure</button>
                </form>
              </section>

              <section className = "surface-card">
                <div className = "surface-head">
                  <div>
                    <span className = "mono-tag">ARGOCD PIPELINE</span>
                    <h2>Deploy GitOps Workload</h2>
                  </div>
                  <span className = "mono-muted">HELM</span>
                </div>
                <form onSubmit = {handleDeploy} className = "workbench-form">
                  <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required>
                    <option value = "">Select Target Cluster</option>
                    {clusters.map((c) => (
                      <option key = {c.id} value = {c.id}>
                        {c.name} ({c.provider.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  <input type = "text" placeholder = "Workload name" value = {appName} onChange = {(e) => setAppName(e.target.value)} required />
                  <input type = "text" placeholder = "Git repository URL" value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required />
                  <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} aria-label = "Replicas" />
                  <button type = "submit" className = "btn-contrast" disabled = {clusters.length === 0 || String(clusterId).length === 0}>
                    Sync Workload
                  </button>
                </form>
              </section>
            </div>
          </>
        )}

        {(activeTab === "overview" || activeTab === "clusters") && (
          <section className = "surface-card">
            <div className = "surface-head">
              <div>
                <span className = "mono-tag">MANAGED FLEET</span>
                <h2>Kubernetes Clusters ({clusters.length})</h2>
              </div>
              <span className = "mono-muted">MULTI-CLOUD</span>
            </div>

            {clusters.length === 0 ? (
              <p className = "empty-note">No clusters active. Provision an EKS, AKS, or GKE cluster to begin.</p>
            ) : (
              <div className = "fleet-grid">
                {clusters.map((c) => (
                  <article key = {c.id} className = "fleet-item">
                    <div className = "fleet-top">
                      <div>
                        <span className = {`cloud-pill cloud-${c.provider}`}>{c.provider.toUpperCase()}</span>
                        <h3>{c.name}</h3>
                      </div>
                      <span className = {`state-badge state-${c.status.toLowerCase()}`}>
                        <i /> {c.status}
                      </span>
                    </div>

                    <div className = "fleet-specs">
                      <div><span>Region</span><strong>{c.region}</strong></div>
                      <div><span>Nodes</span><strong>{c.nodes} workers</strong></div>
                      <div><span>Monthly</span><strong>${c.monthly_cost}</strong></div>
                      <div><span>Owner</span><strong>{c.created_by}</strong></div>
                    </div>

                    <div className = "fleet-controls">
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes + 1)} className = "btn-micro">+ Node</button>
                      <button type = "button" onClick = {() => handleScaleCluster(c.id, c.nodes - 1)} disabled = {c.nodes <= 1} className = "btn-micro">- Node</button>
                      <button type = "button" onClick = {() => handleViewTerraform(c.id)} className = "btn-micro btn-code">HCL</button>
                      <button type = "button" onClick = {() => handleDeleteCluster(c.id)} className = "btn-micro btn-remove">Destroy</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {tfCode && (
              <div className = "terminal-drawer">
                <div className = "terminal-bar">
                  <div className = "terminal-dots"><span /><span /><span /></div>
                  <span className = "terminal-title">main.tf — Terraform HCL</span>
                  <button type = "button" onClick = {() => setTfCode("")} className = "btn-micro">Close</button>
                </div>
                <pre>{tfCode}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "gitops") && (
          <section className = "surface-card">
            <div className = "surface-head">
              <div>
                <span className = "mono-tag">CONTINUOUS DELIVERY</span>
                <h2>GitOps Workloads ({deployments.length})</h2>
              </div>
              <span className = "mono-muted">ARGOCD</span>
            </div>

            {deployments.length === 0 ? (
              <p className = "empty-note">No workloads deployed. Attach a Git repository to a target cluster above.</p>
            ) : (
              <div className = "fleet-grid">
                {deployments.map((d) => (
                  <article key = {d.id} className = "fleet-item">
                    <div className = "fleet-top">
                      <div>
                        <span className = "cloud-pill cloud-rev">REV {d.revision}</span>
                        <h3>{d.app_name}</h3>
                      </div>
                      <span className = {`state-badge state-${d.sync_status.toLowerCase()}`}>
                        <i /> {d.sync_status}
                      </span>
                    </div>

                    <div className = "fleet-specs">
                      <div><span>Cluster</span><strong>{clusterNameById[d.cluster_id] || `#${d.cluster_id}`}</strong></div>
                      <div><span>Replicas</span><strong>{d.replicas} pods</strong></div>
                      <div className = "span-2"><span>Repository</span><strong className = "ellipsis">{d.repo_url}</strong></div>
                    </div>

                    <div className = "fleet-controls">
                      <button type = "button" onClick = {() => handleResync(d.id)} className = "btn-micro">Re-Sync</button>
                      <button type = "button" onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1} className = "btn-micro">Rollback</button>
                      <button type = "button" onClick = {() => handleViewHelm(d.id)} className = "btn-micro btn-code">values.yaml</button>
                      <button type = "button" onClick = {() => handleViewPodLogs(d.id)} className = "btn-micro btn-code">Pod Logs</button>
                      <button type = "button" onClick = {() => handleDeleteDeployment(d.id)} className = "btn-micro btn-remove">Remove</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {helmYaml && (
              <div className = "terminal-drawer">
                <div className = "terminal-bar">
                  <div className = "terminal-dots"><span /><span /><span /></div>
                  <span className = "terminal-title">values.yaml — Helm Chart</span>
                  <button type = "button" onClick = {() => setHelmYaml("")} className = "btn-micro">Close</button>
                </div>
                <pre>{helmYaml}</pre>
              </div>
            )}

            {podLogs.length > 0 && (
              <div className = "terminal-drawer">
                <div className = "terminal-bar">
                  <div className = "terminal-dots"><span /><span /><span /></div>
                  <span className = "terminal-title">loki-stream — Pod Health Output</span>
                  <button type = "button" onClick = {() => setPodLogs([])} className = "btn-micro">Close</button>
                </div>
                <pre>{podLogs.join("\n")}</pre>
              </div>
            )}
          </section>
        )}

        {(activeTab === "overview" || activeTab === "observability") && (
          <div className = "action-workbench">
            <section className = "surface-card">
              <div className = "surface-head">
                <div>
                  <span className = "mono-tag">SLA THRESHOLDS</span>
                  <h2>Prometheus Alerts ({alerts.length})</h2>
                </div>
                <span className = "mono-muted">LIVE</span>
              </div>
              {alerts.length === 0 ? (
                <div className = "healthy-banner">
                  <span className = "live-dot" />
                  <span>All active clusters operating within normal CPU, Memory, and HA thresholds.</span>
                </div>
              ) : (
                <ul className = "stream-list">
                  {alerts.map((a, idx) => (
                    <li key = {idx} className = {`stream-alert sev-${a.severity.toLowerCase()}`}>
                      <div className = "stream-head">
                        <strong>{a.cluster}</strong>
                        <span className = "mono-tag">{a.severity}</span>
                      </div>
                      <p>{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className = "surface-card">
              <div className = "surface-head">
                <div>
                  <span className = "mono-tag">IMMUTABLE TRAIL</span>
                  <h2>Control Plane Audit Log ({logs.length})</h2>
                </div>
                <span className = "mono-muted">EVENTS</span>
              </div>
              {logs.length === 0 ? (
                <p className = "empty-note">No control plane mutations recorded yet.</p>
              ) : (
                <ul className = "stream-list">
                  {logs.map((l) => (
                    <li key = {l.id} className = "stream-event">
                      <div className = "stream-head">
                        <span className = "event-verb">{l.action}</span>
                        <span className = "mono-muted">{l.actor}</span>
                      </div>
                      <div className = "event-target">{l.target}</div>
                      <time className = "event-time">{l.timestamp}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {mode === "auth" && role === "super_admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "surface-card">
            <div className = "surface-head">
              <div>
                <span className = "mono-tag">ORGANIZATION TENANCY</span>
                <h2>Super Admin — Tenant Admins ({admins.length})</h2>
              </div>
              <span className = "mono-muted">RBAC</span>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "workbench-form compact">
              <input type = "text" placeholder = "Admin username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              <button type = "submit" className = "btn-contrast">Provision Admin</button>
            </form>
            <ul className = "rbac-list">
              {admins.map((a) => (
                <li key = {a.id} className = "rbac-row">
                  <div>
                    <strong>{a.username}</strong>
                    <span className = "mono-muted"> · {a.child_count} child users · {a.cluster_count} clusters</span>
                  </div>
                  <button type = "button" onClick = {() => handleDeleteManagedAccount(a.id)} className = "btn-micro btn-remove">Revoke</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {mode === "auth" && role === "admin" && (activeTab === "overview" || activeTab === "rbac") && (
          <section className = "surface-card">
            <div className = "surface-head">
              <div>
                <span className = "mono-tag">TEAM MEMBERS</span>
                <h2>Admin — Child Accounts ({children.length})</h2>
              </div>
              <span className = "mono-muted">RBAC</span>
            </div>
            <form onSubmit = {handleCreateManagedAccount} className = "workbench-form compact">
              <input type = "text" placeholder = "Child username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
              <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
              <button type = "submit" className = "btn-contrast">Create Member</button>
            </form>
            <ul className = "rbac-list">
              {children.map((u) => (
                <li key = {u.id} className = "rbac-row">
                  <div>
                    <strong>{u.username}</strong>
                    <span className = "mono-muted"> · Workspace Member</span>
                  </div>
                  <button type = "button" onClick = {() => handleDeleteManagedAccount(u.id)} className = "btn-micro btn-remove">Remove</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}