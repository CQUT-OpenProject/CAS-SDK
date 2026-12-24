export const DEFAULT_UIS_BASE_URL = "https://uis.cqut.edu.cn";
export const DEFAULT_APPLICATION_CODE = "officeHallApplicationCode";

export function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

export function resolveCasLoginUrl(
  uisBaseUrl: string,
  path: string,
  fallbackApplicationCode: string,
): string {
  const match = path.match(/^\/center-auth-server\/([^/]+)\/cas\/login$/);
  const code = match?.[1] ?? fallbackApplicationCode;
  return `${uisBaseUrl}/center-auth-server/${code}/cas/login`;
}
