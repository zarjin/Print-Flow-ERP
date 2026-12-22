import { emailLayout } from "./layout";

interface VerificationEmailData {
  name: string;
  code: string;
  expiresInMinutes?: number;
}

export function verificationEmail(data: VerificationEmailData) {
  if (!/^\d{6}$/.test(data.code)) {
    throw new Error("Verification code must be 6 digits");
  }

  const expiry = data.expiresInMinutes ?? 10;

  return {
    subject: "Verify Your Email Address | Print Flow ERP",

    html: emailLayout({
      preheader: "Your Print Flow ERP email verification code.",

      title: "Verify Your Email Address",

      greeting: data.name,

      message:
        "Thank you for joining Print Flow ERP! Please use the verification code below to verify your email address and activate your account.",

      content: `
        <div style="
          background: #F1F7FF;
          border: 1px solid #DCEAFF;
          border-radius: 12px;
          padding: 25px 15px;
          text-align: center;
          margin: 25px 0;
        ">
          <p style="
            font-size: 12px;
            font-weight: bold;
            letter-spacing: 1.5px;
            color: #64748B;
            margin: 0 0 15px;
          ">
            YOUR VERIFICATION CODE
          </p>
          <h1 style="
            font-size: 34px;
            letter-spacing: 10px;
            color: #1D4ED8;
            margin: 0;
          ">
            ${data.code}
          </h1>
          <p style="
            font-size: 13px;
            color: #64748B;
            margin: 15px 0 0;
          ">
            This code expires in ${expiry} minutes.
          </p>
        </div>
        <p style="
          font-size: 13px;
          line-height: 1.7;
          color: #64748B;
        ">
          For your security, never share this verification code with anyone, including Print Flow ERP support.
        </p>
      `,

      footerNote:
        "If you didn't create a Print Flow ERP account, you can safely ignore this email.",
    }),

    text: `
Hello ${data.name},

Welcome to Print Flow ERP!

Your email verification code is: ${data.code}

This code expires in ${expiry} minutes.

Please do not share this code with anyone.

Print Flow ERP Team
    `.trim(),
  };
}
