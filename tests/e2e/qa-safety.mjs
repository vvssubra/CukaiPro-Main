// Intentionally local-only: a localhost frontend can still point at live Supabase.
export const QA_APP = 'http://127.0.0.1:3000';
export const QA_API = 'http://127.0.0.1:54321';
export const QA_ORG_NAME = 'CukaiPro QA Disposable';
export const QA_FIXTURE_PREFIX = 'E2E QA Fixture ';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireLocalQa(env, baseURL) {
  if (env.E2E_QA_LOCAL !== '1') throw new Error('QA requires E2E_QA_LOCAL=1.');
  if (baseURL !== QA_APP || env.PLAYWRIGHT_BASE_URL !== QA_APP) {
    throw new Error(
      'QA requires the exact local app URL; remote or reused live deployments are forbidden.'
    );
  }
  if (env.VITE_SUPABASE_URL !== QA_API) {
    throw new Error('QA requires the exact local Supabase URL; no hosted projects or tunnels.');
  }
  if (!UUID.test(env.E2E_QA_ORG_ID || ''))
    throw new Error('QA requires a disposable organization UUID.');
  if (
    !/^qa(?:[+._-][a-z0-9+._-]+)?@example\.com$/i.test(env.E2E_LOGIN_EMAIL || '') ||
    !env.E2E_LOGIN_PASSWORD
  ) {
    throw new Error('QA requires fictional local qa@example.com credentials (or a qa+ variant).');
  }
  return env.E2E_QA_ORG_ID.toLowerCase();
}

export function allowedQaRequest(rawUrl, method, body, expectedOrgId) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const verb = method.toUpperCase();
  if (url.origin === QA_APP) return ['GET', 'HEAD', 'OPTIONS'].includes(verb);
  if (url.origin !== QA_API) return false;
  if (['GET', 'HEAD', 'OPTIONS'].includes(verb)) return true;
  // Allow local sign-in/refresh only; no registrations, emails, or Edge Function writes.
  if (verb === 'POST' && url.pathname === '/auth/v1/token') return true;
  // Only this fictional fixture may be inserted, and only into the explicitly selected tenant.
  if (verb !== 'POST' || url.pathname !== '/rest/v1/contacts') return false;
  const rows = Array.isArray(body) ? body : [body];
  return (
    rows.length === 1 &&
    rows.every(
      (row) =>
        typeof row?.organization_id === 'string' &&
        row.organization_id.toLowerCase() === expectedOrgId &&
        typeof row.name === 'string' &&
        row.name.startsWith(QA_FIXTURE_PREFIX) &&
        row.email === 'qa-fixture@example.com'
    )
  );
}

export async function installQaNetworkGuard(context, expectedOrgId) {
  // This suite does not require realtime sockets; block them, including Vite HMR.
  await context.routeWebSocket('**/*', (socket) => socket.close());
  // Service workers are blocked in the spec. Do not follow redirects to another origin.
  await context.route('**/*', async (route) => {
    const request = route.request();
    let body;
    try {
      body = request.postDataJSON();
    } catch {
      body = undefined;
    }
    if (!allowedQaRequest(request.url(), request.method(), body, expectedOrgId)) {
      await route.abort('blockedbyclient');
      return;
    }
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
      await route.abort('blockedbyclient');
      return;
    }
    await route.fulfill({ response });
  });
}

export async function assertQaTenant(page, expectedOrgId) {
  // Verify what the app actually selected; the network guard independently checks the insert.
  const actual = await page.evaluate(() =>
    localStorage.getItem('cukaipro_current_organization_id')
  );
  if (actual?.toLowerCase() !== expectedOrgId)
    throw new Error('Active organization is not the declared QA tenant.');
}
