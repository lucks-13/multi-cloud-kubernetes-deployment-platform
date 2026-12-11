"use client";

const PROVIDER_COLORS = {
  aws: "#f59e0b",
  azure: "#0ea5e9",
  gcp: "#10b981",
};

export default function TelemetryCharts({ clusters = [], deployments = [], metrics = [] }) {
    const totalMonthlyCost = clusters.reduce((sum, c) => sum + Number(c.monthly_cost || 0), 0);
    const totalNodes = clusters.redu
}