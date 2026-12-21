import type {
  AnalyteResponse,
  DrugPayload,
  HealthResponse,
  ProjectEnvelope,
  SafetyReference,
  SafetyRequest,
  SafetyResponse,
  SimulationRequest,
  SimulationResponse,
  ValidationInputRow,
  ValidationResponse,
} from "../types/api";

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const DEFAULT_BASE_URL = configuredBaseUrl ? configuredBaseUrl.replace(/\/$/, "") : "";

async function request<T>(path: string, init?: RequestInit, baseUrl = DEFAULT_BASE_URL): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

export function getHealth(baseUrl?: string) {
  return request<HealthResponse>("/health", undefined, baseUrl);
}

export async function getDrugs(baseUrl?: string) {
  const payload = await request<{ drugs: DrugPayload[] }>("/api/drugs", undefined, baseUrl);
  return payload.drugs;
}

export function getAnalyte(baseUrl?: string) {
  return request<AnalyteResponse>("/api/analyte", undefined, baseUrl);
}

export function getSafetyReference(baseUrl?: string) {
  return request<SafetyReference>("/api/safety/reference", undefined, baseUrl);
}

export function analyzeSafety(payload: SafetyRequest, baseUrl?: string) {
  return request<SafetyResponse>(
    "/api/safety",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function simulate(payload: SimulationRequest, baseUrl?: string) {
  return request<SimulationResponse>(
    "/api/simulate",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function validateBatch(rows: ValidationInputRow[], baseUrl?: string) {
  return request<ValidationResponse>(
    "/api/validate",
    { method: "POST", body: JSON.stringify({ rows }) },
    baseUrl,
  );
}

export function validateProject(payload: ProjectEnvelope, baseUrl?: string) {
  return request<ProjectEnvelope>(
    "/api/project/validate",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}
