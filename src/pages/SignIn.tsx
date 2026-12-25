import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CircleCheck, Eye, EyeOff, Mail } from 'lucide-react'
import { Button } from '../components/Button'
import { Container } from '../components/Container'
import { Link, useRouter } from '../lib/router'
import { checkSeller, sellerAuth } from '../lib/sellerAuth'
import { sellerRegistration } from '../shared/api'

const pendingKey = 'reva.pendingEmail'
const input = 'mt-1.5 h-12 w-full rounded-xl border border-line-strong bg-white px-4 text-base font-normal outline-none focus:border-ink focus:ring-2 focus:ring-lilac'
const link = 'font-semibold underline underline-offset-4'
type Step = 'signup' | 'signin' | 'verify' | 'accept' | 'done' | 'retry'

function Agreement() {
  return <div className="text-sm leading-relaxed text-ink-soft">
    <label className="flex items-start gap-2">
      <input type="checkbox" name="accepted" required className="mt-1 size-4 shrink-0 accent-ink" />
      <span>I agree to the seller <a className={link} target="_blank" rel="noopener" href="/terms">terms</a> and
        acknowledge the <a className={link} target="_blank" rel="noopener" href="/privacy">privacy notice</a>.</span>
    </label>
  </div>
}

export default function SellerAccess() {
  const { path, search, navigate } = useRouter()
  const [step, setStep] = useState<Step>(path.startsWith('/signin') ? 'signin' : 'signup')
  const agreedEmail = useRef('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [show, setShow] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const signup = step === 'signup'
  const verifying = step === 'verify'
  const form = signup || step === 'signin'
  const title = { signup: 'Create a seller account', signin: 'Welcome back', verify: 'Check your email',
    accept: 'Finish registration', done: 'Your account is ready', retry: 'Check your connection' }[step]

  function move(next: Step) {
    setStep(next)
    setError('')
    setNotice('')
    setShow(false)
  }

  function showSession(session: Awaited<ReturnType<typeof checkSeller>>) {
    if (!session) {
      if (new URLSearchParams(search).has('error')) setError('Google sign-in was cancelled or unavailable. Please try again.')
      const pending = sessionStorage.getItem(pendingKey)
      if (pending && path.startsWith('/verify-email')) {
        setEmail(pending)
        move('verify')
      } else if (path.startsWith('/verify-email')) move('signin')
      return
    }
    sessionStorage.removeItem(pendingKey)
    setEmail(session.email)
    move(session.registered ? 'done' : 'accept')
  }

  useEffect(() => {
    let active = true
    checkSeller().then(session => { if (active) showSession(session) })
      .catch(() => { if (active) move('retry') })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (path === '/signup' && step === 'verify') move('signup')
  }, [path, step])

  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try { await action() }
    catch { setError('We couldn’t complete that request. Check your connection and try again.') }
    finally { setBusy(false) }
  }

  function startVerification(address: string) {
    sessionStorage.setItem(pendingKey, address)
    setEmail(address)
    setSeconds(60)
    move('verify')
    navigate('/verify-email', { replace: true })
  }

  async function finish(accept: boolean) {
    try {
      const session = await checkSeller(accept)
      if (session) return showSession(session)
      move('signin')
      setNotice('Sign in to finish registration.')
    } catch { move('retry') }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (key: string) => String(fields.get(key) ?? '')
    void run(async () => {
      const auth = await sellerAuth()
      if (step === 'accept') return finish(true)
      if (verifying) {
        const result = await auth.emailOtp.verifyEmail({ email, otp: value('code').trim() })
        if (result.error) return setError('That code is invalid or expired. Check your email or request another code.')
        sessionStorage.removeItem(pendingKey)
        return finish(agreedEmail.current === email)
      }
      const credentials = { email: email.trim().toLowerCase(), password: value('password') }
      if (signup) {
        const parsed = sellerRegistration.safeParse({ ...credentials, name: value('name'),
          confirm: value('confirm'), accepted: fields.has('accepted') })
        if (!parsed.success) return setError(parsed.error.issues[0].message)
        const result = await auth.signUp.email({ ...credentials, name: parsed.data.name })
        if (result.error && !result.error.code?.startsWith('USER_ALREADY_EXISTS')) {
          return setError('Couldn’t start registration. Check your details or try again later.')
        }
        agreedEmail.current = credentials.email
        return startVerification(credentials.email)
      }
      const result = await auth.signIn.email(credentials)
      if (result.error?.code === 'EMAIL_NOT_VERIFIED') return startVerification(credentials.email)
      if (result.error) return setError('Unable to sign in. Check your email and password or try again later.')
      await finish(false)
    })
  }

  return <Container className="py-6 sm:py-10">
    <section className="mx-auto grid max-w-[1080px] items-stretch gap-12 lg:grid-cols-2">
      <div className="mx-auto flex min-h-[460px] w-full max-w-[430px] flex-col justify-center py-3">
        {step === 'done' && <CircleCheck className="mb-5 size-12" />}
        {verifying && <Mail className="mb-5 size-10" />}
        <h1 className="text-[clamp(32px,4vw,40px)] font-bold leading-tight">{title}</h1>
        <p className="mt-2 break-words text-[15px] leading-relaxed text-muted">
          {signup ? 'Start with your details. You can set up your store later.' :
            verifying ? 'Enter the code sent to ' + email + '. Already verified? Sign in instead.' :
            step === 'accept' ? 'Confirm your seller account for ' + email + '.' :
            step === 'done' ? 'Signed in as ' + email + '. No store has been created yet.' :
            step === 'retry' ? 'We couldn’t confirm your account. Please try again.' :
            'Sign in to your REVA seller account.'}
        </p>

        {form && <>
          <Button variant="quiet" className="mt-6" disabled={busy} onClick={() => run(async () => {
            const auth = await sellerAuth()
            const result = await auth.signIn.social({ provider: 'google', callbackURL: location.origin + '/signup' })
            if (result.error) setError('Google sign-in is unavailable. Try email instead.')
          })}>Continue with Google</Button>
          <div className="my-5 flex items-center gap-4 text-sm text-muted"><hr className="flex-1 border-line"/>or use email<hr className="flex-1 border-line"/></div>
        </>}
        {step === 'retry' ? <Button className="mt-6" onClick={() => location.reload()}>Try again</Button> :
          step !== 'done' && <form key={step} onSubmit={submit} className="grid gap-4 text-sm font-medium">
            {signup && <label>Full name<input className={input} name="name" autoComplete="name" required maxLength={100}/></label>}
            {form && <>
              <label>Email address<input className={input} type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)}/></label>
              <div className="relative">
                <label>Password<input className={input + ' pr-14'} type={show ? 'text' : 'password'} name="password"
                  autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : 1} maxLength={128} placeholder={signup ? 'At least 8 characters' : ''}/></label>
                <button type="button" className="absolute bottom-0 right-0 grid size-12 place-items-center" aria-label={show ? 'Hide passwords' : 'Show passwords'} onClick={() => setShow(!show)}>
                  {show ? <EyeOff size={18}/> : <Eye size={18}/>}
                </button>
              </div>
            </>}
            {signup && <label>Confirm password<input className={input} name="confirm" required type={show ? 'text' : 'password'} autoComplete="new-password"/></label>}
            {verifying && <label>Verification code<input className={input + ' tracking-[0.3em]'} name="code" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]+" maxLength={10}/></label>}
            {(signup || step === 'accept') && <Agreement/>}
            <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : verifying ? 'Verify email' : step === 'accept' ? 'Finish registration' : 'Sign in'}<ArrowRight/></Button>
          </form>}
        {verifying && <button className="mt-4 text-sm font-semibold disabled:text-muted" disabled={busy || !!seconds} onClick={() => run(async () => {
          const result = await (await sellerAuth()).emailOtp.sendVerificationOtp({ email, type: 'email-verification' })
          if (result.error) return setError('Unable to resend. Please wait a minute and try again.')
          setNotice('Check your inbox for a new code.')
          setSeconds(60)
        })}>Resend code{seconds ? ' in ' + seconds + 's' : ''}</button>}
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 text-sm">{notice}</p>}
        {(form || verifying) && <div className="mt-5 text-center text-sm">
          {signup || verifying ? <>Already have an account? <Link href="/signin" className={link}>Sign in</Link></> :
            <>New to REVA? <Link href="/signup" className={link}>Create an account</Link></>}
          {verifying && <button className="mt-4 block w-full" onClick={() => { sessionStorage.removeItem(pendingKey); navigate('/signup'); move('signup') }}>Use another email</button>}
        </div>}
        {(step === 'done' || step === 'accept' || step === 'retry') &&
          <Button variant="quiet" disabled={busy} className="mt-5" onClick={() => run(async () => {
            const result = await (await sellerAuth()).signOut()
            if (result.error) return setError('Couldn’t sign out. Try again.')
            sessionStorage.removeItem(pendingKey)
            location.replace('/signin')
          })}>Sign out</Button>}
      </div>
      <aside className="relative hidden min-h-[570px] overflow-hidden rounded-[32px] bg-lilac lg:block">
        <h2 className="relative z-10 p-10 text-[54px] font-bold leading-[0.98]">Turn your content<br/>into commerce.</h2>
        <img src="/media/hero-cut.webp" alt="" className="absolute inset-x-0 bottom-0 h-[74%] w-full object-contain object-bottom"/>
      </aside>
    </section>
  </Container>
}
