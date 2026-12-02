import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import RefreshSession from "../model/RefreshSession.js";
import {
    changePassword,
    logoutUser,
    refreshAccessToken,
} from "../services/authService.js";

let mongoServer: MongoMemoryServer;
let userId: string;
let refreshToken: string;
let sessionId: string;

const previousJwtSecret = process.env.JWT_SECRET;

const hashToken = (token: string): string =>
    createHash("sha256").update(token).digest("hex");

describe("Refresh-token session protection", () => {
    before(async () => {
        process.env.JWT_SECRET = "test-only-jwt-secret";

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const user = await User.create({
            name: "Refresh Test User",
            email: "refresh-test@example.com",
            passwordHash: await bcrypt.hash("old-password", 4),
        });

        userId = user._id.toString();
    });

    beforeEach(async () => {
        await RefreshSession.deleteMany({});

        refreshToken = "current-test-refresh-token";

        const session = await RefreshSession.create({
            user: userId,
            tokenHash: hashToken(refreshToken),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        sessionId = session._id.toString();
    });

    after(async () => {
        await mongoose.disconnect();
        await mongoServer.stop();

        if (previousJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = previousJwtSecret;
        }
    });

    it("rotates a valid refresh token and records the previous token as used", async () => {
        const result = await refreshAccessToken(refreshToken);

        assert.ok(result.accessToken);
        assert.ok(result.refreshToken);
        assert.notEqual(result.refreshToken, refreshToken);

        const session = await RefreshSession.findById(sessionId).select(
            "+tokenHash +usedTokenHashes",
        );

        assert.equal(session?.tokenHash, hashToken(result.refreshToken));
        assert.ok(session?.usedTokenHashes.includes(hashToken(refreshToken)));
    });

    it("rejects a previously used token and revokes its session", async () => {
        const previousToken = "previous-test-refresh-token";

        await RefreshSession.updateOne(
            { _id: sessionId },
            {
                $addToSet: { usedTokenHashes: hashToken(previousToken) },
            },
        );

        await assert.rejects(
            refreshAccessToken(previousToken),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );

        const session = await RefreshSession.findById(sessionId);

        assert.ok(session?.revokedAt);
    });

    it("rejects a revoked session", async () => {
        await RefreshSession.updateOne(
            { _id: sessionId },
            { $set: { revokedAt: new Date() } },
        );

        await assert.rejects(
            refreshAccessToken(refreshToken),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("rejects an expired session", async () => {
        await RefreshSession.updateOne(
            { _id: sessionId },
            { $set: { expiresAt: new Date(Date.now() - 1000) } },
        );

        await assert.rejects(
            refreshAccessToken(refreshToken),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("rejects an unknown refresh token", async () => {
        await assert.rejects(
            refreshAccessToken("unknown-refresh-token"),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("rejects a missing refresh token", async () => {
        await assert.rejects(
            refreshAccessToken(""),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("revokes a session on logout by session ID and rejects its refresh token", async () => {
        await logoutUser(undefined, sessionId);

        const session = await RefreshSession.findById(sessionId);
        assert.ok(session?.revokedAt);

        await assert.rejects(
            refreshAccessToken(refreshToken),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("revokes a session on logout by refresh token and rejects that token", async () => {
        await logoutUser(refreshToken);

        const session = await RefreshSession.findById(sessionId);
        assert.ok(session?.revokedAt);

        await assert.rejects(
            refreshAccessToken(refreshToken),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 401);
                return true;
            },
        );
    });

    it("revokes all of a user's sessions when their password changes", async () => {
        await RefreshSession.create({
            user: userId,
            tokenHash: hashToken("second-session-refresh-token"),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        await changePassword(userId, {
            currentPassword: "old-password",
            newPassword: "new-password",
        });

        const sessions = await RefreshSession.find({ user: userId });

        assert.equal(sessions.length, 2);
        assert.ok(sessions.every((session) => session.revokedAt));
    });
});