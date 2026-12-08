import { create } from "zustand";

export const usePlatformStore = create((set) => ({
    token : "",
    username : "",
    clusters : [],
    deployments : [],
    metrics : [],
    logs : [],
    setAuth : (token, username) => set({ token, username }),
    clearAuth : () => set({ token : "", username : "", clusters : [], deployments : [], metrics : [], logs : [], alerts : [] }),
    setTelemetry : (data) => set(data)
}));