import { Link } from '../lib/router'

export function SellerNotice({ privacy }: { privacy: boolean }) {
  return <article className="mx-auto max-w-2xl space-y-5 px-6 py-16 leading-relaxed">
    <p className="text-sm font-semibold text-muted">REVA · Seller preview · Version 1</p>
    <h1 className="text-4xl font-bold">{privacy ? 'Seller privacy notice' : 'Seller preview terms'}</h1>
    {privacy ? <>
      <p>REVA uses your name, email and account identifier to register you, verify your email and recognise you when you return. We record the version of these terms you accepted and when you accepted them.</p>
      <p>Neon Auth manages credentials, verification emails and sign-in sessions. Google handles authentication if you choose it. REVA stores your seller profile in Neon. Your browser stores session information and temporarily keeps your pending verification email in this tab.</p>
      <p>This preview does not publish your profile. To request a correction or deletion, contact the REVA team who provided access to this preview.</p>
    </> : <>
      <p>This preview lets you register and test your seller account. Registration does not publish a store, enable sales or authorise REVA to collect payments.</p>
      <p>Use your own email address and accurate account details. Keep passwords and verification codes private. Do not impersonate another seller or attempt to access another person’s account.</p>
      <p>Features may change during testing. Please do not enter customer, payment or confidential business information during the preview.</p>
    </>}
    <Link className="inline-block font-semibold underline" href="/signup">Back to registration</Link>
  </article>
}
