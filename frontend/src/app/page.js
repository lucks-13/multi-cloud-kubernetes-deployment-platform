"use client";
import { useEffect, useState } from "react";
import { usePlatformStore } from "@/store/usePlatformStore";
import { buildSandboxHcl, buildSandboxHelm, buildSandboxLogs, computeSandboxTelemetry, estimateSandboxCost } from "@/data/mockSandbox";
import next from "next";
import { create } from "zustand";

const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export default function Dashboard() {
  const {
    mode, token, username, role, byokKey, admins, children, clusters, deployments, metrics, logs, alerts, setAuth, enterSandbox, enterByok, clearSession, setTelemetry
  } = usePlatformStore();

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
        logs: nextLogs,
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
    if (mode === "sandbox" || mode === "byok"){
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
        ...data.cluster,
        status : "ACTIVE",
        created_by : "byok-user"
      };
      const nextLogs = [
        {
          id : Date.now() + 1,
          actor : "byok-user",
          action : "BYOK_TERRAFORM_APPLY",
          target : `${newCluster.name} ( ${newCluster.provider} )`,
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
          id: Date.now(),
          actor: username,
          action: "CLUSTER_SCALED",
          target: `${target.name} -> ${nodes} nodes`,
          timestamp: new Date().toISOString(),
        },
        ...logs,
      ].slice(0, 15);
      syncLocalState(nextClusters, deployments, nextLogs);
      return;
    }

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
      const nextLogs = target ? [{ id: Date.now(), actor: username, action: "TERRAFORM_DESTROY", target: target.name, timestamp: new Date().toISOString(), }, ...logs, ].slice(0, 15) : logs;
      syncLocalState(nextClusters, nextDeployments, nextLogs);
      return;
    }
    await fetch(`${API}/api/clusters/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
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
        body : JSON.stringify({ cluster_name : targetCluster.name, app_name : appName, repo_url : repoUrl, replicas : Number(replicas)})});
        const data = await res.json();
        if (!res.ok) {
          setError(data.detail || "BYOK deployment failed");
          return;
        }
        const newDep = {
          id : Date.now(),
          cluster_id : targetCluster.id,
          app_name : data.deployment.app_name,
          repo_url : data.deployment.repo_url,
          replicas : data.deployment.replicas,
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
        setHelmYaml(data.helm_values);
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
      const nextDeployments = deployments.map((d) => d.id === id ? {...d, revision : nextRev, sync_status : "SYNCED" } : d );
      const nextLogs = [
        {
          id : Date.now(),
          actor : username,
          action : "ARGOCD_RESYNC",
          target : `${target.app_name} ( rev ${nextRev} )`,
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
    const res = await fetch(`${API}/api/deployments/${id}/rollback`,{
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

  if (!mode) {
    return (
      <main>
        <h1>Muti Cloud Kubernetes Deployment Platform</h1>
        <p>Manage AWS EKS, Azure AKS and GCP GKE workspaces.</p>
        {error && <p>{error}</p>}
        <hr />
        <h2>1. Organization Login</h2>
        <p>Sign in with your Super Admin, Admin or Child Account.</p>
        <form onSubmit = {handleLogin}>
          <input type = "text" placeholder = "Username" value = {authUser} onChange = {(e) => setAuthUser(e.target.value)} required />
          <input type = "password" placeholder = "Password" value = {authPass} onChange = {(e) => setAuthPass(e.target.value)} required />
          <button type = "submit">Login</button>
        </form>
        <hr />
        <h2>2. Sample Sandbox</h2>
        <p>Explore pre loaded clusters and GitOps pipeline.</p>
        <button type="button" onClick={enterSandbox}>Launch Sample Sandbox</button>
        <hr />
        <h2>3. Bring Your Own API Key ( BYOK )</h2>
        <p>Run stateless Terraform &amp; Helm workflows using your own personal key stored locally in your browser.</p>
        <form onSubmit = {handleStartByok}>
          <input type = "password" placeholder = "Enter your API key" value = {apiKeyInput} onChange = {(e) => setApiKeyInput(e.target.value)} required />
          <button type="submit">Start BYOK Session</button>
        </form>
      </main>
    );
  }

  return (
    <main>
      <h1>Muti Cloud Kubernetes Deployment Platform</h1>
      <p>
        Signed in as : <strong>{username}</strong> ({role.toUpperCase()}){" "}
        <button onClick = {handleLogout}>Exit / Logout</button>
      </p>
      {error && <p>{error}</p>}
      {mode === "auth" && role === "super_admin" && (
        <>
        <hr />
        <h2>Super Admin - Manage Admins ({admins.length})</h2>
          <form onSubmit = {handleCreateManagedAccount}>
            <input type = "text" placeholder = "New Admin Username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
            <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
            <button type = "submit">Create Admin</button> 
          </form>
          <ul>
            {admins.map((a) => (
              <li key = {a.id}>
                <strong>{a.username}</strong> | Children : {a.child_count} | Clusters : {a.cluster_count}{" "}
                <button onClick = {() => handleDeleteManagedAccount(a.id)}>Delete Admin</button>
              </li>
            ))}
          </ul>
        </>
      )}

      {mode === "auth" && role === "admin" && (
        <>
          <hr />
          <h2>Admin Manage Child Accounts ({children.length})</h2>
          <form onSubmit = {handleCreateManagedAccount}>
            <input type = "text" placeholder = "New Child Username" value = {newAccountUser} onChange = {(e) => setNewAccountUser(e.target.value)} required />
            <input type = "password" placeholder = "Password" value = {newAccountPass} onChange = {(e) => setNewAccountPass(e.target.value)} required />
            <button type = "submit">Create Child Account</button>
          </form>
          <ul>
            {children.map((u) => (
              <li key = {u.id}>
                <strong>{u.username}</strong> (Child User){" "}
                <button onClick={() => handleDeleteManagedAccount(u.id)}>Remove Child</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <hr />
      <h2>Provision Cluster</h2>
      <form onSubmit = {handleCreateCluster}>
        <input type = "text" placeholder = "Cluster name" value = {cName} onChange = {(e) => setCName(e.target.value)} required />
        <select value = {provider} onChange = {(e) => setProvider(e.target.value)}>
          <option value = "aws">AWS ( EKS )</option>
          <option value = "azure">Azure ( AKS )</option>
          <option value = "gcp">GCP ( GKE )</option>
        </select>
        <input type = "text" placeholder = "Region" value = {region} onChange = {(e) => setRegion(e.target.value)} required />
        <button type = "submit">Create Cluster</button>
      </form>
      <hr />
      <h2>Deploy Workload</h2>
      <form onSubmit = {handleDeploy}>
        <select value = {clusterId} onChange = {(e) => setClusterId(e.target.value)} required >
          <option value = "">Select Cluster</option>
          {clusters.map((c) => (
            <option key = {c.id} value = {c.id}>
              {c.name} ({c.provider})
            </option>
          ))}
        </select>
        <input type = "text" placeholder = "App Name" value = {appName} onChange = {(e) => setAppName(e.target.value)} required/>
        <input type = "text" placeholder = "Repo URL" value = {repoUrl} onChange = {(e) => setRepoUrl(e.target.value)} required/>
        <input type = "number" min = "1" max = "20" value = {replicas} onChange = {(e) => setReplicas(e.target.value)} />
        <button type = "submit" disabled = {clusters.length === 0 || String(clusterId).length === 0}>Deploy App</button>
      </form>
      <hr />
      <h2>Clusters ({clusters.length})</h2>
      <ul>
        {clusters.map((c) => (
          <li key = {c.id}>
            {c.name} | {c.provider.toUpperCase()} | {c.region} | Status : {c.status} | Nodes : {c.nodes} | Cost : ${c.monthly_cost} / mo | By : {c.created_by}{" "}
            <button onClick = {() => handleScaleCluster(c.id, c.nodes + 1)}>+ Node</button>
            <button onClick = {() => handleScaleCluster(c.id, c.nodes - 1)}>- Node</button>
            <button onClick = {() => handleViewTerraform(c.id)}>Terraform HCL</button>
            <button onClick = {() => handleDeleteCluster(c.id)}>Delete</button>
          </li>
        ))}
      </ul>
      {tfCode && (
        <div>
          <h3>Generated Terraform Configuration</h3>
          <pre>{tfCode}</pre>
          <button onClick = {() => setTfCode("")}>Close HCL</button>
        </div>
      )}
      <hr />
      <h2>Deployments ({deployments.length})</h2>
      <ul>
        {deployments.map((d) => (
          <li key = {d.id}>
            {d.app_name} | Replicas : {d.replicas} | Rev : {d.revision} | Repo : {d.repo_url} | Sync : {d.sync_status}{" "}
            <button onClick = {() => handleResync(d.id)}>Re Sync</button>
            <button onClick = {() => handleRollback(d.id)} disabled = {d.revision <= 1}>Rollback</button>
            <button onClick = {() => handleViewHelm(d.id)}>Helm values</button>
            <button onClick = {() => handleDeleteDeployment(d.id)}>Remove</button>
          </li>
        ))}
      </ul>
      {helmYaml && (
        <div>
          <h3>Helm values.yaml</h3>
          <pre>{podLogs.join("\n")}</pre>
          <button onClick = {() => setPodLogs([])}>Close Logs</button>
        </div>
      )}
      <hr />
      <h2>Metrics</h2>
      <ul>
        {metrics.map((m) => (
          <li key = {m.cluster_name}>
            {m.cluster_name} | CPU : {m.cpu_percent} % | Memory : {memory_percent} % | Pods : {m.running_pods}
          </li>
        ))}
      </ul>
      <hr />
      <h2>Control Plane Audit Logs</h2>
      <ul>
        {logs.map((l) => (
          <li key = {l.id}>
            [{l.timestamp}] ({l.actor}) {l.action} - {l.target}
          </li>
        ))}
      </ul>
      <hr />
      <h2>Prometheus Alerts ({alerts.length})</h2>
      {alerts.length === 0 ? (
        <p>All active clusters operating within normal SLA thresholds.</p>
      ) : (

      )
    }

    </main>
  )
  

  return (
    <main>
      <h1>Muti Cloud Kubernetes Deployment Platform</h1>
      <p>
        Logged in as : <strong>{username}</strong>
        <button onClick={handleLogout}>Logout</button>
      </p>
      {error && <p>{error}</p>}
      <hr />
      <h2>Provision Cluster</h2>
      <form onSubmit={handleCreateCluster}>
        <input type="text" placeholder="Cluster name" value={cName} onChange={(e) => setCName(e.target.value)} required />
        <select value={provider} onChange={ (e) => setProvider(e.target.value)}>
          <option value="aws">AWS ( EKS )</option>
          <option value="azure">Azure ( AKS )</option>
          <option value="gcp">GCP ( GKE )</option>
        </select>
        <input type="text" placeholder="Region" value={region} onChange={ (e) => setRegion(e.target.value)} required />
        <button type="submit">Create Cluster</button>
      </form>
      <hr />
      <h2>Deploy Workload</h2>
      <form onSubmit={handleDeploy}>
        <select value={clusterId} onChange={ (e) => setClusterId(e.target.value)} required>
          <option value="">Select Cluster</option>
          {clusters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ( {c.provider} )
            </option>
          ))}
        </select>
        <input type="text" placeholder="App name" value={appName} onChange={ (e) => setAppName(e.target.value)} required />
        <input type="text" placeholder="Repo URL" value={repoUrl} onChange={ (e) => setRepoUrl(e.target.value)} required />
        <input type="number" min="1" max="20" value={replicas} onChange={ (e) => setReplicas(e.target.value)} />
        <button type="submit" disabled={clusters.length === 0 || clusterId.length === 0}>Deploy App</button>
      </form>
      <hr />
      <h2>Clusters ( {clusters.length} )</h2>
      <ul>
        {clusters.map((c) => (
          <li key={c.id}>
            {c.name} | {c.provider.toUpperCase()} | {c.region} | Status : {c.status} | Nodes : {c.nodes}{" "}
            <button onClick={() => handleScaleCluster(c.id, c.nodes + 1)}>+ Node</button>
            <button onClick={() => handleScaleCluster(c.id, c.nodes - 1)}>- Node</button>
            <button onClick={() => handleViewTerraform(c.id)}>Terraform HCL</button>
            <button onClick={() => handleDeleteCluster(c.id)}>Delete</button> 
          </li>
        ))}
      </ul>
      {tfCode && (
        <div>
          <h3>Generated Terraform Configuration</h3>
          <pre>{tfCode}</pre>
          <button onClick={() => setTfCode("")}>Close HCL</button>
        </div>
      )}
      <hr />
      <h2>Deployments ( {deployments.length} )</h2>
      <ul>
        {deployments.map((d) => (
          <li key={d.id}>
            {d.app_name} | Replicas : {d.replicas} | Repo : {d.repo_url} | Sync : {d.sync_status}
            <button onClick={() => handleResync(d.id)}>Re Sync</button>
            <button onClick={() => handleRollback(d.id)} disabled = {d.revision <= 1}>Rollback</button>
            <button onClick={() => handleViewHelm(d.id)}>Helm values</button>
            <button onClick={() => handleViewPodLogs(d.id)}>pod Logs</button>
            <button onClick={() => handleDeleteDeployment(d.id)}>Remove</button>
          </li>
        ))}
      </ul>
      {helmYaml && (
        <div>
          <h3>Helm values.yaml</h3>
          <pre>{helmYaml}</pre>
          <button onClick={() => setHelmYaml("")}>Close Helm</button>
        </div>
      )}
      {podLogs.length > 0 && (
        <div>
          <h3>Loki Pod Logs</h3>
          <pre>{podLogs.join("\n")}</pre>
          <button onClick={() => setPodLogs([])}>Close Logs</button>
        </div>
      )}
      <hr />
      <h2>Metrics</h2>
      <ul>
        {metrics.map((m) => (
          <li key={m.cluster_name}>
            {m.cluster_name} | CPU : {m.cpu_percent}% | Memory : {m.memory_percent}% | Pods : {m.running_pods}
          </li>
        ))}
      </ul>
      <hr />
      <h2>Control Plane Audit Logs</h2>
      <ul>
        {logs.map((l) => (
          <li key={l.id}>
            [{l.timestamp}] {l.action} - {l.target}
          </li>
        ))}
      </ul>
      <hr />
      <h2>Prometheus Alerts ( {alerts.length} )</h2>
      {alerts.length === 0 ? (
        <p>All active clusters operating within normal SLA thresholds.</p>
      ) : (
        <ul>
          {alerts.map((a, idx) => (
            <li key={idx}>
              [{a.severity}] {a.cluster} - {a.message}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}