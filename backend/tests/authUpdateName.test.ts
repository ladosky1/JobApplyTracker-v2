import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import RefreshSession from "../model/RefreshSession.js";
import authRoutes from "../routes/authRoutes.js";
import { errorHandler } from "../middleware/errorHandler.js";

describe("PATCH /api/auth/me/name", () => {
    let mongo: MongoMemoryServer;
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;
    let userId: string;
    let accessToken: string;

    const jwtSecret = "test-only-jwt-secret";
    const hashToken = (token: string): string =>
        createHash("sha256").update(token).digest("hex");

    const authHeaders = () => ({
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
    });

    before(async () => {
        process.env.JWT_SECRET = jwtSecret;

        mongo = await MongoMemoryServer.create();
        await mongoose.connect(mongo.getUri());

        const app = express();
        app.use(express.json());
        app.use("/api/auth", authRoutes);
        app.use(errorHandler);

        server = app.listen(0);
        await new Promise<void>((resolve) => server.once("listening", resolve));

        const address = server.address();

        if (!address || typeof address === "string") {
            throw new Error("Could not determine test server address");
        }

        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    beforeEach(async () => {
        await RefreshSession.deleteMany({});
        await User.deleteMany({});

        const user = await User.create({
            name: "Original Name",
            email: "update-name-test@example.com",
            passwordHash: "test-password-hash",
        });

        userId = user._id.toString();

        const sessionId = new mongoose.Types.ObjectId().toString();
        const refreshToken = "test-refresh-token";

        await RefreshSession.create({
            _id: sessionId,
            user: userId,
            tokenHash: hashToken(refreshToken),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        accessToken = jwt.sign(
            { id: userId, sid: sessionId },
            jwtSecret,
            { expiresIn: "15m" },
        );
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

    it("updates and persists the authenticated user's display name", async () => {
        const response = await fetch(`${baseUrl}/api/auth/me/name`, {
            method: "PATCH",
            headers: authHeaders(),
            body: JSON.stringify({ name: "  Updated Name  " }),
        });

        assert.equal(response.status, 200);

        const body = (await response.json()) as {
            user: {
                _id: string;
                name: string;
                email: string;
            };
        };

        assert.equal(body.user._id, userId);
        assert.equal(body.user.name, "Updated Name");
        assert.equal(body.user.email, "update-name-test@example.com");

        const savedUser = await User.findById(userId);
        assert.equal(savedUser?.name, "Updated Name");
    });

    it("rejects a name shorter than two characters", async () => {
        const response = await fetch(`${baseUrl}/api/auth/me/name`, {
            method: "PATCH",
            headers: authHeaders(),
            body: JSON.stringify({ name: "A" }),
        });

        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), {
            message: "Validation failed.",
            errors: [
                {
                    field: "body.name",
                    message: "Name must be at least 2 characters.",
                },
            ],
        });

        const savedUser = await User.findById(userId);
        assert.equal(savedUser?.name, "Original Name");
    });

    it("rejects a name longer than 80 characters", async () => {
        const response = await fetch(`${baseUrl}/api/auth/me/name`, {
            method: "PATCH",
            headers: authHeaders(),
            body: JSON.stringify({ name: "A".repeat(81) }),
        });

        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), {
            message: "Validation failed.",
            errors: [
                {
                    field: "body.name",
                    message: "Name cannot exceed 80 characters.",
                },
            ],
        });
    });

    it("rejects requests without authentication", async () => {
        const response = await fetch(`${baseUrl}/api/auth/me/name`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Updated Name" }),
        });

        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), {
            message: "Not Authorized",
        });

        const savedUser = await User.findById(userId);
        assert.equal(savedUser?.name, "Original Name");
    });
});