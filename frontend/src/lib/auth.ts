import { jwtDecode } from "jwt-decode";
import api from "./api";

export type Role = "USER" | "VENUE_OWNER" | "ADMIN";

interface DecodedToken {
  role: Role;
  email: string;
  exp: number;
}

export function saveTokens(access: string, refresh: string) {
  localStorage.setItem("access_token", access);
  localStorage.setItem("refresh_token", refresh);
}

export function clearTokens() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
}

export function getCurrentUser(): DecodedToken | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("access_token");
  if (!token) return null;
  try {
    const decoded = jwtDecode<DecodedToken>(token);
    if (decoded.exp * 1000 < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function roleHome(role: Role): string {
  switch (role) {
    case "VENUE_OWNER":
      return "/owner/dashboard";
    case "ADMIN":
      return "/admin/dashboard";
    default:
      return "/dashboard";
  }
}

export async function login(username: string, password: string) {
  const { data } = await api.post("/auth/login/", { username, password });
  saveTokens(data.access, data.refresh);
  return data.role as Role;
}

export async function loginWithGoogle(googleIdToken: string) {
  const { data } = await api.post("/auth/google/", { id_token: googleIdToken });
  saveTokens(data.access, data.refresh);
  return data.role as Role;
}

export function logout() {
  clearTokens();
  window.location.href = "/login";
}
