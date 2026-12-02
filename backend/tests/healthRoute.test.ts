import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import express from "express";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import healthRoutes from "../routes/healthRoutes.js";

describe("Health endpoints", () => {
    let mongo: MongoMemoryServer;
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;

    before(async () => {
        mongo = await MongoMemoryServer.create();
        await mongoose.connect(mongo.getUri());

        const app = express();
        app.use("/health", healthRoutes);

        server = app.listen(0);
        await new Promise<void>((resolve) => server.once("listening", resolve));

        const address = server.address();

        if (!address || typeof address === "string") {
            throw new Error("Could not determine test server address");
        }

        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    after(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close((error) => {
                if (error) reject(error);
                else resolve();
            });
        });

        await mongoose.disconnect();
        await mongo.stop();
    });

    it("returns 200 from the liveness endpoint", async () => {
        const response = await fetch(`${baseUrl}/health/live`);

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { status: "ok" });
    });

    it("returns 200 from readiness when MongoDB is connected", async () => {
        const response = await fetch(`${baseUrl}/health/ready`);

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { status: "ready" });
    });

    it("returns 503 from readiness when MongoDB is disconnected", async () => {
        await mongoose.disconnect();

        const response = await fetch(`${baseUrl}/health/ready`);

        assert.equal(response.status, 503);
        assert.deepEqual(await response.json(), {
            status: "unavailable",
        });
    });
});