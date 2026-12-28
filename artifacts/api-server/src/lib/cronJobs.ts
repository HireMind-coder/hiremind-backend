import cron from "node-cron";
import { db, attendanceTable, employeesTable } from "@workspace/db";
import { eq, and, isNotNull, isNull } from "drizzle-orm";
import { getAttendanceSettings } from "./attendanceRules";

function isSaturdayOff(date: Date, policy: string): boolean {
  if (policy === "all") return true;
  if (policy === "none") return false;
  const dayOfMonth = date.getDate();
  const occ = Math.ceil(dayOfMonth / 7);
  if (policy === "2_4") return occ === 2 || occ === 4;
  if (policy === "1_3") return occ === 1 || occ === 3;
  return false;
}

function isWeekOffDate(date: Date, policy: string = "2_4"): boolean {
  const dayOfWeek = date.getDay();
  if (dayOfWeek === 0) return true; // Sunday is ALWAYS week off
  if (dayOfWeek === 6) return isSaturdayOff(date, policy);
  return false;
}

export function startCronJobs() {
  // Run every day at 11:59 PM IST
  cron.schedule("59 23 * * *", async () => {
    console.log("Running nightly 11:59 PM attendance cron job...");
    try {
      const todayDate = new Date();
      const today = todayDate.toISOString().split("T")[0];

      // ── Step 1: Auto Check-Out any employee who forgot to check out ─────
      const openCheckIns = await db.select().from(attendanceTable)
        .where(and(
          isNotNull(attendanceTable.checkIn),
          isNull(attendanceTable.checkOut)
        ));

      for (const rec of openCheckIns) {
        await db.update(attendanceTable)
          .set({
            checkOut: "11:59 PM",
            note: rec.note ? `${rec.note} (Auto check-out at 11:59 PM)` : "Auto check-out at 11:59 PM",
          })
          .where(eq(attendanceTable.id, rec.id));
        console.log(`Auto checked out attendance ID ${rec.id} (Employee #${rec.employeeId}) for date ${rec.date} at 11:59 PM`);
      }

      // ── Step 2: Auto Absent for active employees on working days ──────
      const employees = await db.select().from(employeesTable)
        .where(eq(employeesTable.status, "active"));

      const settingsMap = new Map<number, string>();

      for (const employee of employees) {
        let policy = settingsMap.get(employee.adminId);
        if (!policy) {
          const settings = await getAttendanceSettings(employee.adminId);
          policy = settings?.saturdayOffPolicy ?? "2_4";
          settingsMap.set(employee.adminId, policy);
        }

        // Skip marking absent on Sundays or configured Saturday Offs
        if (isWeekOffDate(todayDate, policy)) {
          console.log(`Skipping auto absent for ${employee.name}: today (${today}) is Week Off`);
          continue;
        }

        // Check if attendance already marked
        const existing = await db.select().from(attendanceTable)
          .where(and(
            eq(attendanceTable.employeeId, employee.id),
            eq(attendanceTable.date, today)
          )).limit(1);

        // If no attendance record — mark absent
        if (existing.length === 0) {
          await db.insert(attendanceTable).values({
            employeeId: employee.id,
            date: today,
            status: "absent",
            checkIn: null,
            checkOut: null,
          });
          console.log(`Marked absent: ${employee.name} on ${today}`);
        }
      }
      console.log("Nightly 11:59 PM attendance cron job completed!");
    } catch (err) {
      console.error("Nightly attendance cron job failed:", err);
    }
  }, {
    timezone: "Asia/Kolkata" // IST timezone
  });

  console.log("Cron jobs started!");
}