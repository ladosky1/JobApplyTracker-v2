import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/live", (_req, res) => {
    res.status(200).json({ status: "ok" });
});

router.get("/ready", async (_req, res) => {
    try {
        const db = mongoose.connection.db;

        if (mongoose.connection.readyState !== 1 || !db) {
            return res.status(503).json({ status: "unavailable" });
        }

        await db.admin().ping();

        return res.status(200).json({ status: "ready" });
    } catch {
        return res.status(503).json({ status: "unavailable" });
    }
});

export default router;