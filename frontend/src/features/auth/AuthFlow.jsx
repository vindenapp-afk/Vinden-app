import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Logo from '../../components/Logo.jsx'
import PasswordRules, { passwordIsValid } from '../../components/PasswordRules.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { isGoogleSignInConfigured, requestGoogleIdToken } from '../../utils/googleSignIn.js'

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
const titles = { welcome: 'Login or Signup', login: 'Login', signup: 'Create Account', verify: 'Verify your email', reset: 'Reset Password', done: 'Password updated' }

export default function AuthFlow() {
  const auth = useAuth()
  const [step, setStep] = useState('welcome')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const submitting = useRef(false)
  useEffect(() => {
    if (!cooldown) return
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  function move(next) {
    setError(''); setPassword(''); setCode(''); setShow(false); setStep(next)
  }
  async function run(action) {
    if (submitting.current) return
    submitting.current = true; setBusy(true); setError('')
    try { await action() } catch (err) { setError(err?.message || 'Could not continue. Please try again.') }
    finally { submitting.current = false; setBusy(false) }
  }
  const normalizedEmail = email.trim()
  const passwordStep = ['login', 'signup', 'reset'].includes(step)
  const otpStep = ['verify', 'reset'].includes(step)
  const canContinue = !busy && (step === 'welcome' ? validEmail(email)
    : step === 'login' ? validEmail(email) && password.length > 0
    : step === 'signup' ? validEmail(email) && passwordIsValid(password)
    : step === 'verify' ? /^\d{6}$/.test(code)
    : step === 'reset' ? /^\d{6}$/.test(code) && passwordIsValid(password) : true)

  function submit(event) {
    event.preventDefault()
    if (!canContinue) return
    if (step === 'welcome') { move('login'); return }
    if (step === 'done') { move('login'); return }
    void run(async () => {
      if (step === 'login') await auth.signIn({ email: normalizedEmail, password })
      if (step === 'signup') {
        await auth.register({ email: normalizedEmail, password }); move('verify'); setCooldown(30)
      }
      if (step === 'verify') await auth.verifyOtp({ email: normalizedEmail, code })
      if (step === 'reset') {
        await auth.resetPassword({ email: normalizedEmail, code, newPassword: password }); move('done')
      }
    })
  }

  return <PhoneShell>
    <aside className="auth-brand-story" aria-label="Welcome to Vinden">
      <Logo size={46} wordmark />
      <div className="auth-brand-copy"><p className="journey-eyebrow">A NEW DAY. YOUR NEXT CHAPTER.</p><h2>A journey into<br />the new horizon.</h2><p>Find your people. Build something real.<br />Show the world who you’re becoming.</p></div>
      <div className="auth-dawn" aria-hidden="true"><div className="auth-sun" /><div className="auth-horizon" /></div>
      <p className="auth-brand-caption">A living network for the years when everything begins.</p>
    </aside>
    <form className="auth-reference" onSubmit={submit} aria-busy={busy}>
      {step !== 'welcome' && <button type="button" className="auth-back" aria-label="Back" disabled={busy} onClick={() => move(step === 'verify' ? 'signup' : 'welcome')}><ArrowLeft size={20} /></button>}
      <header className="auth-reference-header"><Logo /><h1>{titles[step]}</h1>
        {otpStep && <p>Enter the code sent to <strong>{normalizedEmail}</strong></p>}
        {step === 'done' && <p>Sign in with your new password.</p>}
      </header>
      <div className="auth-reference-fields">
        {!otpStep && step !== 'done' && <label>{step !== 'welcome' && <span>Enter mail address</span>}
          <input aria-label="Email" type="email" autoComplete="username" placeholder="joe@gmail.com" value={email} disabled={busy} required onChange={(e) => { setEmail(e.target.value); setError('') }} />
        </label>}
        {otpStep && <label><span>Verification code</span><input aria-label="Verification code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="000000" className="auth-code" value={code} disabled={busy} required onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError('') }} /></label>}
        {passwordStep && <label><span>{step === 'reset' ? 'New password' : 'Password'}</span><div className="auth-password">
          <input aria-label={step === 'reset' ? 'New password' : 'Password'} type={show ? 'text' : 'password'} autoComplete={step === 'login' ? 'current-password' : 'new-password'} placeholder="Enter password" value={password} disabled={busy} required onChange={(e) => { setPassword(e.target.value); setError('') }} />
          <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <Eye size={18} /> : <EyeOff size={18} />}</button>
        </div></label>}
        {['signup', 'reset'].includes(step) && <PasswordRules value={password} />}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" className="auth-continue" disabled={!canContinue}>{busy ? 'Please wait…' : step === 'done' ? 'Log in' : 'Continue'}</button>
        {step === 'welcome' && isGoogleSignInConfigured() && <><p className="auth-or">or</p><button type="button" className="auth-provider" disabled={busy} onClick={() => void run(async () => auth.signInWithGoogle(await requestGoogleIdToken()))}>Sign in with Google</button></>}
        {step === 'login' && <button type="button" className="auth-link" disabled={busy || !validEmail(email)} onClick={() => void run(async () => { await auth.forgotPassword({ email: normalizedEmail }); move('reset'); setCooldown(30) })}>Reset Password</button>}
        {['welcome', 'login'].includes(step) && <button type="button" className="auth-link" disabled={busy} onClick={() => move('signup')}>Don’t have an account? <strong>Create Account</strong></button>}
        {step === 'signup' && <button type="button" className="auth-link" disabled={busy} onClick={() => move('login')}>Already have an account? <strong>Login</strong></button>}
        {otpStep && <button type="button" className="auth-link" disabled={busy || cooldown > 0} onClick={() => void run(async () => { await (step === 'verify' ? auth.resendOtp : auth.forgotPassword)({ email: normalizedEmail }); setCooldown(30) })}>{cooldown ? `Resend in ${cooldown}s` : 'Resend code'}</button>}
      </div>
    </form>
  </PhoneShell>
}
