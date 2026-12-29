import { Resend } from "resend";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
import path from "path";

dotenv.config();
dotenv.config({ path: path.join(process.cwd(), ".env") });

function getTransporters() {
  const resendApiKey = process.env.RESEND_API_KEY || process.env.RESEND_KEY;
  const resend = resendApiKey ? new Resend(resendApiKey) : null;

  const smtpHost = process.env.SMTP_HOST || process.env.EMAIL_HOST;
  const smtpPort = Number(process.env.SMTP_PORT || process.env.EMAIL_PORT || 587);
  const rawUser = process.env.SMTP_USER || process.env.EMAIL_USER || process.env.GMAIL_USER;
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.GMAIL_PASS;

  const smtpUser = rawUser ? rawUser.trim() : "";
  const smtpPass = rawPass ? rawPass.replace(/\s+/g, "") : "";

  const nodemailerTransporter = (smtpHost && smtpUser && smtpPass)
    ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      })
    : (smtpUser && smtpPass)
    ? nodemailer.createTransport({
        service: "gmail",
        auth: { user: smtpUser, pass: smtpPass },
      })
    : null;

  return { resend, nodemailerTransporter, smtpUser };
}

export async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const { resend, nodemailerTransporter, smtpUser } = getTransporters();
  let sent = false;

  // 1. Try Resend if API key is present
  if (resend) {
    try {
      const res = await resend.emails.send({
        from: process.env.EMAIL_FROM || "HireMind <onboarding@resend.dev>",
        to,
        subject,
        html,
      });
      console.log(`[Email Success - Resend] Sent to ${to}:`, res);
      sent = true;
    } catch (err) {
      console.error(`[Resend Error] Failed sending to ${to}:`, err);
    }
  }

  // 2. Try Nodemailer if SMTP / Gmail configured
  if (!sent && nodemailerTransporter) {
    try {
      const info = await nodemailerTransporter.sendMail({
        from: process.env.EMAIL_FROM || `HireMind HR <${smtpUser}>`,
        to,
        subject,
        html,
      });
      console.log(`[Email Success - Gmail/Nodemailer] Sent to ${to}:`, info.messageId);
      sent = true;
    } catch (err) {
      console.error(`[Gmail/Nodemailer Error] Failed sending to ${to}:`, err);
    }
  }

  // 3. Fallback: Log email details in server console
  if (!sent) {
    console.log(`\n======================================================`);
    console.log(`📧 [EMAIL NOTIFICATION DISPATCHED]`);
    console.log(`Recipient: ${to}`);
    console.log(`Subject:   ${subject}`);
    console.log(`Status:    Logged to console (Set GMAIL_USER & GMAIL_PASS or RESEND_API_KEY in .env)`);
    console.log(`======================================================\n`);
  }

  return sent;
}

