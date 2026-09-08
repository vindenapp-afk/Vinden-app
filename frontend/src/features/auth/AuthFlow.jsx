import { useState } from 'react'
import LandingStep from './LandingStep.jsx'
import VerifyOtpStep from './VerifyOtpStep.jsx'
import CreatePasswordStep from './CreatePasswordStep.jsx'
import AccountCreatedStep from './AccountCreatedStep.jsx'
import LoginPasswordStep, { MOCK_ACCOUNT } from './LoginPasswordStep.jsx'

// Linear + branching auth wizard. No backend: LoginPasswordStep's
// MOCK_ACCOUNT is the only "existing" account, everything else signs up.
export default function AuthFlow({ onComplete }) {
  const [step, setStep] = useState('landing')
  const [email, setEmail] = useState('')

  const goto = (s) => setStep(s)

  switch (step) {
    case 'landing':
      return (
        <LandingStep
          email={email}
          setEmail={setEmail}
          onContinue={(value) => {
            if (value === MOCK_ACCOUNT.email) goto('login-password')
            else goto('verify-otp')
          }}
          onSocialLogin={() => onComplete({ email: email || 'you@hatch.com' })}
        />
      )

    case 'verify-otp':
      return (
        <VerifyOtpStep
          email={email}
          progress={{ current: 2, total: 5 }}
          onBack={() => goto('landing')}
          onEditEmail={() => goto('landing')}
          onVerified={() => goto('create-password')}
        />
      )

    case 'create-password':
      return (
        <CreatePasswordStep
          onBack={() => goto('verify-otp')}
          onCreated={() => goto('account-created')}
          onLogin={() => goto('login-password')}
        />
      )

    case 'account-created':
      return <AccountCreatedStep onGetStarted={() => onComplete({ email })} />

    case 'login-password':
      return (
        <LoginPasswordStep
          email={email}
          onBack={() => goto('landing')}
          onEditEmail={() => goto('landing')}
          onLogin={() => onComplete({ email })}
          onForgotPassword={() => goto('reset-otp')}
          onCreateAccount={() => {
            setEmail('')
            goto('landing')
          }}
        />
      )

    case 'reset-otp':
      return (
        <VerifyOtpStep
          email={email}
          title="Verify your account"
          progress={null}
          onBack={() => goto('login-password')}
          onEditEmail={() => goto('login-password')}
          onVerified={() => goto('reset-password')}
        />
      )

    case 'reset-password':
      return (
        <CreatePasswordStep
          heading="Reset Password"
          ctaLabel="Reset Password"
          onBack={() => goto('reset-otp')}
          onCreated={() => goto('login-password')}
        />
      )

    default:
      return null
  }
}
