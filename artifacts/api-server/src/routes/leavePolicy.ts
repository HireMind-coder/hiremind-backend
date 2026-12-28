import { Router } from "express";
import { db, pool, employeesTable, leavesTable } from "@workspace/db";
import { eq, and, inArray } from "drizzle-orm";
import { requireAuth } from "../lib/auth";

const router = Router();

export async function ensureLeavePolicyTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS leave_policies (
      id serial PRIMARY KEY,
      admin_id integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      enabled boolean NOT NULL DEFAULT false,
      probation_months integer NOT NULL DEFAULT 6,
      probation_per_month real NOT NULL DEFAULT 1.0,
      regular_per_month real NOT NULL DEFAULT 2.0,
      start_date text NOT NULL DEFAULT '2026-01-01',
      updated_at timestamp NOT NULL DEFAULT now()
    );

    ALTER TABLE employees ADD COLUMN IF NOT EXISTS notice_start_date text;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS last_working_day text;
  `);
}

function calculateAccruedLeave(joiningDateStr: string, policyStartStr: string, probMonths: number, probPer: number, regPer: number): { accrued: number; inProbation: boolean; currentRate: number } {
  const joining = new Date(`${joiningDateStr}T00:00:00`);
  const policyStart = new Date(`${policyStartStr}T00:00:00`);
  const now = new Date();

  const calcStart = joining > policyStart ? joining : policyStart;
  if (calcStart > now) return { accrued: 0, inProbation: true, currentRate: probPer };

  let totalAccrued = 0;
  let currentInProbation = true;
  let currentRate = probPer;

  let cursor = new Date(calcStart.getFullYear(), calcStart.getMonth(), 1);
  const endMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  while (cursor <= endMonth) {
    const diffYears = cursor.getFullYear() - joining.getFullYear();
    const diffMonths = cursor.getMonth() - joining.getMonth();
    const monthsElapsed = diffYears * 12 + diffMonths + 1;

    if (monthsElapsed <= probMonths) {
      totalAccrued += probPer;
      currentRate = probPer;
      currentInProbation = true;
    } else {
      totalAccrued += regPer;
      currentRate = regPer;
      currentInProbation = false;
    }

    cursor.setMonth(cursor.getMonth() + 1);
  }

  return { accrued: Math.round(totalAccrued * 100) / 100, inProbation: currentInProbation, currentRate };
}

router.get("/leave-policy", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  await ensureLeavePolicyTables();

  const resDb = await pool.query(`SELECT * FROM leave_policies WHERE admin_id = $1`, [adminId]);
  const row = resDb.rows[0];

  if (!row) {
    res.json({
      enabled: false,
      probationMonths: 6,
      probationPerMonth: 1.0,
      regularPerMonth: 2.0,
      startDate: "2026-01-01",
    });
    return;
  }

  res.json({
    enabled: row.enabled,
    probationMonths: row.probation_months,
    probationPerMonth: row.probation_per_month,
    regularPerMonth: row.regular_per_month,
    startDate: row.start_date,
  });
});

router.put("/leave-policy", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  await ensureLeavePolicyTables();
  const { enabled, probationMonths, probationPerMonth, regularPerMonth, startDate } = req.body;

  const resDb = await pool.query(
    `INSERT INTO leave_policies (admin_id, enabled, probation_months, probation_per_month, regular_per_month, start_date, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (admin_id) DO UPDATE SET
       enabled = EXCLUDED.enabled,
       probation_months = EXCLUDED.probation_months,
       probation_per_month = EXCLUDED.probation_per_month,
       regular_per_month = EXCLUDED.regular_per_month,
       start_date = EXCLUDED.start_date,
       updated_at = now()
     RETURNING *`,
    [adminId, !!enabled, Number(probationMonths) || 6, Number(probationPerMonth) || 1, Number(regularPerMonth) || 2, startDate || "2026-01-01"]
  );

  const row = resDb.rows[0];
  res.json({
    enabled: row.enabled,
    probationMonths: row.probation_months,
    probationPerMonth: row.probation_per_month,
    regularPerMonth: row.regular_per_month,
    startDate: row.start_date,
  });
});

router.get("/leave-policy/balances", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  await ensureLeavePolicyTables();

  const policyRes = await pool.query(`SELECT * FROM leave_policies WHERE admin_id = $1`, [adminId]);
  const policy = policyRes.rows[0];
  const enabled = policy ? policy.enabled : false;
  const probMonths = policy ? policy.probation_months : 6;
  const probPer = policy ? policy.probation_per_month : 1;
  const regPer = policy ? policy.regular_per_month : 2;
  const startDate = policy ? policy.start_date : "2026-01-01";

  const empRes = await pool.query(
    `SELECT id, name, department, joining_date, notice_start_date FROM employees WHERE admin_id = $1 AND status = 'active'`,
    [adminId]
  );
  const employees = empRes.rows;

  const empIds = employees.map((e: any) => e.id);
  if (empIds.length === 0) {
    res.json({ enabled, employees: [] });
    return;
  }

  const leaves = await db.select().from(leavesTable)
    .where(inArray(leavesTable.employeeId, empIds));

  const result = employees.map((emp: any) => {
    const empLeaves = leaves.filter((l: any) => l.employeeId === emp.id);
    const used = empLeaves.filter((l: any) => l.status === "approved").reduce((sum: number, l: any) => sum + Number(l.days), 0);
    const pending = empLeaves.filter((l: any) => l.status === "pending").reduce((sum: number, l: any) => sum + Number(l.days), 0);

    const onNotice = !!emp.notice_start_date;
    const joiningDate = emp.joining_date || "2026-01-01";

    const { accrued, inProbation, currentRate } = calculateAccruedLeave(joiningDate, startDate, probMonths, probPer, regPer);

    const balance = onNotice ? 0 : Math.max(0, accrued - used);

    return {
      id: emp.id,
      name: emp.name,
      department: emp.department,
      joiningDate,
      onNotice,
      inProbation,
      currentRate,
      accrued: onNotice ? 0 : accrued,
      used,
      pending,
      balance,
    };
  });

  res.json({ enabled, employees: result });
});

router.patch("/employees/:id/notice", requireAuth, async (req, res): Promise<void> => {
  const { id } = req.params;
  const { noticeStartDate, lastWorkingDay } = req.body;
  await ensureLeavePolicyTables();

  const empId = Number(id);
  await pool.query(
    `UPDATE employees SET notice_start_date = $1, last_working_day = $2 WHERE id = $3`,
    [noticeStartDate || null, lastWorkingDay || null, empId]
  );

  res.json({ success: true });
});

export default router;
