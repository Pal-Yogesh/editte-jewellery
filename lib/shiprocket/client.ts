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
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;

  const { email, password } = getCredentials();

  const response = await fetch(`${BASE_URL}/auth/login`, {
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
  tokenExpiresAt = Date.now() + 9 * 24 * 60 * 60 * 1000;
  return cachedToken!;
}

/**
 * Shiprocket puts validation details in `errors` (field → messages) and a
 * generic text in `message`; surface both so admins see the real reason.
 */
function errorFrom(body: unknown, status: number): ShiprocketError {
  const b = (body ?? {}) as { message?: string; errors?: Record<string, unknown> };
  const details = b.errors
    ? Object.values(b.errors).flat().filter(Boolean).join(" ")
    : "";
  const message = [b.message, details].filter(Boolean).join(" — ") || `HTTP ${status}`;
  return new ShiprocketError(message, status);
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const token = await getToken();
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw errorFrom(body, response.status);
  return body as T;
}

export async function shiprocketPost<T>(endpoint: string, data: object): Promise<T> {
  return request<T>(`${BASE_URL}/${endpoint}`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function shiprocketGet<T>(endpoint: string): Promise<T> {
  return request<T>(`${BASE_URL}/${endpoint}`, { method: "GET" });
}
