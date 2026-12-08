import { create } from "zustand";

export const usePlatformStore = create((set) => ({
    token : "",
    username : "",
    clusters : [],
    deployments : [],
    metrics : [],
    logs : [],
    setAuth : (token, u)
}))