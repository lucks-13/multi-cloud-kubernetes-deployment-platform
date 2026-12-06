"use client";
import { useEffect, useState } from "react";
const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export default function Dashboard() {
  const [clusters, setClusters] = useState([]);
  const [deployments, setDeployments] = useState([])
}