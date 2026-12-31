import { Router } from "express";
import { db, employeesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { checkStaffLimit } from "../lib/billing";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import {
  CreateEmployeeBody,
  UpdateEmployeeBody,
  GetEmployeeParams,
  UpdateEmployeeParams,
  DeleteEmployeeParams,
  ListEmployeesQueryParams,
} from "@workspace/api-zod";

const router = Router();

router.get("/employees", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const queryParams = ListEmployeesQueryParams.safeParse(req.query);
  const search = queryParams.success ? queryParams.data.search : undefined;
  const role = queryParams.success ? queryParams.data.role : undefined;

  let employees = await db.select().from(employeesTable).where(eq(employeesTable.adminId, adminId));

  if (search) {
    employees = employees.filter(e =>
      e.name.toLowerCase().includes(search.toLowerCase()) ||
      e.phone.includes(search)
    );
  }
  if (role) {
    employees = employees.filter(e => e.role === role);
  }

  res.json(employees.map(e => ({
    ...e,
    salary: Number(e.salary),
    createdAt: e.createdAt.toISOString(),
    passwordHash: undefined, // never expose password
  })));
});

router.post("/employees", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const parsed = CreateEmployeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Plan staff limit (Subscriptions & Billing)
  const limit = await checkStaffLimit(adminId);
  if (!limit.ok) {
    res.status(403).json({ error: limit.error, code: "STAFF_LIMIT_REACHED" });
    return;
  }

  const { password, ...employeeData } = parsed.data as any;

  let passwordHash = null;
  if (password) {
    passwordHash = await bcrypt.hash(password, 10);
  }
 // 👇 ADD THIS LINE HERE
  console.log("Password received:", password);
  console.log("PasswordHash to insert:", passwordHash);

  const [employee] = await db.insert(employeesTable).values({
    ...employeeData,
    adminId,
    salary: String(employeeData.salary),
    passwordHash,
  }).returning();

 console.log("Employee saved in DB:", JSON.stringify(employee));

  res.status(201).json({
    ...employee,
    salary: Number(employee.salary),
    createdAt: employee.createdAt.toISOString(),
    passwordHash: undefined,
  });
});

router.get("/employees/:id", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const params = GetEmployeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [employee] = await db.select().from(employeesTable)
    .where(and(eq(employeesTable.id, params.data.id), eq(employeesTable.adminId, adminId)));
  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  res.json({
    ...employee,
    salary: Number(employee.salary),
    createdAt: employee.createdAt.toISOString(),
    passwordHash: undefined,
  });
});

router.patch("/employees/:id", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const params = UpdateEmployeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateEmployeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { password, ...restData } = parsed.data as any;
  const updateData: any = { ...restData };

  if (updateData.salary !== undefined) {
    updateData.salary = String(updateData.salary);
  }

  // Only admin can change password
  if (password) {
    updateData.passwordHash = await bcrypt.hash(password, 10);
  }

  const [employee] = await db.update(employeesTable)
    .set(updateData)
    .where(and(eq(employeesTable.id, params.data.id), eq(employeesTable.adminId, adminId)))
    .returning();

  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  res.json({
    ...employee,
    salary: Number(employee.salary),
    createdAt: employee.createdAt.toISOString(),
    passwordHash: undefined,
  });
});

// Change password — admin only
router.patch("/employees/:id/change-password", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const id = parseInt(req.params.id);
  const { password } = req.body;

  if (!password || password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const [employee] = await db.update(employeesTable)
    .set({ passwordHash })
    .where(and(eq(employeesTable.id, id), eq(employeesTable.adminId, adminId)))
    .returning();

  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  res.json({ success: true, message: "Password updated successfully" });
});


// Delete ALL staff for the logged-in admin's company. Admin only.
router.delete("/employees", requireAuth, async (req, res): Promise<void> => {
  const { adminId, role, userId } = (req as any).user;
  if (role === "employee" || !userId) {
    res.status(403).json({ error: "Only an admin can delete all staff" });
    return;
  }

  const deleted = await db.delete(employeesTable)
    .where(eq(employeesTable.adminId, adminId))
    .returning({ id: employeesTable.id });

  res.json({ success: true, deletedCount: deleted.length });
});

router.delete("/employees/:id", requireAuth, async (req, res): Promise<void> => {
  const { adminId } = (req as any).user;
  const params = DeleteEmployeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [employee] = await db.delete(employeesTable)
    .where(and(eq(employeesTable.id, params.data.id), eq(employeesTable.adminId, adminId)))
    .returning();

  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  res.sendStatus(204);
});

