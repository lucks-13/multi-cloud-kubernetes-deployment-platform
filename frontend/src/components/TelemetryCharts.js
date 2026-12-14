"use client";

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
  const totalNodes = clusters.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
  const totalCost = clusters.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
  const syncedCount = deployments.filter((d) => d.sync_status === "SYNCED").length;
  const syncRate = deployments.length === 0 ? 100 : Math.round((syncedCount / deployments.length) * 100);

  const providers = [
    { key : "aws", name : "AWS EKS", color : "#c2410c" },
    { key : "azure", name : "Azure AKS", color : "#0369a1" },
    { key : "gcp", name : "GCP GKE", color : "#0f766e" }
  ].map((p) => {
    const matching = clusters.filter((c) => c.provider === p.key);
    const cost = matching.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
    const nodes = matching.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
    return { ...p, clusters : matching.length, nodes, cost : Number(cost.toFixed(2)) };
  });

  const maxCost = Math.max(100, ...providers.map((p) => p.cost));

  return (
    <section className = "metrics-band" aria-label = "Fleet Telemetry">
      <div className = "stat-tiles">
        <div className = "stat-tile">
          <div className = "stat-kicker">Managed Clusters</div>
          <div className = "stat-number">{clusters.length}</div>
          <div className = "stat-foot">{totalNodes} active worker nodes</div>
        </div>

        <div className = "stat-tile">
          <div className = "stat-kicker">Monthly Run-Rate</div>
          <div className = "stat-number">${totalCost.toFixed(2)}</div>
          <div className = "stat-foot">Estimated cloud infrastructure</div>
        </div>

        <div className = "stat-tile">
          <div className = "stat-kicker">GitOps Convergence</div>
          <div className = "stat-number">{syncRate}%</div>
          <div className = "stat-foot">{syncedCount} of {deployments.length} workloads synced</div>
        </div>
      </div>

      <div className = "telemetry-columns">
        <div className = "panel">
          <div className = "panel-head">
            <h3>Cloud Spend Allocation</h3>
            <span className = "badge-subtle">USD / month</span>
          </div>

          <div className = "allocation-stack">
            {providers.map((p) => {
              const widthPct = p.cost > 0 ? Math.max(6, Math.round((p.cost / maxCost) * 100)) : 0;
              return (
                <div key = {p.key} className = "allocation-item">
                  <div className = "allocation-meta">
                    <span className = "allocation-name">
                      <i className = "legend-dot" style = {{ backgroundColor : p.color }} />
                      {p.name}
                    </span>
                    <span className = "allocation-val">
                      ${p.cost.toFixed(2)} <em>({p.clusters} cl · {p.nodes}n)</em>
                    </span>
                  </div>
                  <div className = "track-bar">
                    <div
                      className = "track-fill"
                      style = {{ width : `${widthPct}%`, backgroundColor : p.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className = "panel">
          <div className = "panel-head">
            <h3>Node Utilization</h3>
            <span className = "badge-subtle">Live telemetry</span>
          </div>

          {metrics.length === 0 ? (
            <p className = "empty-copy">No clusters active. Provision a cluster to inspect CPU and memory load.</p>
          ) : (
            <div className = "node-meter-list">
              {metrics.map((m) => {
                const cpuHigh = m.cpu_percent > 60;
                const memHigh = m.memory_percent > 70;
                return (
                  <div key = {m.cluster_name} className = "node-meter-row">
                    <div className = "node-meter-top">
                      <strong>{m.cluster_name}</strong>
                      <span>{m.running_pods} pods</span>
                    </div>

                    <div className = "dual-meters">
                      <div>
                        <div className = "meter-caption">
                          <span>CPU</span>
                          <strong className = {cpuHigh ? "flag-warn" : ""}>{m.cpu_percent}%</strong>
                        </div>
                        <div className = "track-bar sm">
                          <div
                            className = "track-fill"
                            style = {{
                              width : `${Math.min(100, m.cpu_percent)}%`,
                              backgroundColor : cpuHigh ? "#c2410c" : "#0f766e"
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className = "meter-caption">
                          <span>Memory</span>
                          <strong className = {memHigh ? "flag-danger" : ""}>{m.memory_percent}%</strong>
                        </div>
                        <div className = "track-bar sm">
                          <div
                            className = "track-fill"
                            style = {{
                              width : `${Math.min(100, m.memory_percent)}%`,
                              backgroundColor : memHigh ? "#be123c" : "#0369a1"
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