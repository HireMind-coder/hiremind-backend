import { pool } from "@workspace/db";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "OVERRIDE";

export async function logAttendanceAudit({
  adminId,
  adminName,
  employeeId,
  employeeName,
  attendanceId,
  date,
  action = "UPDATE",
  previousState,
  newState,
  reason,
  ipAddress,
}: {
  adminId: number;
  adminName?: string | null;
  employeeId: number;
  employeeName?: string | null;
  attendanceId?: number | null;
  date: string;
  action?: AuditAction;
  previousState?: any;
  newState?: any;
  reason?: string | null;
  ipAddress?: string | null;
}) {
  try {
    await pool.query(
      `INSERT INTO attendance_audit_logs (
        admin_id, admin_name, employee_id, employee_name, attendance_id, date, action, previous_state, new_state, reason, ip_address, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())`,
      [
        adminId,
        adminName || null,
        employeeId,
        employeeName || null,
        attendanceId || null,
        date,
        action,
        previousState ? JSON.stringify(previousState) : null,
        newState ? JSON.stringify(newState) : null,
        reason || null,
        ipAddress || null,
      ]
    );
  } catch (err) {
    console.error("[AttendanceAudit] Failed to record audit log:", err);
  }
}
