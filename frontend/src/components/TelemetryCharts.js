"use client";

const PROVIDER_COLORS = {
  aws: "#f59e0b",
  azure: "#0ea5e9",
  gcp: "#10b981",
};

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
    const totalMonthlyCost = clusters.reduce((sum, c) => sum + Number(c.monthly_cost || 0), 0);
    const totalNodes = clusters.reduce((sum, c) => sum + Number(c.nodes || 0), 0);
    const totalReplicas = deployments.reduce((sum, d) => sum + Number(d.replicas || 0), 0);
    const costByProvider = ["aws", "azure", "gcp"].map((prov) => {
    const amount = clusters
      .filter((c) => c.provider === prov)
      .reduce((sum, c) => sum + Number(c.monthly_cost || 0), 0);
    return { provider: prov.toUpperCase(), key: prov, amount };
  });
  const maxProviderCost = Math.max(...costByProvider.map((p) => p.amount), 1);
  return (
    <section className = "telemetry-grid" aria-label = "Cluster Telemetry and Cost Charts">
        <div className = "panel kpi-panel">
            <div className = "panel-header">
                <span className = "panel-eyebrow">FLEET OVERVIEW</span>
                <h3>Control Plane Capacity</h3>
            </div>
            <div className = "kpi-stats">
                <div className = "kpi-box">
                    <span className = "kpi-label">Monthly Run Rate</span>
                    <strong className = "kpi-value">${totalMonthlyCost.toFixed(2)}</strong>
                    <span className = "kpi-sub">Across { clusters.length } cluster{ clusters.length === 1 ? "" : "s" }</span>
                </div>
                <div className = "kpi-box">
                    <span className ="kpi-label">Worker Nodes</span>
                    <strong className = "kpi-value">{totalNodes}</strong>
                    <span className = "kpi-sub">Multi Cloud compute pool</span>
                </div>
                <div className = "kpi-box">
                    <span className = "kpi-label">GitOps Replicas</span>
                    <strong className = "kpi-value">{totalReplicas}</strong>
                    <span className = "kpi-sub">{deployments.length} active Workload {deployments.length === 1 ? "" : "s"}</span>
                </div>
            </div>
        </div>
        <div className = "panel chart-panel">
            <div className = "panel-header">
                <span className = "panel-eyebrow">FINOPS BREAKDOWN</span>
                <h3>Monthly Cost by Cloud</h3>
            </div>
        </div>
        <div className = "panel chart-panel">
            <div className = "panel-header">
                <span className = "panel-eyebrow">PROMETHEUS TELEMETRY</span>
                <h3>Cluster CPU &amp; Memory vs SLA Thresholds</h3>
            </div>
            {metrics.length === 0 ? (
                <p className = "empty-state">No active clusters reporting telemetry yet.</p>
                ) : (
                    <>
                    </>
                )
            }

        </div>
    </section>
  )
}