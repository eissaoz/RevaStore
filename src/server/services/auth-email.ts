import { logoPng } from './email-logo'
import { base64url, compactVerify, createRemoteJWKSet, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'
import { AppError } from '../errors'

const codeEvent = z.object({
  event_id: z.string().uuid(),
  event_type: z.literal('send.otp'),
  user: z.object({ email: z.string().email() }),
  event_data: z.object({
    otp_type: z.enum(['email-verification', 'sign-in', 'forget-password']),
    otp_code: z.string().regex(/^\d{6}$/),
    delivery_preference: z.literal('email').optional(),
    expires_at: z.string().datetime({ offset: true }),
  }),
})

const keys = new Map<string, JWTVerifyGetKey>()

export async function verifiedEmailEvent(request: Request, baseURL: string, resolver?: JWTVerifyGetKey) {
  const timestamp = request.headers.get('neon-better-auth-timestamp') ?? ''
  const signature = request.headers.get('neon-better-auth-signature') ?? ''
  const kid = request.headers.get('neon-better-auth-signature-kid')
  const invalid = new AppError(401, 'INVALID_WEBHOOK', 'Invalid webhook.')
  if (!kid || !/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 300000 ||
      !/^[\w-]+\.\.[\w-]+$/.test(signature)) throw invalid

  const raw = await request.text()
  const key = resolver ?? keys.get(baseURL) ?? createRemoteJWKSet(new URL(baseURL + '/.well-known/jwks.json'))
  if (!resolver) keys.set(baseURL, key)
  // Neon signs a detached JWS over the timestamp and encoded, unmodified body.
  const payload = base64url.encode(timestamp + '.' + base64url.encode(raw))
  try {
    const { protectedHeader } = await compactVerify(signature.replace('..', '.' + payload + '.'), key, { algorithms: ['EdDSA'] })
    if (protectedHeader.kid !== kid || protectedHeader.b64 === false) throw invalid
  } catch { throw invalid }

  const event = codeEvent.safeParse(JSON.parse(raw))
  if (!event.success || Date.parse(event.data.event_data.expires_at) <= Date.now()) {
    throw new AppError(400, 'INVALID_EVENT', 'Unsupported or expired email event.')
  }
  return event.data
}

export function renderEmail(data: z.infer<typeof codeEvent>['event_data']) {
  const [subject, title, action] = {
    'email-verification': ['Verify your REVA email', 'Verify your email', 'finish creating your seller account'],
    'sign-in': ['Your REVA sign-in code', 'Sign in to REVA', 'sign in to your account'],
    'forget-password': ['Reset your REVA password', 'Reset your password', 'reset your password'],
  }[data.otp_type]
  const expiry = new Intl.DateTimeFormat('en-KE', {
    hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi',
  }).format(new Date(data.expires_at))
  const intro = 'Enter this code in REVA to ' + action + '.'
  const note = 'This code expires at ' + expiry + ' EAT. Never share it with anyone.'
  const footer = 'If you didn’t request this code, you can ignore this email.'
  const text = ['REVA', title, intro, data.otp_code, note, footer].join('\n\n')
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f6f5f2;color:#0a0a0b;font:16px/1.5 Arial,sans-serif">
    <div style="padding:32px 14px"><div style="max-width:460px;margin:auto;padding:32px;background:white;border-radius:24px">
      <div style="font:bold 28px Arial;letter-spacing:-1px"><img src="cid:reva-logo" width="36" height="36" alt="" style="vertical-align:middle"> REVA</div>
      <h1 style="font:bold 30px Arial;letter-spacing:-1px;margin:36px 0 12px">${title}</h1>
      <p>${intro}</p>
      <div style="text-align:center;font:bold 32px monospace;letter-spacing:6px;background:#e6dcfa;border-radius:16px;padding:20px 0;margin:24px 0">${data.otp_code}</div>
      <p>${note}</p>
      <p style="border-top:1px solid #e7e5e0;padding-top:20px;margin:28px 0 0;font-size:14px;color:#59595e">${footer}</p>
    </div></div></body></html>`
  return { subject, html, text }
}

export async function deliverCode(event: z.infer<typeof codeEvent>, from: string, apiKey: string, send = fetch) {
  const email = renderEmail(event.event_data)
  const response = await send('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'reva-otp/' + event.event_id,
    },
    body: JSON.stringify({
      from: 'REVA <' + from + '>', to: [event.user.email], ...email,
      attachments: [{ filename: 'reva.png', content_id: 'reva-logo', content: logoPng }],
    }),
  })
  if (!response.ok) throw new AppError(502, 'EMAIL_FAILED', 'Email delivery failed.')
}
