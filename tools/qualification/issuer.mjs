import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { text } from 'node:stream/consumers';
import Provider from 'oidc-provider';

export const random = () => randomBytes(32).toString('hex');
export const authority = 'qualification-oidc';
export const client = 'web-fixture';
const subjects = ['installer', 'viewer', 'reviewer', 'customer'];
// The code exchange has a resolved account and no browser session.
const lifetime = (ctx) =>
  ctx.oidc.account?.accountId === 'installer' ? 300 : 18;

// The fixture lives only for the test. Each account gets a fresh browser context.
export function issuer(url, origin, secret, capacity = false) {
  const key = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  }).privateKey.export({ format: 'jwk' });
  const provider = new Provider(url, {
    clients: [
      {
        client_id: client,
        client_secret: secret,
        redirect_uris: [`${origin}/api/v1/auth/callback`],
        response_types: ['code'],
        grant_types: ['authorization_code'],
        token_endpoint_auth_method: 'client_secret_basic',
      },
    ],
    jwks: { keys: [{ ...key, kid: 'temporary', use: 'sig', alg: 'RS256' }] },
    cookies: { keys: [random()] },
    features: { devInteractions: { enabled: false } },
    ttl: {
      IdToken: capacity ? 8 * 60 * 60 : lifetime,
    },
    findAccount: async (_, id) =>
      subjects.includes(id)
        ? { accountId: id, claims: async () => ({ sub: id }) }
        : undefined,
    interactions: { url: (_, details) => `/choose/${details.uid}` },
  });
  const standard = provider.callback();
  return async (req, res) => {
    try {
      if (!req.url.startsWith('/choose/')) return await standard(req, res);
      const interaction = await provider.interactionDetails(req, res);
      if (interaction.prompt.name === 'consent') {
        const grant = new provider.Grant({
          clientId: client,
          accountId: interaction.session.accountId,
        });
        grant.addOIDCScope('openid');
        return await provider.interactionFinished(req, res, {
          consent: { grantId: await grant.save() },
        });
      }
      if (interaction.prompt.name !== 'login') return res.writeHead(400).end();
      if (req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Cache-Control': 'no-store',
          'Content-Security-Policy':
            "default-src 'none'; frame-ancestors 'none'",
        });
        return res.end(
          '<form method="post">' +
            subjects
              .map((id) => `<button name="actor" value="${id}">${id}</button>`)
              .join('') +
            '</form>',
        );
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== url ||
        Number(req.headers['content-length']) > 100
      )
        return res.writeHead(403).end();
      const accountId = new URLSearchParams(await text(req)).get('actor');
      if (!subjects.includes(accountId)) return res.writeHead(400).end();
      await provider.interactionFinished(
        req,
        res,
        { login: { accountId } },
        { mergeWithLastSubmission: false },
      );
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  };
}
