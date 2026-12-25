import test from 'node:test'
import assert from 'node:assert/strict'
import { CompactSign, generateKeyPair, base64url } from 'jose'
import { verifiedEmailEvent, deliverCode, renderEmail } from '../src/server/services/auth-email'
import app from '../src/worker/index'

const event = {
  event_id: crypto.randomUUID(), event_type: 'send.otp' as const, user: { email: 'seller@example.org' },
  event_data: { otp_type: 'email-verification' as const, otp_code: '012345', expires_at: new Date(Date.now() + 600000).toISOString() },
}

test('email delivery is disabled without credentials', async () => {
  const res = await app.request('/api/auth/email', { method: 'POST' }, {})
  assert.equal(res.status, 503)
})

test('webhook requires a fresh branch signature over the original payload', async () => {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const raw = JSON.stringify(event)
  const time = String(Date.now())
  const input = new TextEncoder().encode(time + '.' + base64url.encode(raw))
  const signed = await new CompactSign(input).setProtectedHeader({ alg: 'EdDSA', kid: 'dev' }).sign(privateKey)
  const [header, , signature] = signed.split('.')
  const verify = (body = raw, timestamp = time) => verifiedEmailEvent(new Request('https://example.org', {
    method: 'POST', body, headers: {
      'neon-better-auth-signature': header + '..' + signature,
      'neon-better-auth-signature-kid': 'dev', 'neon-better-auth-timestamp': timestamp,
    },
  }), '', async () => publicKey)
  assert.deepEqual(await verify(), event)
  await assert.rejects(verify(raw + ' '))
  await assert.rejects(verify(raw, '1000000000000'))
})

test('REVA email has an inline logo, plain text fallback and retry protection', async () => {
  for (const otp_type of ['email-verification', 'sign-in', 'forget-password'] as const) {
    const email = renderEmail({ ...event.event_data, otp_type })
    assert.match(email.subject, /REVA/)
    assert.match(email.html, /cid:reva-logo/)
    assert.match(email.text, /012345/)
    assert.doesNotMatch(email.html, /Neon/i)
  }
  await deliverCode(event, 'hello@example.org', 'fixture', async (_, init) => {
    const body = JSON.parse(String(init?.body))
    assert.equal(body.from, 'REVA <hello@example.org>')
    assert.equal(body.attachments[0].content_id, 'reva-logo')
    assert.equal(new Headers(init?.headers).get('Idempotency-Key'), 'reva-otp/' + event.event_id)
    return Response.json({ id: 'fixture' })
  })
  await assert.rejects(deliverCode(event, 'hello@example.org', 'fixture', async () => new Response(null, { status: 500 })))
})
