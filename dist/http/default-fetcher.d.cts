import type { Fetcher, HttpResponse } from "./types.cjs";
/**
 * Default Fetcher implementation using globalThis.fetch.
 */
export declare const defaultFetcher: Fetcher;
export declare function extractResponseCookies(headers: HttpResponse["headers"]): string[];
export declare function getHeader(headers: HttpResponse["headers"], name: string): string | undefined;
