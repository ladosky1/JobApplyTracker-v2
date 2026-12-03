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
import { REFRESH_TOKEN_COOKIE_NAME } from "../utils/authConstants.js";

describe("Auth session management", () => {
    let mongo: MongoMemoryServer;
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;

    let userId: string;
    let otherUserId: string;
    let currentSessionId: string;
    let otherSessionId: string;
    let accessToken: string;

    const jwtSecret = "test-only-jwt-secret";
    const refreshToken = "test-refresh-token";

    const hashToken = (token: string): string =>
        createHash("sha256").update(token).digest("hex");

    const authHeaders = () => ({
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
    });

    const createSession = async (
        ownerId: string,
        sessionId = new mongoose.Types.ObjectId().toString(),
        revokedAt: Date | null = null,
    ) => {
        await RefreshSession.create({
            _id: sessionId,
            user: ownerId,
            tokenHash: hashToken(`${refreshToken}-${sessionId}`),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt,
        });

        return sessionId;
    };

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
            name: "Session Test User",
            email: "sessions-test@example.com",
            passwordHash: "test-password-hash",
        });

        const otherUser = await User.create({
            name: "Other User",
            email: "other-sessions-test@example.com",
            passwordHash: "test-password-hash",
        });

        userId = user._id.toString();
        otherUserId = otherUser._id.toString();

        currentSessionId = await createSession(userId);
        otherSessionId = await createSession(userId);

        accessToken = jwt.sign(
            { id: userId, sid: currentSessionId },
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

    it("lists only the authenticated user's active sessions and marks the current one", async () => {
        const otherUserSessionId = await createSession(otherUserId);
        const revokedSessionId = await createSession(
            userId,
            new mongoose.Types.ObjectId().toString(),
            new Date(),
        );

        const response = await fetch(`${baseUrl}/api/auth/sessions`, {
            headers: authHeaders(),
        });

        assert.equal(response.status, 200);

        const body = (await response.json()) as {
            sessions: Array<{
                id: string;
                createdAt: string;
                expiresAt: string;
                isCurrent: boolean;
                tokenHash?: string;
                usedTokenHashes?: string[];
            }>;
        };

        assert.equal(body.sessions.length, 2);

        const currentSession = body.sessions.find(
            (session) => session.id === currentSessionId,
        );
        const otherSession = body.sessions.find(
            (session) => session.id === otherSessionId,
        );

        assert.ok(currentSession);
        assert.ok(otherSession);
        assert.equal(currentSession.isCurrent, true);
        assert.equal(otherSession.isCurrent, false);

        assert.ok(currentSession.createdAt);
        assert.ok(currentSession.expiresAt);

        assert.equal(
            body.sessions.some((session) => session.id === otherUserSessionId),
            false,
        );
        assert.equal(
            body.sessions.some((session) => session.id === revokedSessionId),
            false,
        );

        for (const session of body.sessions) {
            assert.equal("tokenHash" in session, false);
            assert.equal("usedTokenHashes" in session, false);
        }
    });

    it("revokes a session owned by the authenticated user", async () => {
        const response = await fetch(
            `${baseUrl}/api/auth/sessions/${otherSessionId}`,
            {
                method: "DELETE",
                headers: authHeaders(),
            },
        );

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            message: "Session revoked successfully.",
        });

        const revokedSession = await RefreshSession.findById(otherSessionId);
        assert.ok(revokedSession?.revokedAt);

        const currentSession = await RefreshSession.findById(currentSessionId);
        assert.equal(currentSession?.revokedAt, null);
    });

    it("does not allow a user to revoke another user's session", async () => {
        const otherUserSessionId = await createSession(otherUserId);

        const response = await fetch(
            `${baseUrl}/api/auth/sessions/${otherUserSessionId}`,
            {
                method: "DELETE",
                headers: authHeaders(),
            },
        );

        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), {
            message: "Session not found.",
        });

        const session = await RefreshSession.findById(otherUserSessionId);
        assert.equal(session?.revokedAt, null);
    });

    it("clears the refresh cookie when revoking the current session", async () => {
        const response = await fetch(
            `${baseUrl}/api/auth/sessions/${currentSessionId}`,
            {
                method: "DELETE",
                headers: authHeaders(),
            },
        );

        assert.equal(response.status, 200);

        const setCookie = response.headers.get("set-cookie");

        assert.ok(setCookie);
        assert.ok(setCookie.includes(`${REFRESH_TOKEN_COOKIE_NAME}=`));
        assert.match(setCookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);

        const session = await RefreshSession.findById(currentSessionId);
        assert.ok(session?.revokedAt);
    });

    it("revokes all active sessions and clears the refresh cookie", async () => {
        const response = await fetch(`${baseUrl}/api/auth/sessions`, {
            method: "DELETE",
            headers: authHeaders(),
        });

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            message: "All sessions revoked successfully.",
        });

        const setCookie = response.headers.get("set-cookie");

        assert.ok(setCookie);
        assert.ok(setCookie.includes(`${REFRESH_TOKEN_COOKIE_NAME}=`));
        assert.match(setCookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);

        const sessions = await RefreshSession.find({ user: userId });
        assert.equal(sessions.length, 2);
        assert.ok(sessions.every((session) => session.revokedAt !== null));
    });

    it("rejects unauthenticated requests to list sessions", async () => {
        const response = await fetch(`${baseUrl}/api/auth/sessions`);

        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), {
            message: "Not Authorized",
        });
    });

    it("rejects unauthenticated requests to revoke all sessions", async () => {
        const response = await fetch(`${baseUrl}/api/auth/sessions`, {
            method: "DELETE",
        });

        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), {
            message: "Not Authorized",
        });
    });
});