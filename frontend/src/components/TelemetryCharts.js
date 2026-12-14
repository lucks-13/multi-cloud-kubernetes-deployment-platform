"use client";

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
  const totalNodes = clusters.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
  const totalCost = clusters.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
  const totalPods = metrics.reduce((sum, m) => sum + (Number(m.running_pods) || 0), 0);
  const syncedCount = deployments.filter((d) => d.sync_status === "SYNCED").length;
  const syncRate = deployments.length === 0 ? 100 : Math.round((syncedCount / deployments.length) * 100);

  const avgLoad = metrics.length === 0
    ? 0
    : Math.round(
        metrics.reduce((sum, m) => sum + (Number(m.cpu_percent) + Number(m.memory_percent)) / 2, 0) / metrics.length
      );

  const providers = [
    { key : "aws", label : "AWS EKS", color : "#d97706" },
    { key : "azure", label : "Azure AKS", color : "#0284c7" },
    { key : "gcp", label : "GCP GKE", color : "#059669" }
  ].map((p) => {
    const list = clusters.filter((c) => c.provider === p.key);
    const cost = list.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
    const nodes = list.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
    return { ...p, count : list.length, nodes, cost : Number(cost.toFixed(2)) };
  });

  const maxCost = Math.max(100, ...providers.map((p) => p.cost));

  const clusterById = Object.fromEntries(clusters.map((c) => [c.id, c.name]));
  const maxReplicas = Math.max(4, ...deployments.map((d) => Number(d.replicas) || 1));

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.min(100, avgLoad) / 100) * circumference;

  const chartHeight = 140;
  const y60 = chartHeight - (60 / 100) * chartHeight;
  const y70 = chartHeight - (70 / 100) * chartHeight;
  const colSpacing = 155;
  const svgWidth = Math.max(460, 70 + metrics.length * colSpacing);

  return (
    <section className = "telemetry-wrapper" aria-label = "Fleet Analytics and Graphs">
      <div className = "kpi-row">
        <div className = "kpi-card">
          <span className = "kpi-label">Active Clusters</span>
          <div className = "kpi-main">
            <strong>{clusters.length}</strong>
            <span className = "kpi-pill">{totalNodes} nodes</span>
          </div>
          <p className = "kpi-note">Multi-cloud Kubernetes control planes</p>
        </div>

        <div className = "kpi-card">
          <span className = "kpi-label">Monthly Infrastructure Spend</span>
          <div className = "kpi-main">
            <strong>${totalCost.toFixed(2)}</strong>
            <span className = "kpi-pill">Est. USD</span>
          </div>
          <p className = "kpi-note">Computed from active node pools</p>
        </div>

        <div className = "kpi-card">
          <span className = "kpi-label">Running Workload Pods</span>
          <div className = "kpi-main">
            <strong>{totalPods}</strong>
            <span className = "kpi-pill">{deployments.length} apps</span>
          </div>
          <p className = "kpi-note">Live scheduled containers across fleet</p>
        </div>

        <div className = "kpi-card">
          <span className = "kpi-label">ArgoCD Sync Health</span>
          <div className = "kpi-main">
            <strong>{syncRate}%</strong>
            <span className = "kpi-pill">{syncedCount}/{deployments.length} synced</span>
          </div>
          <p className = "kpi-note">Desired Git state convergence</p>
        </div>
      </div>

      <div className = "graphs-primary">
        <div className = "graph-card span-two">
          <div className = "graph-header">
            <div>
              <h3>Cluster CPU &amp; Memory Utilization (%)</h3>
              <p>Grouped telemetry comparison against 60% CPU and 70% Memory SLA thresholds</p>
            </div>
            <div className = "legend-inline">
              <span><i className = "swatch cpu" /> CPU %</span>
              <span><i className = "swatch mem" /> Memory %</span>
            </div>
          </div>

          {metrics.length === 0 ? (
            <p className = "graph-empty">Provision a cluster to render real-time CPU and memory utilization bars.</p>
          ) : (
            <div className = "svg-scroll">
              <svg
                viewBox = {`0 0 ${svgWidth} 190`}
                className = "grouped-chart"
                role = "img"
                aria-label = "Cluster CPU and Memory grouped bar chart"
              >
                <line x1 = "34" y1 = {y70 + 12} x2 = {svgWidth - 10} y2 = {y70 + 12} className = "sla-line-crit" />
                <text x = "0" y = {y70 + 15} className = "axis-label">70%</text>

                <line x1 = "34" y1 = {y60 + 12} x2 = {svgWidth - 10} y2 = {y60 + 12} className = "sla-line-warn" />
                <text x = "0" y = {y60 + 15} className = "axis-label">60%</text>

                <line x1 = "34" y1 = {chartHeight + 12} x2 = {svgWidth - 10} y2 = {chartHeight + 12} className = "axis-base" />

                {metrics.map((m, idx) => {
                  const groupX = 72 + idx * colSpacing;
                  const cpuH = Math.max(4, Math.round((Math.min(100, m.cpu_percent) / 100) * chartHeight));
                  const memH = Math.max(4, Math.round((Math.min(100, m.memory_percent) / 100) * chartHeight));
                  const cpuColor = m.cpu_percent > 60 ? "#d97706" : "#3730a3";
                  const memColor = m.memory_percent > 70 ? "#dc2626" : "#0d9488";

                  return (
                    <g key = {m.cluster_name} transform = {`translate(${groupX}, 12)`}>
                      <rect
                        x = "0"
                        y = {chartHeight - cpuH}
                        width = "26"
                        height = {cpuH}
                        rx = "4"
                        fill = {cpuColor}
                      />
                      <text x = "13" y = {chartHeight - cpuH - 4} textAnchor = "middle" className = "bar-val">
                        {m.cpu_percent}%
                      </text>

                      <rect
                        x = "32"
                        y = {chartHeight - memH}
                        width = "26"
                        height = {memH}
                        rx = "4"
                        fill = {memColor}
                      />
                      <text x = "45" y = {chartHeight - memH - 4} textAnchor = "middle" className = "bar-val">
                        {m.memory_percent}%
                      </text>

                      <text x = "29" y = {chartHeight + 20} textAnchor = "middle" className = "cluster-axis">
                        {m.cluster_name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <div className = "graph-card">
          <div className = "graph-header">
            <div>
              <h3>Fleet Capacity Headroom</h3>
              <p>Aggregate compute saturation</p>
            </div>
          </div>

          <div className = "donut-layout">
            <svg width = "112" height = "112" viewBox = "0 0 100 100" aria-label = "Fleet Capacity Donut Gauge">
              <circle cx = "50" cy = "50" r = {radius} className = "donut-track" />
              <circle
                cx = "50"
                cy = "50"
                r = {radius}
                className = "donut-progress"
                stroke = {avgLoad > 70 ? "#dc2626" : avgLoad > 55 ? "#d97706" : "#3730a3"}
                strokeDasharray = {circumference}
                strokeDashoffset = {strokeDashoffset}
              />
              <text x = "50" y = "48" textAnchor = "middle" className = "donut-pct">{avgLoad}%</text>
              <text x = "50" y = "61" textAnchor = "middle" className = "donut-sub">USED</text>
            </svg>

            <div className = "donut-stats">
              <div>
                <span>Available Headroom</span>
                <strong>{Math.max(0, 100 - avgLoad)}%</strong>
              </div>
              <div>
                <span>Worker Nodes</span>
                <strong>{totalNodes} active</strong>
              </div>
              <div>
                <span>Scheduled Pods</span>
                <strong>{totalPods} running</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className = "graphs-secondary">
        <div className = "graph-card">
          <div className = "graph-header">
            <div>
              <h3>FinOps Spend by Cloud Provider</h3>
              <p>Monthly run-rate distribution across AWS, Azure, and GCP</p>
            </div>
          </div>

          <div className = "finops-stack">
            {providers.map((p) => {
              const widthPct = p.cost > 0 ? Math.max(6, Math.round((p.cost / maxCost) * 100)) : 0;
              return (
                <div key = {p.key} className = "finops-item">
                  <div className = "finops-top">
                    <span className = "finops-label">
                      <i className = "dot-mark" style = {{ backgroundColor : p.color }} />
                      {p.label}
                    </span>
                    <span className = "finops-figures">
                      <strong>${p.cost.toFixed(2)}</strong> · {p.count} cl · {p.nodes} nodes
                    </span>
                  </div>
                  <div className = "meter-bg">
                    <div className = "meter-bar" style = {{ width : `${widthPct}%`, backgroundColor : p.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className = "graph-card">
          <div className = "graph-header">
            <div>
              <h3>Workload Replica Distribution</h3>
              <p>Active pod replicas per ArgoCD application</p>
            </div>
          </div>

          {deployments.length === 0 ? (
            <p className = "graph-empty">No workloads deployed yet. Sync an app to view replica scaling.</p>
          ) : (
            <div className = "finops-stack">
              {deployments.map((d) => {
                const widthPct = Math.max(10, Math.round((Number(d.replicas) / maxReplicas) * 100));
                return (
                  <div key = {d.id} className = "finops-item">
                    <div className = "finops-top">
                      <span className = "finops-label">
                        <strong>{d.app_name}</strong>
                        <small> ({clusterById[d.cluster_id] || `#${d.cluster_id}`})</small>
                      </span>
                      <span className = "finops-figures">
                        {d.replicas} {Number(d.replicas) === 1 ? "replica" : "replicas"} · v{d.revision}
                      </span>
                    </div>
                    <div className = "meter-bg">
                      <div
                        className = "meter-bar"
                        style = {{
                          width : `${widthPct}%`,
                          backgroundColor : d.sync_status === "SYNCED" ? "#0d9488" : "#d97706"
                        }}
                      />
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