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
        const {}
    }
}));