// Requests to outside services. What an error means decides whether it is safe
// to try again:
//   temporary  it was certainly not carried out: try again later
//   final      the provider refused: trying the same again will not help
//   unknown    it may have been carried out: look before sending it again
class ProviderError extends Error {
  constructor(kind, message, { status, retryAfter } = {}) {
    super(message);
    Object.assign(this, { name: 'ProviderError', kind, providerStatus: status, retryAfter });
  }
}

// The request never reached the provider.
const NEVER_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID']);

/** Provider texts end up in logs and on screens: short, and without our secrets. */
const clean = (text, secrets = []) => {
  let out = String(text ?? '').replace(/\s+/g, ' ').trim();
  for (const secret of secrets) if (secret && String(secret).length > 3) out = out.split(String(secret)).join('…');
  return out.slice(0, 300);
};

const messageIn = (body) => {
  if (!body || typeof body !== 'object') return typeof body === 'string' && !/^\s*</.test(body) ? body : '';
  const listed = body.status?.errors || body.Errors || body.Elements?.[0]?.ValidationErrors?.map((e) => e.Message);
  return (Array.isArray(listed) && listed.join('. ')) || body.error_description || body.Detail || body.message || body.Message
    || (typeof listed === 'string' && listed) || (typeof body.error === 'string' && body.error) || body.Response || '';
};

/**
 * Send one request and return the JSON answer. `reads`: it only asks, so it can
 * always be repeated. `secrets`: values to keep out of messages.
 */
const callProvider = async (name, url, { method = 'GET', headers = {}, json, form, reads = method === 'GET', timeout = 20000, secrets = [] } = {}) => {
  let response;
  let text;
  try {
    response = await fetch(url, {
      method,
      redirect: 'error', // credentials never follow to another address
      signal: AbortSignal.timeout(timeout),
      headers: { accept: 'application/json', ...(json && { 'content-type': 'application/json' }), ...(form && { 'content-type': 'application/x-www-form-urlencoded' }), ...headers },
      body: json ? JSON.stringify(json) : form ? new URLSearchParams(form).toString() : undefined,
    });
    text = await response.text();
  } catch (error) {
    const code = error.cause?.code || error.code;
    if (NEVER_SENT.has(code)) throw new ProviderError('temporary', `${name} could not be reached (${code})`);
    throw new ProviderError(reads ? 'temporary' : 'unknown', `${name} did not answer in time`);
  }
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = text; }
  const { status } = response;
  if (status >= 200 && status < 300) {
    if (typeof body === 'string') throw new ProviderError(reads ? 'temporary' : 'unknown', `${name} sent an answer we cannot read`, { status });
    return body;
  }
  const said = clean(messageIn(body), secrets);
  const message = `${name} answered ${status}${said ? `: ${said}` : ''}`;
  if (status === 429) throw new ProviderError('temporary', message, { status, retryAfter: Math.min(3600, Number(response.headers.get('retry-after')) || 0) });
  if (status >= 500 || status === 408) throw new ProviderError(reads ? 'temporary' : 'unknown', message, { status });
  throw new ProviderError('final', message, { status });
};

module.exports = { ProviderError, callProvider, clean };
