import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import type { Server } from "node:http";
import { waitForReminderSchedulerToFinish } from "./services/reminderScheduler.js";

import { env } from "./config/env.js";
import connectDB from "./config/db.js";
import opportunityRoutes from "./routes/opportunityRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { startReminderScheduler } from "./services/reminderScheduler.js";

const app = express();
app.use("/api/health", healthRoutes);

app.use(helmet());

app.use(express.json({ limit: "100kb" }));

app.use(
    cors({
        origin: env.CLIENT_URL,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    }),
);

app.use("/api/opportunities", opportunityRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/categories", categoryRoutes);

app.use(errorHandler);

let httpServer: Server | undefined;
let reminderScheduler: NodeJS.Timeout | undefined;
let isShuttingDown = false;

const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) return;

    isShuttingDown = true;
    console.log(`${signal} received. Starting graceful shutdown.`);

    if (reminderScheduler) {
        clearInterval(reminderScheduler);
    }

    try {
        if (httpServer) {
            await new Promise<void>((resolve, reject) => {
                httpServer!.close((error) => {
                    if (error) reject(error);
                    else resolve();
                });
            });
        }

        await waitForReminderSchedulerToFinish();
        await mongoose.disconnect();

        console.log("Graceful shutdown complete.");
    } catch (error) {
        console.error("Error during graceful shutdown:", error);
        process.exitCode = 1;
    }
};

const startServer = async (): Promise<void> => {
    try {
        await connectDB();

        reminderScheduler = startReminderScheduler();

        httpServer = app.listen(env.PORT, () => {
            console.log(`Server is running on port ${env.PORT}`);
        });
    } catch (error) {
        console.error("Failed to start server:", error);
        process.exitCode = 1;
    }
};

process.on("SIGINT", () => {
    void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
});

process.on("unhandledRejection", (reason: unknown) => {
    console.error("Unhandled promise rejection:", reason);

    void shutdown("unhandledRejection").finally(() => {
        process.exitCode = 1;
    });
});

process.on("uncaughtException", (error: Error) => {
    console.error("Uncaught exception:", error);

    void shutdown("uncaughtException").finally(() => {
        process.exitCode = 1;
    });
});

void startServer();