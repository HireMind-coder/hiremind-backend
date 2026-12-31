import { Router } from "express";
import { db, pool, attendanceTable, employeesTable, usersTable } from "@workspace/db";
import { sendAttendanceEmail, sendAttendanceEditAuditEmail } from "../lib/emailService";
import { eq, and, or, inArray } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { notifyAdmin, notifyEmployee } from "../lib/pushService";
import { enforceAttendanceRules } from "../lib/attendanceRules";
import { logAttendanceAudit } from "../lib/attendanceAudit";

import {
  MarkAttendanceBody,
  UpdateAttendanceBody,
  UpdateAttendanceParams,
  ListAttendanceQueryParams,
  GetAttendanceSummaryQueryParams,
} from "@workspace/api-zod";

const router = Router();

export function isAfterOnePM(timeStr: string | null | undefined): boolean {
  if (!timeStr) return false;
  const str = timeStr.trim().toUpperCase();

  let hour24 = 0;

  if (str.includes("AM") || str.includes("PM")) {
    const isPM = str.includes("PM");
    const timePart = str.replace(/(AM|PM)/g, "").trim();
    const parts = timePart.split(":");
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1] || "0", 10);

    if (isNaN(hours)) return false;

    if (isPM && hours < 12) hours += 12;
    if (!isPM && hours === 12) hours = 0;

    hour24 = hours + minutes / 60;
  } else {
    const parts = str.split(":");
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1] || "0", 10);

    if (isNaN(hours)) return false;

    hour24 = hours + minutes / 60;
  }

  return hour24 >= 13.0; // 1:00 PM = 13:00
}

export function isBetweenOneAndTwoPM(timeStr: string | null | undefined): boolean {
  if (!timeStr) return false;
  const str = timeStr.trim().toUpperCase();
  let hour24 = 0;
  if (str.includes("AM") || str.includes("PM")) {
    const isPM = str.includes("PM");
    const timePart = str.replace(/(AM|PM)/g, "").trim();
    const parts = timePart.split(":");
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1] || "0", 10);
    if (isNaN(hours)) return false;
    if (isPM && hours < 12) hours += 12;
    if (!isPM && hours === 12) hours = 0;
    hour24 = hours + minutes / 60;
  } else {
    const parts = str.split(":");
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1] || "0", 10);
    if (isNaN(hours)) return false;
    hour24 = hours + minutes / 60;
  }
  return hour24 >= 13.0 && hour24 < 14.0;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

