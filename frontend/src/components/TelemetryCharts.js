"use client";

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
  const totalNodes = clusters.reduce((sum, c) => sum + (Number(c.nodes) || 0), 0);
  const totalCost = clusters.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
  const syncedCount = deployments.filter((d) => d.sync_status === "SYNCED").length;

  const providerTotals = ["aws", "azure", "gcp"].map((prov) => {
    const items = clusters.filter((c) => c.provider === prov);
    const cost = items.reduce((sum, c) => sum + (Number(c.monthly_cost) || 0), 0);
    return {
      provider : prov.toUpperCase(),
      count : items.length,
      cost : Number(cost.toFixed(2)),
    };
  });

  const maxCost = Math.max(100, ...providerTotals.map((p) => p.cost));

  return (
    <section className = "telemetry-grid" aria-label = "Fleet Telemetry and Charts">
      <div className = "panel kpi-panel">
        <div className = "panel-header">
          <span className = "panel-eyebrow">FLEET SUMMARY</span>
          <h3>Control Plane KPIs</h3>
        </div>
        <div className = "kpi-stats">
          <div className = "kpi-box">
            <span className = "kpi-label">Active Nodes</span>
            <strong className = "kpi-value">{totalNodes}</strong>
            <span className = "kpi-sub">across {clusters.length} clusters</span>
          </div>
          <div className = "kpi-box">
            <span className = "kpi-label">Est. Monthly Run-Rate</span>
            <strong className = "kpi-value">${totalCost.toFixed(2)}</strong>
            <span className = "kpi-sub">EKS / AKS / GKE</span>
          </div>
          <div className = "kpi-box">
            <span className = "kpi-label">GitOps Sync Rate</span>
            <strong className = "kpi-value">
              {deployments.length === 0 ? "100%" : `${Math.round((syncedCount / deployments.length) * 100)}%`}
            </strong>
            <span className = "kpi-sub">{syncedCount}/{deployments.length} synced</span>
          </div>
        </div>
      </div>

      <div className = "panel chart-panel">
        <div className = "panel-header">
          <span className = "panel-eyebrow">FINOPS BREAKDOWN</span>
          <h3>Monthly Cost by Cloud</h3>
        </div>
        <svg viewBox = "0 0 320 135" className = "chart-svg" role = "img" aria-label = "Monthly Cost by Cloud Provider">
          {providerTotals.map((item, idx) => {
            const y = 14 + idx * 40;
            const barWidth = Math.max(6, Math.round((item.cost / maxCost) * 185));
            const colors = { AWS : "#f59e0b", AZURE : "#0ea5e9", GCP : "#10b981" };
            return (
              <g key = {item.provider} transform = {`translate(0, ${y})`}>
                <text x = "0" y = "14" className = "svg-label">{item.provider}</text>
                <text x = "0" y = "27" className = "svg-sub">{item.count} cl.</text>
                <rect x = "56" y = "4" width = "185" height = "18" rx = "4" className = "svg-track" />
                <rect x = "56" y = "4" width = {barWidth} height = "18" rx = "4" fill = {colors[item.provider]} />
                <text x = "248" y = "17" className = "svg-value">${item.cost.toFixed(0)}</text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className = "panel chart-panel">
        <div className = "panel-header">
          <span className = "panel-eyebrow">PROMETHEUS TELEMETRY</span>
          <h3>Cluster CPU &amp; Memory (%)</h3>
        </div>
        {metrics.length === 0 ? (
          <p className = "empty-state">No active clusters reporting metrics yet.</p>
        ) : (
          <svg
            viewBox = {`0 0 340 ${Math.max(110, metrics.length * 46 + 16)}`}
            className = "chart-svg"
            role = "img"
            aria-label = "Cluster CPU and Memory Utilization"
          >
            <line x1 = "222" y1 = "4" x2 = "222" y2 = {metrics.length * 46} className = "svg-threshold-warn" />
            <line x1 = "240" y1 = "4" x2 = "240" y2 = {metrics.length * 46} className = "svg-threshold-crit" />

            {metrics.map((m, idx) => {
              const y = 8 + idx * 46;
              const cpuW = Math.min(180, Math.max(4, Math.round((m.cpu_percent / 100) * 180)));
              const memW = Math.min(180, Math.max(4, Math.round((m.memory_percent / 100) * 180)));
              const cpuColor = m.cpu_percent > 60 ? "#f59e0b" : "#3b82f6";
              const memColor = m.memory_percent > 70 ? "#ef4444" : "#10b981";
              return (
                <g key = {m.cluster_name} transform = {`translate(0, ${y})`}>
                  <text x = "0" y = "14" className = "svg-label">
                    {m.cluster_name.length > 14 ? `${m.cluster_name.slice(0, 13)}…` : m.cluster_name}
                  </text>
                  <text x = "0" y = "29" className = "svg-sub">{m.running_pods} pods</text>

                  <rect x = "114" y = "3" width = "180" height = "10" rx = "3" className = "svg-track" />
                  <rect x = "114" y = "3" width = {cpuW} height = "10" rx = "3" fill = {cpuColor} />
                  <text x = "300" y = "11" className = "svg-mini">{m.cpu_percent}%</text>

                  <rect x = "114" y = "18" width = "180" height = "10" rx = "3" className = "svg-track" />
                  <rect x = "114" y = "18" width = {memW} height = "10" rx = "3" fill = {memColor} />
                  <text x = "300" y = "26" className = "svg-mini">{m.memory_percent}%</text>
                </g>
              );
            })}
          </svg>
        )}
        <div className = "chart-legend">
          <span><i className = "dot dot-cpu" /> CPU (60% SLA)</span>
          <span><i className = "dot dot-mem" /> Memory (70% SLA)</span>
        </div>
      </div>
    </section>
  );
}