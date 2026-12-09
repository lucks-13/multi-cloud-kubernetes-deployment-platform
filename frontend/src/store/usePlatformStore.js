import { create } from "zustand";
import { initial_sandbox_state, computeSandboxTelemetry } from "@/data/mockSandbox";

export const usePlatformStore = create((set) => ({
    mode: null, 
    token: "",
    username: "",
    role: "",
    byokKey: "",
    admins: [],
    children: [],
    clusters: [],
    deployments: [],
    metrics: [],
    logs: [],
    alerts: [],
    
    setAuth : (token, username, role) => set({ mode : "auth", token, username, role, byokKey : "" }),
    enterSandbox : () => {
        const cloned = JSON.parse(JSON.stringify(initial_sandbox_state));
        const { metrics, alerts } = computeSandboxTelemetry(cloned.clusters);
        set({
            mode : "sandbox",
            token : "",
            username : "sandbox-visitor",
            role : "sandbox",
            byokKey : "",
            admins : [],
            children : [],
            clusters : cloned.clusters,
            deployments : cloned.deployments,
            logs : cloned.logs,
            metrics,
            alerts
        });
    },
    enterByok : (byokKey, savedState = null) => {
        const state = savedState || { clusters : [], deployments : [], logs : [] };
        const { metrics, alerts } = computeSandboxTelemetry(state.clusters || []);
        set({
            mode : "byok",
            token : "",
            username : "byok-user",
            role : "byok",
            byokKey,
            admins : [],
            children : [],
            clusters : state.clusters || [],
            deployments: state.deployments || [],
            logs : state.logs || [],
            metrics,
            alerts
        });
    },
    clearSession : () =>
        set({
            mode : null,
            token : "",
            username : "",
            role : "",
            byokKey : "",
            admins : [],
            children : [],
            clusters : [],
            deployments : [],
            metrics : [],
            logs : [],
            alerts : []
        }),
    setTelemetry : (data) => set(data)
}));