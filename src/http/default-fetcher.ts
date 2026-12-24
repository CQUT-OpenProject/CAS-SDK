import { CasError } from "../errors/cas-error.js";
import type { Fetcher, HttpResponse } from "./types.js";

/**
 * Default Fetcher implementation using globalThis.fetch.
 */
export const defaultFetcher: Fetcher = async (request) => {
  if (typeof globalThis.fetch !== "function") {
    throw new CasError(
      "CONFIGURATION_ERROR",
      "globalThis.fetch is required; provide a server-side Fetcher",
    );
  }

  const init: RequestInit = { method: request.method ?? "GET", redirect: "manual" };
  if (request.headers !== undefined) init.headers = request.headers;
  if (request.body !== undefined) init.body = request.body;
  if (request.signal !== undefined) init.signal = request.signal;
  return globalThis.fetch(request.url, init);
};

function recordHeader(headers: HttpResponse["headers"], name: string) {
  if (!headers) return undefined;

  const record = headers as Record<string, string | string[] | undefined>;
  const target = name.toLowerCase();
  const key = Object.keys(record).find((key) => key.toLowerCase() === target);
  return key ? record[key] : undefined;
}

export function extractResponseCookies(headers: HttpResponse["headers"]): string[] {
  if (typeof headers?.getSetCookie === "function") return headers.getSetCookie();
  if (typeof headers?.get === "function") {
    const value = headers.get("set-cookie");
    return value ? [value] : [];
  }
  const value = recordHeader(headers, "set-cookie");
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string");
  return typeof value === "string" ? [value] : [];
}

export function getHeader(headers: HttpResponse["headers"], name: string): string | undefined {
  if (typeof headers?.get === "function") return headers.get(name) ?? undefined;
  const value = recordHeader(headers, name);
  return Array.isArray(value) ? value[0] : value;
}
