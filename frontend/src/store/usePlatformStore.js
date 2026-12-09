import { create } from "zustand";
import { initial_sandbox_state, computeSandboxTelemetry } from "@/data/mockSandbox";

export const usePlatformStore = create((set) => ({
    mode : null,
    token : "",
    username : "",
    role : "",
    byokKey : 
    clusters : [],
    deployments : [],
    metrics : [],
    logs : [],
    alerts : [],
    setAuth : (token, username) => set({ token, username }),
    clearAuth : () => set({ token : "", username : "", clusters : [], deployments : [], metrics : [], logs : [], alerts : [] }),
    setTelemetry : (data) => set(data)
}));