router.get("/attendance/summary", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const queryParams = GetAttendanceSummaryQueryParams.safeParse(req.query);
  if (!queryParams.success) {
    res.status(400).json({ error: queryParams.error.message });
    return;
  }

  const { month, year, employeeId } = queryParams.data;

  const adminEmployees = await db.select().from(employeesTable).where(eq(employeesTable.adminId, adminId));
  const employeeIds = adminEmployees.map(e => e.id);

  if (employeeIds.length === 0) {
    res.json([]);
    return;
  }

  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-${getDaysInMonth(year, month)}`;

  let attendanceQuery = db.select().from(attendanceTable)
    .where(and(
      inArray(attendanceTable.employeeId, employeeIds),
    ));

  const allAttendance = await attendanceQuery;
  const monthAttendance = allAttendance.filter(a => a.date >= startDate && a.date <= endDate);

  const workingDays = getDaysInMonth(year, month);

  const employeeFilter = employeeId ? adminEmployees.filter(e => e.id === employeeId) : adminEmployees;

  const summaries = employeeFilter.map(emp => {
    const empAttendance = monthAttendance.filter(a => a.employeeId === emp.id);
    const present = empAttendance.filter(a => a.status === "present").length;
    const absent = empAttendance.filter(a => a.status === "absent").length;
    const halfDay = empAttendance.filter(a => a.status === "half_day").length;
    const overtime = empAttendance.reduce((sum, a) => sum + (a.overtimeHours || 0), 0);
    const percentage = workingDays > 0 ? Math.round(((present + halfDay * 0.5) / workingDays) * 100) : 0;

    return {
      employeeId: emp.id,
      employeeName: emp.name,
      present,
      absent,
      halfDay,
      overtime,
      workingDays,
      percentage,
    };
  });

  res.json(summaries);
});

router.get("/attendance", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const queryParams = ListAttendanceQueryParams.safeParse(req.query);

  const adminEmployees = await db.select().from(employeesTable).where(eq(employeesTable.adminId, adminId));
  const employeeIds = adminEmployees.map(e => e.id);

  if (employeeIds.length === 0) {
    res.json([]);
    return;
  }

  const allAttendance = await db.select().from(attendanceTable)
    .where(inArray(attendanceTable.employeeId, employeeIds));

  let filtered = allAttendance;

  if (queryParams.success) {
    const { employeeId, month, year, date } = queryParams.data;
    if (employeeId) filtered = filtered.filter(a => a.employeeId === employeeId);
    if (date) filtered = filtered.filter(a => a.date === date);
    if (month && year) {
      const prefix = `${year}-${String(month).padStart(2, "0")}`;
      filtered = filtered.filter(a => a.date.startsWith(prefix));
    }
  }

  const employeeMap = new Map(adminEmployees.map(e => [e.id, e.name]));

  const sorted = [...filtered].sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return (employeeMap.get(a.employeeId) ?? "").localeCompare(employeeMap.get(b.employeeId) ?? "");
  });

  res.json(sorted.map(a => ({
    ...a,
    employeeName: employeeMap.get(a.employeeId) || "Unknown",
    createdAt: a.createdAt.toISOString(),
  })));
});

router.post("/attendance", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const parsed = MarkAttendanceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const adminEmployees = await db.select().from(employeesTable).where(eq(employeesTable.adminId, adminId));
  const employeeMap = new Map(adminEmployees.map(e => [e.id, e.name]));
  // Attendance Settings (geofence / fake GPS / device verification).
  // Only applies when an employee marks their OWN attendance from their phone.
  for (const record of parsed.data.records) {
    const rule = await enforceAttendanceRules({
      adminId,
      user: (req as any).user,
      employeeId: record.employeeId,
      latitude: record.latitude ?? null,
      longitude: record.longitude ?? null,
      mocked: req.body?.mocked,
      deviceId: req.body?.deviceId,
      deviceName: req.body?.deviceName,
      needsLocation: !record.checkOut,
    });
    if (!rule.ok) {
      res.status(rule.status).json({ error: rule.error, code: rule.code });
      return;
    }
  }
  const jwtUser = (req as any).user;
  const editingUserId = jwtUser?.userId || jwtUser?.id || adminId;
  const [currentAdminUser] = await db.select({ name: usersTable.name, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, editingUserId)).limit(1);
  const activeAdminName = currentAdminUser?.name || jwtUser?.name || "Admin";

  const results = [];
  for (const record of parsed.data.records) {
    if (!employeeMap.has(record.employeeId)) continue;

    const overrideHalfDay = !!record.overrideHalfDay || !!(record as any).override_half_day;
    const statusToSave = overrideHalfDay
      ? record.status
      : (record.status === "present" && (isAfterOnePM(record.checkIn) || isBetweenOneAndTwoPM(record.checkOut)))
        ? "half_day"
        : record.status;

    const todayStr = new Date().toISOString().split("T")[0];
    const isBackDate = record.date < todayStr;

    const existing = await db.select().from(attendanceTable)
      .where(and(
        eq(attendanceTable.employeeId, record.employeeId),
        eq(attendanceTable.date, record.date)
      )).limit(1);

    let att;
    if (existing.length > 0) {
      const prevRecord = existing[0];
      [att] = await db.update(attendanceTable)
        .set({
          status: statusToSave,
          checkIn: record.checkIn ?? null,
          checkOut: record.checkOut ?? null,
          note: record.note ?? null,
          overtimeHours: record.overtimeHours ?? null,
          latitude: record.latitude ?? null,
          longitude: record.longitude ?? null,
        })
        .where(eq(attendanceTable.id, existing[0].id))
        .returning();

      const isStatusChanged = prevRecord.status !== att.status;
      const isCheckInChanged = (prevRecord.checkIn || null) !== (att.checkIn || null);
      const isCheckOutChanged = (prevRecord.checkOut || null) !== (att.checkOut || null);
      const isEdited = isStatusChanged || isCheckInChanged || isCheckOutChanged;

      if ((req as any).user?.role !== "employee" && isEdited) {
        const empName = employeeMap.get(att.employeeId) || "Employee";
        const adminName = activeAdminName;
        const reasonStr = record.reason || record.note || "Admin attendance edit";

        void logAttendanceAudit({
          adminId,
          adminName,
          employeeId: att.employeeId,
          employeeName: empName,
          attendanceId: att.id,
          date: att.date,
          action: "UPDATE",
          previousState: {
            status: prevRecord.status,
            checkIn: prevRecord.checkIn,
            checkOut: prevRecord.checkOut,
            note: prevRecord.note,
          },
          newState: {
            status: att.status,
            checkIn: att.checkIn,
            checkOut: att.checkOut,
            note: att.note,
          },
          reason: reasonStr,
          ipAddress: req.ip,
        });

        // Email Alert ONLY on EDIT of existing record
        void (async () => {
          try {
            const allAdmins = await db.select({ email: usersTable.email }).from(usersTable)
              .where(or(eq(usersTable.id, adminId), eq(usersTable.ownerId, adminId), eq(usersTable.role, "admin")));
            const adminEmails = Array.from(new Set(allAdmins.map(a => a.email).filter(Boolean)));

            await sendAttendanceEditAuditEmail({
              adminEmails,
              adminName,
              employeeName: empName,
              date: att.date,
              action: "UPDATE",
              previousState: prevRecord,
              newState: att,
              reason: reasonStr,
            });
          } catch (err) {
            console.error("Failed to send edit email to admins:", err);
          }
        })();
      }
    } else {
      [att] = await db.insert(attendanceTable).values({
        employeeId: record.employeeId,
        date: record.date,
        status: statusToSave,
        checkIn: record.checkIn ?? null,
        checkOut: record.checkOut ?? null,
        note: record.note ?? null,
        overtimeHours: record.overtimeHours ?? null,
        latitude: record.latitude ?? null,
        longitude: record.longitude ?? null,
      }).returning();

      // If Admin marks attendance for a BACK DATE (where employee was absent), send audit log and email alert!
      if ((req as any).user?.role !== "employee" && isBackDate) {
        const empName = employeeMap.get(att.employeeId) || "Employee";
        const adminName = activeAdminName;
        const reasonStr = record.reason || record.note || "Admin back-date attendance entry";

        void logAttendanceAudit({
          adminId,
          adminName,
          employeeId: att.employeeId,
          employeeName: empName,
          attendanceId: att.id,
          date: att.date,
          action: "CREATE",
          previousState: { status: "absent", checkIn: null, checkOut: null, note: null },
          newState: {
            status: att.status,
            checkIn: att.checkIn,
            checkOut: att.checkOut,
            note: att.note,
          },
          reason: reasonStr,
          ipAddress: req.ip,
        });

        void (async () => {
          try {
            const allAdmins = await db.select({ email: usersTable.email }).from(usersTable)
              .where(or(eq(usersTable.id, adminId), eq(usersTable.ownerId, adminId), eq(usersTable.role, "admin")));
            const adminEmails = Array.from(new Set(allAdmins.map(a => a.email).filter(Boolean)));

            await sendAttendanceEditAuditEmail({
              adminEmails,
              adminName,
              employeeName: empName,
              date: att.date,
              action: "CREATE",
              previousState: { status: "absent", checkIn: null, checkOut: null },
              newState: att,
              reason: reasonStr,
            });
          } catch (err) {
            console.error("Failed to send back-date email to admins:", err);
          }
        })();
      }
    }

    results.push({
      ...att,
      employeeName: employeeMap.get(att.employeeId) || "Unknown",
      createdAt: att.createdAt.toISOString(),
    });

    // Push: employee check-in/out -> admin. Admin-marked (kiosk) -> that employee.
    try {
      const isEmployeeCaller = (req as any).user.role === 'employee';
      const name = employeeMap.get(att.employeeId) || 'Employee';
      const isOut = !!att.checkOut;
      if (att.checkIn || att.checkOut) {
        const time = isOut ? att.checkOut : att.checkIn;
        if (isEmployeeCaller) {
          void notifyAdmin(adminId, {
            title: isOut ? 'Check-out' : 'Check-in',
            body: `${name} ${isOut ? 'checked out' : 'checked in'} at ${time}`,
            screen: '/(tabs)/attendance',
          });
        } else {
          void notifyEmployee(att.employeeId, {
            title: isOut ? 'Check-out recorded' : 'Check-in recorded',
            body: `Your ${isOut ? 'check-out' : 'check-in'} was recorded at ${time}`,
            screen: '/(employee)/attendance',
          });
        }
      }
    } catch (err) {
      console.log('Push notification failed:', err);
    }
  }

  res.json(results);
});

router.patch("/attendance/:id", requireAuth, async (req, res): Promise<void> => {
  const params = UpdateAttendanceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateAttendanceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [existing] = await db.select().from(attendanceTable)
    .where(eq(attendanceTable.id, params.data.id));

  const [att] = await db.update(attendanceTable)
    .set(parsed.data)
    .where(eq(attendanceTable.id, params.data.id))
    .returning();

  if (!att) {
    res.status(404).json({ error: "Attendance record not found" });
    return;
  }

  const { adminId } = (req as any).user;
  const adminEmployees = await db.select().from(employeesTable).where(eq(employeesTable.adminId, adminId));
  const employeeMap = new Map(adminEmployees.map(e => [e.id, e.name]));

  const isStatusChanged = existing.status !== att.status;
  const isCheckInChanged = (existing.checkIn || null) !== (att.checkIn || null);
  const isCheckOutChanged = (existing.checkOut || null) !== (att.checkOut || null);
  const isEdited = isStatusChanged || isCheckInChanged || isCheckOutChanged;

  if (existing && att && (req as any).user?.role !== "employee" && isEdited) {
    const empName = employeeMap.get(att.employeeId) || "Employee";
    const jwtUser = (req as any).user;
    const editingUserId = jwtUser?.userId || jwtUser?.id || adminId;
    const [currentAdminUser] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, editingUserId)).limit(1);
    const activeAdminName = currentAdminUser?.name || jwtUser?.name || "Admin";
    const reasonStr = req.body?.reason || req.body?.note || "Admin attendance patch override";

    void logAttendanceAudit({
      adminId,
      adminName: activeAdminName,
      employeeId: att.employeeId,
      employeeName: empName,
      attendanceId: att.id,
      date: att.date,
      action: "OVERRIDE",
      previousState: {
        status: existing.status,
        checkIn: existing.checkIn,
        checkOut: existing.checkOut,
        note: existing.note,
      },
      newState: {
        status: att.status,
        checkIn: att.checkIn,
        checkOut: att.checkOut,
        note: att.note,
      },
      reason: reasonStr,
      ipAddress: req.ip,
    });

    void (async () => {
      try {
        const allAdmins = await db.select({ email: usersTable.email }).from(usersTable)
          .where(or(eq(usersTable.id, adminId), eq(usersTable.ownerId, adminId), eq(usersTable.role, "admin")));
        const adminEmails = Array.from(new Set(allAdmins.map(a => a.email).filter(Boolean)));

        await sendAttendanceEditAuditEmail({
          adminEmails,
          adminName: activeAdminName,
          employeeName: empName,
          date: att.date,
          action: "OVERRIDE",
          previousState: existing,
          newState: att,
          reason: reasonStr,
        });
      } catch (err) {
        console.error("Failed to send patch audit email to admins:", err);
      }
    })();
  }

  res.json({
    ...att,
    employeeName: employeeMap.get(att.employeeId) || "Unknown",
    createdAt: att.createdAt.toISOString(),
  });
});

// ─── Attendance Audit Logs ──────────────────────────────────────────────────
router.get("/attendance-audit-logs", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const { employeeId, date, limit = "50", offset = "0" } = req.query;

  try {
    let query = `
      SELECT
        id,
        admin_id as "adminId",
        admin_name as "adminName",
        employee_id as "employeeId",
        employee_name as "employeeName",
        attendance_id as "attendanceId",
        date,
        action,
        previous_state as "previousState",
        new_state as "newState",
        reason,
        ip_address as "ipAddress",
        created_at as "createdAt"
      FROM attendance_audit_logs
      WHERE admin_id = $1
    `;
    const values: any[] = [adminId];

    if (employeeId) {
      values.push(Number(employeeId));
      query += ` AND employee_id = $${values.length}`;
    }

    if (date) {
      values.push(String(date));
      query += ` AND date = $${values.length}`;
    }

    query += ` ORDER BY created_at DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`;
    values.push(Number(limit) || 50, Number(offset) || 0);

    const resDb = await pool.query(query, values);
    const rows = resDb.rows.map((r: any) => ({
      ...r,
      previousState: r.previousState ? JSON.parse(r.previousState) : null,
      newState: r.newState ? JSON.parse(r.newState) : null,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));

    res.json(rows);
  } catch (err) {
    console.error("[AuditLogs] Failed to fetch audit logs:", err);
    res.status(500).json({ error: "Failed to fetch attendance audit logs" });
  }
});

// ─── Today's check-in/out status for a single employee ─────────────────────
router.get("/attendance/today-status", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const employeeId = parseInt(req.query.employeeId as string, 10);

  if (!employeeId || isNaN(employeeId)) {
    res.status(400).json({ error: "employeeId query param is required" });
    return;
  }

  // Ensure the employee belongs to this admin
  const [employee] = await db
    .select()
    .from(employeesTable)
    .where(and(eq(employeesTable.id, employeeId), eq(employeesTable.adminId, adminId)));

  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);

  const records = await db
    .select()
    .from(attendanceTable)
    .where(and(eq(attendanceTable.employeeId, employeeId), eq(attendanceTable.date, today)));

  const present = records.find((r) => r.status === "present");

  if (!present) {
    res.json({ hasRecord: false, status: null, checkIn: null, checkOut: null, expectedAction: "check_in" });
    return;
  }

  const expectedAction = present.checkOut ? "already_checked_out" : "check_out";

  res.json({
    hasRecord: true,
    status: present.status,
    checkIn: present.checkIn ?? null,
    checkOut: present.checkOut ?? null,
    expectedAction,
  });
});

export default router;
