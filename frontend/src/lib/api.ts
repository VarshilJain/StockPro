export function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

export function getCsrfToken(): string {
  return getCookie('csrf_token') || '';
}

export class ApiError extends Error {
  status: number;
  detail: string;
  sessionTerminated: boolean;

  constructor(status: number, detail: string, sessionTerminated = false) {
    super(detail);
    this.status = status;
    this.detail = detail;
    this.sessionTerminated = sessionTerminated;
  }
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect, headers: customHeaders, method = 'GET', ...rest } = options;
  const upperMethod = method.toUpperCase();
  const headers: Record<string, string> = {
    ...(customHeaders as Record<string, string> | undefined),
  };

  if (rest.body && !(rest.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upperMethod)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const res = await fetch(url, {
    method: upperMethod,
    credentials: 'same-origin',
    headers,
    ...rest,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');

  if (!res.ok) {
    const detail =
      typeof data === 'object' && data && 'detail' in data
        ? String((data as any).detail)
        : typeof data === 'string' && data
          ? data
          : `Request failed (${res.status})`;
    const terminated = res.headers.get('X-Session-Terminated') === '1';

    if (res.status === 401 && !skipAuthRedirect) {
      const p = window.location.pathname;
      if (!['/login', '/register', '/reset-password'].includes(p)) {
        const q = terminated ? '?reason=session_terminated' : '';
        window.location.replace(`/login${q}`);
      }
    }
    throw new ApiError(res.status, detail, terminated);
  }

  return data as T;
}
