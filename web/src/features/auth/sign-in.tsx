import { useState } from "react";
import { ArrowRight, KeyRound, LogIn, MailCheck, Mail, MapPin, Save, UserPlus } from "lucide-react";
import {
  authConfigured,
  beginGoogle,
  clearInvitation,
  confirmEmail,
  emailAction,
  getInvitation,
  registerWithEmail,
  requestPasswordReset,
  resendConfirmation,
  resetPassword,
  signInWithEmail,
} from "../../auth";
import { Brand } from "../../components/layout";
import { Field, Form } from "../../forms";
import { errorText } from "../../lib";
import { signInPath } from "../../app/navigation";

type Mode = "login" | "register" | "password" | "forgot" | "resend" | "google";

export function SignIn({
  error,
  onDismiss,
  returnTo,
}: {
  error: string;
  onDismiss: () => void;
  returnTo?: string;
}) {
  const [mode, setMode] = useState<Mode>("login");
  const [invitation, setInvitation] = useState(getInvitation);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  function change(next: Mode) {
    setMode(next);
    setFailure("");
    setNotice("");
  }
  async function google() {
    setBusy(true);
    try {
      await beginGoogle({ invitation: invitation || undefined }, returnTo);
    } catch (err) {
      setFailure(errorText(err));
      setBusy(false);
    }
  }
  const register = mode === "register";
  const signup = register || mode === "password";
  const title =
    emailAction === "email"
      ? "Confirm your email"
      : emailAction === "recovery"
        ? "Choose a new password"
        : mode === "forgot"
          ? "Reset your password"
          : mode === "resend"
            ? "Resend confirmation"
            : invitation
              ? "Join your team"
              : register || mode === "google"
                ? "Create your workspace"
                : "Sign in to FieldVisit";
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <Brand />
        <div className="auth-message">
          <span className="auth-icon">
            <MapPin size={34} />
          </span>
          <h1>
            Every site visit.
            <br />
            One workspace.
          </h1>
          <p>
            Schedule field work, coordinate your team, and keep a clear history
            of every visit.
          </p>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <h2>{title}</h2>
          {!authConfigured ? (
            <p className="form-error" role="status">
              Configure Supabase to enable sign-in.
            </p>
          ) : emailAction === "email" ? (
            verified ? (
              <p role="status">
                Email verified. <a href={signInPath}>Return to sign-in</a>. If you were
                invited, use your original team invitation.
              </p>
            ) : (
              <Form
                grid={false}
                button="Confirm email"
                buttonIcon={MailCheck}
                onSave={async () => {
                  await confirmEmail();
                  setVerified(true);
                }}
              >
                <p>
                  Confirm this address to enable email and password sign-in.
                </p>
              </Form>
            )
          ) : emailAction === "recovery" ? (
            <Form
              grid={false}
              button="Save new password"
              buttonIcon={Save}
              onSave={async (body) => {
                if (body.password !== body.confirm)
                  throw new Error("The passwords do not match.");
                await resetPassword(body.password);
                location.replace(signInPath);
              }}
            >
              <Field
                label="New password"
                name="password"
                type="password"
                placeholder="At least 8 characters"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
              />
              <Field
                label="Confirm password"
                name="confirm"
                placeholder="Enter the new password again"
                type="password"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
              />
            </Form>
          ) : (
            <>
              <p>
                {invitation
                  ? "Sign in with the email address your team invited."
                  : "Access your FieldVisit workspace."}
              </p>
              <Form
                key={mode}
                grid={false}
                buttonIcon={{ login: LogIn, register: UserPlus, password: KeyRound, forgot: Mail, resend: Mail, google: ArrowRight }[mode]}
                button={
                  {
                    login: "Sign in",
                    register: "Create account",
                    password: "Set up email sign-in",
                    forgot: "Send reset link",
                    resend: "Send confirmation",
                    google: "Continue with Google",
                  }[mode]
                }
                onSave={async (body) => {
                  if (mode === "google") {
                    await beginGoogle({
                      name: body.name,
                      organization: body.organization,
                    }, returnTo);
                    return;
                  }
                  if (mode === "forgot") {
                    await requestPasswordReset(body.email);
                    setNotice(
                      "If the address has an account, a reset link will arrive shortly.",
                    );
                    return;
                  }
                  if (mode === "resend") {
                    await resendConfirmation(body.email);
                    setNotice("Check your email for a confirmation link.");
                    return;
                  }
                  if (signup) {
                    await registerWithEmail(body.email, body.password, {
                      name: body.name,
                      organization: body.organization,
                    });
                    change("login");
                    setNotice(
                      "Check your email and confirm your address, then sign in.",
                    );
                    return;
                  }
                  await signInWithEmail(
                    body.email,
                    body.password,
                    invitation || undefined,
                  );
                  setInvitation(null);
                  onDismiss();
                }}
              >
                {(register || mode === "google") && (
                  <>
                    <Field
                      label="Full name"
                      name="name"
                      placeholder="e.g. Priya Sharma"
                      autoComplete="name"
                      required
                      maxLength={150}
                    />
                    <Field
                      label="Company name"
                      name="organization"
                      placeholder="e.g. Meridian Facilities"
                      autoComplete="organization"
                      required
                      maxLength={150}
                    />
                  </>
                )}
                {mode !== "google" && (
                  <Field
                    label="Email"
                    name="email"
                    placeholder="name@example.com"
                    maxLength={254}
                    type="email"
                    autoComplete="email"
                    required
                  />
                )}
                {(mode === "login" || signup) && (
                  <Field
                    label="Password"
                    name="password"
                    placeholder={signup ? "At least 8 characters" : "Enter your password"}
                    type="password"
                    required
                    minLength={signup ? 8 : undefined}
                    maxLength={signup ? 72 : undefined}
                    autoComplete={signup ? "new-password" : "current-password"}
                  />
                )}
              </Form>
              {mode === "login" && (
                <>
                  <p className="auth-switch">
                    <button
                      className="link-button"
                      onClick={() => change("forgot")}
                    >
                      Forgot password?
                    </button>
                    <button
                      className="link-button"
                      onClick={() => change("resend")}
                    >
                      Resend confirmation
                    </button>
                  </p>
                  <button
                    className="secondary demo-button"
                    onClick={() => void google()}
                    disabled={busy}
                  >
                    {busy ? "Connecting..." : "Continue with Google"}
                  </button>
                  <p className="auth-switch">
                    <button
                      className="link-button"
                      onClick={() =>
                        change(invitation ? "password" : "register")
                      }
                    >
                      {invitation
                        ? "Create a password account"
                        : "Create a workspace"}
                    </button>
                  </p>
                </>
              )}
              {register && (
                <button
                  className="link-button"
                  onClick={() => change("google")}
                >
                  Create a workspace with Google
                </button>
              )}
              {mode !== "login" && (
                <button className="link-button" onClick={() => change("login")}>
                  Back to sign-in
                </button>
              )}
              {invitation && (
                <button
                  className="link-button"
                  onClick={() => {
                    clearInvitation();
                    setInvitation(null);
                    change("login");
                    onDismiss();
                  }}
                >
                  Leave invitation
                </button>
              )}
              {notice && <p role="status">{notice}</p>}
              {(failure || error) && (
                <p className="form-error" role="alert">
                  {failure || error}
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
