"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  createPasswordResetToken,
  consumePasswordResetToken,
  getCurrentUser,
} from "@/lib/auth";
import { createDemo, isDemoEmail, purgeExpiredDemos } from "@/lib/demo";
import { buildPasswordResetEmail, sendEmail } from "@/lib/email";
import { safeNext } from "@/lib/safe-next";
import type { FormState } from "@/app/form-state";

export type AuthState =
  | { error: string; field?: string | string[] }
  | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function register(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!name) return { error: "Numele e obligatoriu.", field: "name" };
  // The demo domain is refused too: accounts on it are purged after a day.
  if (!EMAIL_RE.test(email) || isDemoEmail(email))
    return { error: "Email invalid.", field: "email" };
  if (password.length < 8)
    return {
      error: "Parola trebuie să aibă minim 8 caractere.",
      field: "password",
    };

  const passwordHash = await hashPassword(password);
  try {
    const user = await prisma.user.create({
      data: { name, email, passwordHash },
      select: { id: true },
    });
    await createSession(user.id);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { error: "Există deja un cont cu acest email.", field: "email" };
    }
    throw err;
  }

  // Same `next` hand-off as login, so an invited new user who registers instead
  // of logging in still lands back on the invite (hidden field, sanitised).
  redirect(safeNext(formData.get("next")));
}

export async function login(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return {
      error: "Email sau parolă greșite.",
      field: ["email", "password"],
    };
  }

  await createSession(user.id);
  // `next` rides along as a hidden form field (not a bound arg) so the page can
  // pass `login` straight to useActionState as a stable action reference — a
  // per-render `login.bind(null, next)` changes identity when the page
  // re-renders after the action and useActionState then drops the result.
  redirect(safeNext(formData.get("next")));
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

// --- Demo ------------------------------------------------------------------

export async function startDemo(): Promise<FormState> {
  // Never swap a signed-in visitor's session for a demo one.
  if (await getCurrentUser()) redirect("/");

  try {
    await purgeExpiredDemos();
  } catch (err) {
    // Cleanup is best effort; the next demo retries it.
    console.error("Failed to purge expired demos:", err);
  }

  let demo: Awaited<ReturnType<typeof createDemo>>;
  try {
    demo = await createDemo();
    if (demo) await createSession(demo.userId);
  } catch (err) {
    // Usually the database being unreachable. Keep the visitor on the page
    // with a message next to the button instead of the generic error screen.
    console.error("Failed to start demo:", err);
    return {
      error: "Demo-ul nu a putut porni. Încearcă din nou în câteva momente.",
    };
  }
  if (!demo)
    return {
      error: "Prea multe demo-uri pornite acum. Încearcă din nou mai târziu.",
    };
  redirect(`/groups/${demo.groupId}`);
}

// /register bounces anyone who is signed in, so leave the demo account first.
export async function leaveDemo(): Promise<void> {
  await destroySession();
  redirect("/register");
}

// --- Password reset --------------------------------------------------------

export async function requestPasswordReset(
  _prevState: FormState,
  formData: FormData
): Promise<FormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "Email invalid.", field: "email" };

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  });
  // Same response whether or not the account exists — otherwise this becomes
  // an oracle for which emails are registered.
  if (user) {
    const token = await createPasswordResetToken(user.id);
    const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
    const { subject, text } = buildPasswordResetEmail(
      `${origin}/reset-password/${token}`
    );
    try {
      await sendEmail(user.email, subject, text);
    } catch (err) {
      // Don't leak delivery failures to the caller — that would let someone
      // distinguish "account exists but email failed" from "sent fine".
      console.error("Failed to send password reset email:", err);
    }
  }

  return {
    ok: "Dacă adresa există într-un cont, ai primit un email cu instrucțiuni de resetare.",
  };
}

export async function resetPassword(
  _prevState: AuthState,
  formData: FormData
): Promise<AuthState> {
  // `token` rides along as a hidden field rather than a bound arg — see the
  // note in `login` above (a per-render .bind() breaks useActionState).
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8)
    return {
      error: "Parola trebuie să aibă minim 8 caractere.",
      field: "password",
    };

  const passwordHash = await hashPassword(password);
  const userId = await consumePasswordResetToken(token, passwordHash);
  if (!userId)
    return { error: "Linkul de resetare a expirat sau a fost deja folosit." };

  await createSession(userId);
  redirect("/");
}
