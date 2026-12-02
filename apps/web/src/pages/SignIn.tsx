import { signIn } from '../auth/msal';
import { Button } from '../components/ui';

export default function SignIn() {
  return (
    <div className="flex min-h-screen flex-wrap">
      <section className="flex flex-[1_1_420px] flex-col justify-center gap-4 bg-sidebar p-14 text-slate-300">
        <div className="text-lg font-bold text-white">Invendis People Portal</div>
        <h1 className="max-w-md text-4xl font-bold leading-tight text-white">
          Your leave, profile and holidays in one place.
        </h1>
      </section>
      <section className="flex flex-[1_1_420px] items-center justify-center p-14">
        <div className="flex w-full max-w-sm flex-col gap-4">
          <h2 className="text-2xl font-bold">Sign in</h2>
          <p className="text-sm text-muted">Use your Invendis Microsoft 365 account.</p>
          <Button onClick={() => void signIn()}>Continue with Microsoft</Button>
        </div>
      </section>
    </div>
  );
}
