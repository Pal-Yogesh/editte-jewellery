import "server-only";

const BASE_URL = "https://apiv2.shiprocket.in/v1/external";

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

export class ShiprocketError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 0) {
    super(message);
    this.name = "ShiprocketError";
    this.statusCode = statusCode;
  }
}

/** Default per-request timeout for Shiprocket calls (ms). */
const REQUEST_TIMEOUT_MS = 12_000;

/**
 * fetch with a hard timeout. A slow or unreachable Shiprocket API fails fast
 * as a ShiprocketError instead of hanging the request or throwing a raw
 * DOMException ("TimeoutError", code 23).
 */
async function timedFetch(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new ShiprocketError(`Shiprocket request timed out after ${timeoutMs / 1000}s.`, 504);
    }
    throw new ShiprocketError(
      err instanceof Error ? `Shiprocket request failed: ${err.message}` : "Shiprocket request failed.",
    );
  }
}

function getCredentials() {
  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  if (!email || !password) {
    throw new ShiprocketError(
      "Shiprocket credentials missing. Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD environment variables."
    );
  }
  return { email, password };
}

async function getToken(): Promise<string> {
  // Return cached token if still valid
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;

  const { email, password } = getCredentials();

  const response = await timedFetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new ShiprocketError(
      `Shiprocket auth failed: HTTP ${response.status}`,
      response.status
    );
  }

  const body = await response.json();

  if (!body.token) {
    throw new ShiprocketError("Shiprocket auth did not return a token.");
  }

  cachedToken = body.token;
  // Shiprocket tokens are valid ~10 days; cache for 9 days to be safe
  tokenExpiresAt = Date.now() + 9 * 24 * 60 * 60 * 1000;
  return cachedToken!;
}

export async function shiprocketPost<T>(
  endpoint: string,
  data: object
): Promise<T> {
  const token = await getToken();

  const response = await timedFetch(`${BASE_URL}/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  const body = await response.json();

  if (!response.ok) {
    throw new ShiprocketError(
      body?.message ?? `HTTP ${response.status}`,
      response.status
    );
  }

  return body as T;
}

export async function shiprocketGet<T>(
  endpoint: string,
  params?: Record<string, string | number>
): Promise<T> {
  const token = await getToken();

  const url = new URL(`${BASE_URL}/${endpoint}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, String(v));
    }
  }

  const response = await timedFetch(url.toString(), {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  const body = await response.json();

  if (!response.ok) {
    throw new ShiprocketError(
      body?.message ?? `HTTP ${response.status}`,
      response.status
    );
  }

  return body as T;
}
