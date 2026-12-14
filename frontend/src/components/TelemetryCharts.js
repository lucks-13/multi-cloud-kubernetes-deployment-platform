"use client";

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
  const totalNodes = clusters.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
  const totalCost = clusters.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
  const syncedCount = deployments.filter((d) => d.sync_status === "SYNCED").length;
  const syncRate = deployments.length === 0 ? 100 : Math.round((syncedCount / deployments.length) * 100);

  const providers = [
    { key : "aws", name : "Amazon Web Services (EKS)", short : "AWS", color : "#d97706" },
    { key : "azure", name : "Microsoft Azure (AKS)", short : "Azure", color : "#0284c7" },
    { key : "gcp", name : "Google Cloud (GKE)", short : "GCP", color : "#059669" }
  ].map((p) => {
    const matching = clusters.filter((c) => c.provider === p.key);
    const cost = matching.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
    const nodes = matching.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
    return { ...p, clusters : matching.length, nodes, cost : Number(cost.toFixed(2)) };
  });

  const maxCost = Math.max(100, ...providers.map((p) => p.cost));

  return (
    <section className = "overview-section" aria-label = "Infrastructure Summary">
      <div className = "summary-strip">
        <div className = "summary-item">
          <span className = "summary-label">Active clusters</span>
          <strong className = "summary-value">{clusters.length}</strong>
          <span className = "summary-hint">{totalNodes} total worker nodes</span>
        </div>

        <div className = "summary-item">
          <span className = "summary-label">Estimated monthly spend</span>
          <strong className = "summary-value">${totalCost.toFixed(2)}</strong>
          <span className = "summary-hint">Control plane and compute</span>
        </div>

        <div className = "summary-item">
          <span className = "summary-label">Workloads in sync</span>
          <strong className = "summary-value">{syncedCount} of {deployments.length}</strong>
          <span className = "summary-hint">{syncRate}% matching Git state</span>
        </div>
      </div>

      <div className = "insights-grid">
        <div className = "card">
          <div className = "card-header">
            <div>
              <h3>Cost by cloud provider</h3>
              <p className = "card-subtitle">Estimated monthly breakdown across active clusters</p>
            </div>
          </div>

          <div className = "provider-list">
            {providers.map((p) => {
              const widthPct = p.cost > 0 ? Math.max(6, Math.round((p.cost / maxCost) * 100)) : 0;
              return (
                <div key = {p.key} className = "provider-row">
                  <div className = "provider-row-top">
                    <span className = "provider-title">
                      <span className = "color-swatch" style = {{ backgroundColor : p.color }} />
                      {p.name}
                    </span>
                    <span className = "provider-figure">
                      ${p.cost.toFixed(2)} <small>({p.clusters} {p.clusters === 1 ? "cluster" : "clusters"}, {p.nodes} nodes)</small>
                    </span>
                  </div>
                  <div className = "progress-track">
                    <div
                      className = "progress-fill"
                      style = {{ width : `${widthPct}%`, backgroundColor : p.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className = "card">
          <div className = "card-header">
            <div>
              <h3>Cluster resource usage</h3>
              <p className = "card-subtitle">Live CPU and memory utilization across active nodes</p>
            </div>
          </div>

          {metrics.length === 0 ? (
            <p className = "muted-empty">No active clusters yet. Create a cluster to monitor CPU and memory usage.</p>
          ) : (
            <div className = "usage-list">
              {metrics.map((m) => {
                const cpuHigh = m.cpu_percent > 60;
                const memHigh = m.memory_percent > 70;
                return (
                  <div key = {m.cluster_name} className = "usage-row">
                    <div className = "usage-row-top">
                      <strong>{m.cluster_name}</strong>
                      <span className = "pill-neutral">{m.running_pods} running pods</span>
                    </div>

                    <div className = "usage-bars">
                      <div className = "usage-bar-group">
                        <div className = "usage-labels">
                          <span>CPU</span>
                          <span className = {cpuHigh ? "text-warn" : ""}>{m.cpu_percent}%</span>
                        </div>
                        <div className = "progress-track">
                          <div
                            className = "progress-fill"
                            style = {{
                              width : `${Math.min(100, m.cpu_percent)}%`,
                              backgroundColor : cpuHigh ? "#d97706" : "#2563eb"
                            }}
                          />
                        </div>
                      </div>

                      <div className = "usage-bar-group">
                        <div className = "usage-labels">
                          <span>Memory</span>
                          <span className = {memHigh ? "text-danger" : ""}>{m.memory_percent}%</span>
                        </div>
                        <div className = "progress-track">
                          <div
                            className = "progress-fill"
                            style = {{
                              width : `${Math.min(100, m.memory_percent)}%`,
                              backgroundColor : memHigh ? "#dc2626" : "#059669"
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}