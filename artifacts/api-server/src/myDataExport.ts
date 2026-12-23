import type { Express, Response } from "express";
import { pool } from "./db";
import { requireAuth, type AuthenticatedRequest } from "./authMiddleware";
import { collectUserData, exportAllowed, sendUserExport, type UserExportConfig } from "./lib/userDataExport";

// GET /api/auth/me/export : the signed-in user downloads their own data as JSON:
// their account plus every row with their user_id (tasks, subtasks, contacts, notes, stats).
export const EXPORT_CONFIG: UserExportConfig = {
  app: "i-get-it-done",
  usersTable: "users",
  usersIdColumn: "id",
  ownerColumns: ["user_id", "author_id"],
};

export function registerMyDataExport(app: Express) {
  app.get("/api/auth/me/export", requireAuth as any, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    if (!exportAllowed(userId)) {
      res.status(429).json({ error: "Please wait a minute before exporting again." });
      return;
    }
    try {
      const data = await collectUserData(pool as any, userId, EXPORT_CONFIG);
      sendUserExport(res, data, "i-get-it-done");
    } catch (e) {
      console.error("my-data export failed", (e as Error).message);
      res.status(500).json({ error: "Export failed. Please try again." });
    }
  });
}