// Employee self-login
router.post("/auth/employee-login", async (req, res): Promise<void> => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ error: "Email/Phone and password required" });
    return;
  }

  const cleanInput = String(email).trim();
  const lowerInput = cleanInput.toLowerCase();
  const digitsOnly = cleanInput.replace(/[^0-9]/g, "");

  const employees = await db.select().from(employeesTable);
  const employee = employees.find(e => {
    const matchEmail = e.email && e.email.toLowerCase() === lowerInput;
    const empPhoneDigits = e.phone ? e.phone.replace(/[^0-9]/g, "") : "";
    const matchPhone = digitsOnly.length >= 10 && empPhoneDigits.endsWith(digitsOnly);
    return matchEmail || matchPhone;
  });

  if (!employee) {
    res.status(401).json({ error: "Invalid email/phone or password" });
    return;
  }

  if (!employee.passwordHash) {
    res.status(401).json({ error: "No password set for this employee account yet. Please ask your admin to set a password for you." });
    return;
  }

  const valid = await bcrypt.compare(password, employee.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email/phone or password" });
    return;
  }

  const isAdminRole = employee.accessRole === "admin" || employee.role === "admin";
  const effectiveRole = isAdminRole ? "admin" : "employee";

  const token = jwt.sign(
    {
      employeeId: employee.id,
      adminId: employee.adminId,
      userId: isAdminRole ? employee.adminId : undefined,
      role: effectiveRole,
      email: employee.email || cleanInput,
      name: employee.name,
      accessRole: employee.accessRole || "employee",
    },
    process.env.JWT_SECRET!,
    { expiresIn: "3650d" } // 10 Years / Permanent Token
  );

  res.json({
    token,
    employee: {
      id: employee.id,
      name: employee.name,
      email: employee.email || cleanInput,
      role: effectiveRole,
      accessRole: employee.accessRole || "employee",
      department: employee.department,
      adminId: employee.adminId,
      facePhotoUrl: employee.facePhotoUrl,
      photoUrl: employee.facePhotoUrl,
    }
  });
});

// Upload/Update employee profile photo
router.post("/me/photo", requireAuth, async (req, res): Promise<void> => {
  const { photoBase64 } = req.body;
  if (!photoBase64) {
    res.status(400).json({ error: "photoBase64 is required" });
    return;
  }

  const raw = typeof photoBase64 === "string" ? photoBase64 : "";
  const clean = raw.replace(/^data:image\/\w+;base64,/, "");
  if (!clean) {
    res.status(400).json({ error: "Invalid image data" });
    return;
  }

  const buf = Buffer.from(clean, "base64");
  if (buf.length > 6 * 1024 * 1024) {
    res.status(400).json({ error: "Photo size must be less than 6 MB" });
    return;
  }

  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const ext = isPng ? "png" : "jpg";

  const PHOTOS_DIR = path.join(process.cwd(), "uploads", "photos");
  mkdirSync(PHOTOS_DIR, { recursive: true });

  const userRole = (req as any).user.role;
  const userId = (req as any).user.id || (req as any).user.userId;
  const employeeId = (req as any).user.employeeId;

  const filename = `profile-${userRole === "employee" ? employeeId : userId}-${Date.now()}.${ext}`;
  writeFileSync(path.join(PHOTOS_DIR, filename), buf);

  const photoUrl = `/api/uploads/photos/${filename}`;

  if (userRole === "employee" && employeeId) {
    await db.update(employeesTable)
      .set({ facePhotoUrl: photoUrl })
      .where(eq(employeesTable.id, employeeId));
  }

  res.json({ photoUrl, facePhotoUrl: photoUrl });
});

// Admin reset employee password
router.post("/auth/reset-employee-password", requireAuth, async (req, res): Promise<void> => {
  const { adminId, role, userId } = (req as any).user;
  if (role !== "admin" || !userId) {
    res.status(403).json({ error: "Only an admin can reset an employee's password" });
    return;
  }

  const { email, newPassword } = req.body;
  if (!email || !newPassword || String(newPassword).length < 6) {
    res.status(400).json({ error: "Email and a password of at least 6 characters are required" });
    return;
  }

  const hash = await bcrypt.hash(String(newPassword), 10);
  const [employee] = await db.update(employeesTable)
    .set({ passwordHash: hash })
    .where(and(eq(employeesTable.email, email), eq(employeesTable.adminId, adminId)))
    .returning();
  if (!employee) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }
  res.json({ success: true });
});


export default router;