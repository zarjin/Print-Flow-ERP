import { Router, type Response } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { env, isSmtpConfigured } from "../config/env";
import { sendEmail } from "../config/mailer";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { verificationEmail } from "../templates/email/verification";
import { AppError, sendSuccess } from "../utils/apiResponse";
import { hashingPassword, verifyPassword } from "../utils/argon";
import {
  generateAccessToken,
  generateRefreshToken,
  generateSixDigitCode,
  hashToken,
  verifyRefreshToken,
} from "../utils/jwt";
import { generateCustomerCode } from "../utils/tracking";

const router = Router();

const REFRESH_COOKIE_NAME = "refreshToken";
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ACCESS_TTL_MS = 15 * 60 * 1000;

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const isProd = env.NODE_ENV === "production";
  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: ACCESS_TTL_MS,
  });
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: REFRESH_TTL_MS,
    path: "/api/v1/auth",
  });
}

function clearAuthCookies(res: Response) {
  res.clearCookie("accessToken");
  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/v1/auth" });
}

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  phone: z.string().trim().min(5).max(30).optional(),
  companyName: z.string().trim().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

const verifyEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits."),
});

const resendSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

async function issueTokens(
  user: { id: string; email: string; role: any; name: string },
  userAgent?: string,
) {
  const accessToken = generateAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  });
  const refreshToken = generateRefreshToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: userAgent?.slice(0, 255) ?? null,
    },
  });

  return { accessToken, refreshToken };
}

async function createAndSendVerificationCode(user: { id: string; name: string; email: string }) {
  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.emailVerificationCode.create({
    data: {
      userId: user.id,
      codeHash: hashToken(code),
      expiresAt,
    },
  });

  const email = verificationEmail({ name: user.name, code, expiresInMinutes: 10 });
  if (isSmtpConfigured()) {
    await sendEmail(user.email, email.subject, email.html, email.text).catch(() => null);
  }
  return code;
}

router.post("/register", validateBody(registerSchema), async (req, res) => {
  const { name, email, password, phone, companyName } = req.body as z.infer<typeof registerSchema>;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(409, "An account with this email already exists.", "EMAIL_EXISTS");
  }

  const passwordHash = await hashingPassword(password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name,
        email,
        password: passwordHash,
        role: "CUSTOMER",
        phone: phone ?? null,
        isEmailVerified: false,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        department: true,
        isEmailVerified: true,
        createdAt: true,
      },
    });

    const code = await generateCustomerCode(tx);
    await tx.customer.create({
      data: {
        code,
        name,
        companyName: companyName ?? null,
        email,
        phone: phone || "Not provided",
        userId: created.id,
      },
    });

    return created;
  });

  const verificationCode = await createAndSendVerificationCode(user);
  const { accessToken, refreshToken } = await issueTokens(user, req.headers["user-agent"]);
  setAuthCookies(res, accessToken, refreshToken);

  return sendSuccess(
    res,
    {
      user,
      accessToken,
      refreshToken,
      verificationRequired: true,
      // Exposed strictly outside production when SMTP is absent so local testing works end-to-end.
      ...(!isSmtpConfigured() && env.NODE_ENV !== "production" ? { devVerificationCode: verificationCode } : {}),
    },
    { status: 201, message: "Account created. Please verify your email address." },
  );
});

router.post("/verify-email", validateBody(verifyEmailSchema), async (req, res) => {
  const { email, code } = req.body as z.infer<typeof verifyEmailSchema>;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError(404, "Account not found.", "NOT_FOUND");
  }
  if (user.isEmailVerified) {
    return sendSuccess(res, { verified: true }, { message: "Email is already verified." });
  }

  const record = await prisma.emailVerificationCode.findFirst({
    where: {
      userId: user.id,
      codeHash: hashToken(code),
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    throw new AppError(400, "Invalid or expired verification code.", "INVALID_CODE");
  }

  await prisma.$transaction([
    prisma.emailVerificationCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true, emailVerifiedAt: new Date() },
    }),
  ]);

  return sendSuccess(res, { verified: true }, { message: "Email verified successfully." });
});

router.post("/resend-verification", validateBody(resendSchema), async (req, res) => {
  const { email } = req.body as z.infer<typeof resendSchema>;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return sendSuccess(res, { sent: true }, { message: "If the account exists, a code was sent." });
  }
  if (user.isEmailVerified) {
    return sendSuccess(res, { verified: true }, { message: "Email is already verified." });
  }
  const verificationCode = await createAndSendVerificationCode(user);
  return sendSuccess(
    res,
    {
      sent: true,
      ...(!isSmtpConfigured() && env.NODE_ENV !== "production" ? { devVerificationCode: verificationCode } : {}),
    },
    { message: "Verification code sent." },
  );
});

router.post("/login", validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;
  const user = await prisma.user.findUnique({
    where: { email },
    include: { customerProfile: { select: { id: true } } },
  });

  if (!user || !user.password || !user.isActive) {
    throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
  }

  const valid = await verifyPassword(user.password, password);
  if (!valid) {
    throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
  }

  const { accessToken, refreshToken } = await issueTokens(user, req.headers["user-agent"]);
  setAuthCookies(res, accessToken, refreshToken);

  return sendSuccess(
    res,
    {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        department: user.department,
        isEmailVerified: user.isEmailVerified,
        customerId: user.customerProfile?.id ?? null,
      },
      accessToken,
      refreshToken,
    },
    { message: "Signed in successfully." },
  );
});

router.post("/refresh", async (req, res) => {
  const token =
    (req.body?.refreshToken as string | undefined) ||
    (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);

  if (!token) {
    throw new AppError(401, "Refresh token is required.", "MISSING_REFRESH_TOKEN");
  }

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new AppError(401, "Invalid or expired refresh token.", "INVALID_REFRESH_TOKEN");
  }

  const tokenHash = hashToken(token);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
    throw new AppError(401, "Refresh token has been revoked or expired.", "REVOKED_REFRESH_TOKEN");
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { customerProfile: { select: { id: true } } },
  });
  if (!user || !user.isActive) {
    throw new AppError(401, "Account is inactive or no longer exists.", "UNAUTHORIZED");
  }

  // Rotate refresh token
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const tokens = await issueTokens(user, req.headers["user-agent"]);
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

  return sendSuccess(res, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      department: user.department,
      isEmailVerified: user.isEmailVerified,
      customerId: user.customerProfile?.id ?? null,
    },
  });
});

router.post("/logout", async (req, res) => {
  const token =
    (req.body?.refreshToken as string | undefined) ||
    (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);

  if (token) {
    await prisma.refreshToken
      .updateMany({
        where: { tokenHash: hashToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      })
      .catch(() => null);
  }

  clearAuthCookies(res);
  return sendSuccess(res, { loggedOut: true }, { message: "Signed out successfully." });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.user!.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      department: true,
      isEmailVerified: true,
      createdAt: true,
      customerProfile: { select: { id: true, code: true, companyName: true } },
    },
  });

  return sendSuccess(res, {
    ...user,
    customerId: user.customerProfile?.id ?? null,
  });
});

export default router;