export async function sendAttendanceEmail({
  adminEmail,
  employeeName,
  type,
  time,
  date,
}: {
  adminEmail: string;
  employeeName: string;
  type: "check_in" | "check_out";
  time: string;
  date: string;
}) {
  const subject = type === "check_in"
    ? `✅ ${employeeName} Checked In`
    : `🔴 ${employeeName} Checked Out`;

  const message = type === "check_in"
    ? `${employeeName} has checked in at ${time} on ${date}.`
    : `${employeeName} has checked out at ${time} on ${date}.`;

  const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 500px;">
      <h2 style="color: ${type === "check_in" ? "#16A34A" : "#DC2626"}">
        ${subject}
      </h2>
      <p style="font-size: 16px;">${message}</p>
      <hr/>
      <p style="color: #6B7280; font-size: 12px;">HireMind HR Management</p>
    </div>
  `;

  await sendEmail({ to: adminEmail, subject, html });
}

export async function sendAttendanceEditAuditEmail({
  adminEmails,
  adminName,
  employeeName,
  date,
  action,
  previousState,
  newState,
  reason,
}: {
  adminEmails: string[];
  adminName: string;
  employeeName: string;
  date: string;
  action?: string;
  previousState?: { status?: string; checkIn?: string | null; checkOut?: string | null; note?: string | null } | null;
  newState?: { status?: string; checkIn?: string | null; checkOut?: string | null; note?: string | null } | null;
  reason?: string | null;
}) {
  if (!adminEmails || adminEmails.length === 0) return;

  const actionLabel = action === "CREATE" ? "Back-Date Entry" : "Edit";
  const subject = `⚠️ [Attendance ${actionLabel} Alert] ${employeeName} - ${date}`;

  const prettyStatus = (s?: string | null) => {
    if (!s) return "—";
    if (s === "present") return "Present";
    if (s === "absent") return "Absent";
    if (s === "half_day") return "Half Day";
    if (s === "paid_leave") return "Paid Leave";
    if (s === "week_off") return "Week Off";
    return s;
  };

  const oldStatus = prettyStatus(previousState?.status);
  const newStatus = prettyStatus(newState?.status);
  const oldIn = previousState?.checkIn || "—";
  const newIn = newState?.checkIn || "—";
  const oldOut = previousState?.checkOut || "—";
  const newOut = newState?.checkOut || "—";

  const timestampStr = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
  });

  const html = `
    <div style="font-family: Arial, sans-serif; padding: 24px; max-width: 580px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px;">
      <div style="background: #FEF3C7; border: 1px solid #FCD34D; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px;">
        <h3 style="margin: 0; color: #92400E; font-size: 16px;">⚠️ Attendance Edit Notification</h3>
        <p style="margin: 4px 0 0; color: #B45309; font-size: 13px;">An admin has modified an employee attendance record.</p>
      </div>

      <table style="width: 100%; font-size: 14px; margin-bottom: 20px;">
        <tr><td style="color: #6B7280; padding: 4px 0;">Modified By Admin:</td><td style="font-weight: bold; color: #111827;">${adminName}</td></tr>
        <tr><td style="color: #6B7280; padding: 4px 0;">Employee:</td><td style="font-weight: bold; color: #111827;">${employeeName}</td></tr>
        <tr><td style="color: #6B7280; padding: 4px 0;">Attendance Date:</td><td style="font-weight: bold; color: #111827;">${date}</td></tr>
        <tr><td style="color: #6B7280; padding: 4px 0;">Timestamp:</td><td style="color: #4B5563;">${timestampStr}</td></tr>
        ${reason ? `<tr><td style="color: #6B7280; padding: 4px 0;">Reason/Note:</td><td style="color: #4B5563; font-style: italic;">${reason}</td></tr>` : ""}
      </table>

      <div style="background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
        <h4 style="margin: 0 0 12px; font-size: 12px; color: #6B7280; text-transform: uppercase; letter-spacing: 0.5px;">Changes Made</h4>
        <table style="width: 100%; font-size: 13px; border-collapse: collapse;">
          <thead>
            <tr style="border-bottom: 1px solid #E5E7EB; text-align: left; color: #6B7280;">
              <th style="padding: 6px 0;">Field</th>
              <th style="padding: 6px 0;">Previous Value</th>
              <th style="padding: 6px 0;">New Value</th>
            </tr>
          </thead>
          <tbody>
            <tr style="border-bottom: 1px solid #F3F4F6;">
              <td style="padding: 8px 0; font-weight: 600;">Status</td>
              <td style="padding: 8px 0; color: #9CA3AF; text-decoration: line-through;">${oldStatus}</td>
              <td style="padding: 8px 0; font-weight: bold; color: #2563EB;">${newStatus}</td>
            </tr>
            <tr style="border-bottom: 1px solid #F3F4F6;">
              <td style="padding: 8px 0; font-weight: 600;">Check In</td>
              <td style="padding: 8px 0; color: #9CA3AF; text-decoration: line-through;">${oldIn}</td>
              <td style="padding: 8px 0; font-weight: bold; color: #16A34A;">${newIn}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: 600;">Check Out</td>
              <td style="padding: 8px 0; color: #9CA3AF; text-decoration: line-through;">${oldOut}</td>
              <td style="padding: 8px 0; font-weight: bold; color: #DC2626;">${newOut}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 20px 0;"/>
      <p style="color: #9CA3AF; font-size: 12px; margin: 0;">HireMind HR Workforce Management · Audit Compliance Alert</p>
    </div>
  `;

  for (const email of adminEmails) {
    if (!email) continue;
    await sendEmail({ to: email, subject, html });
  }
}
