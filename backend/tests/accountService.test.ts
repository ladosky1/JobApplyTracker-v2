import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import PendingEmailChange from "../model/PendingEmailChange.js";
import RefreshSession from "../model/RefreshSession.js";
import authRoutes from "../routes/authRoutes.js";
import { errorHandler } from "../middleware/errorHandler.js";
import { hashVerificationCode } from "../utils/verificationCode.js";

describe("Account email change", () => {
    let mongo: MongoMemoryServer;
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;

    let userId: string;
    let otherUserId: string;
    let accessToken: string;

    const jwtSecret = "test-only-jwt-secret";
    const verificationCode = "123456";

    const authHeaders = () => ({
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
    });

    const requestEmailChange = async (newEmail: string) =>
        fetch(`${baseUrl}/api/auth/me/email-change`, {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({ newEmail }),
        });

    const verifyEmailChange = async (code = verificationCode) =>
        fetch(`${baseUrl}/api/auth/me/email-change/verify`, {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({ code }),
        });

    const createPendingEmailChange = async (
        ownerId: string,
        email: string,
        code = verificationCode,
        expiresAt = new Date(Date.now() + 15 * 60 * 1000),
    ) =>
        PendingEmailChange.create({
            user: ownerId,
            email,
            verificationCodeHash: hashVerificationCode(code),
            verificationCodeExpiresAt: expiresAt,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

    before(async () => {
        process.env.JWT_SECRET = jwtSecret;
        process.env.AUTH_CODE_SECRET = "test-only-auth-code-secret";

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
        await Promise.all([
            PendingEmailChange.deleteMany({}),
            RefreshSession.deleteMany({}),
            User.deleteMany({}),
        ]);

        const user = await User.create({
            name: "Email Change User",
            email: "email-change-user@example.com",
            passwordHash: "test-password-hash",
        });

        const otherUser = await User.create({
            name: "Other User",
            email: "other-email-change-user@example.com",
            passwordHash: "test-password-hash",
        });

        userId = user._id.toString();
        otherUserId = otherUser._id.toString();

        accessToken = jwt.sign(
            {
                id: userId,
                sid: new mongoose.Types.ObjectId().toString(),
            },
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

    describe("POST /me/email-change", () => {
        it("rejects unauthenticated requests", async () => {
            const response = await fetch(
                `${baseUrl}/api/auth/me/email-change`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        newEmail: "new-email@example.com",
                    }),
                },
            );

            assert.equal(response.status, 401);
        });

        it("rejects the user's current email", async () => {
            const response = await requestEmailChange(
                "email-change-user@example.com",
            );

            assert.equal(response.status, 400);
            assert.equal(
                await PendingEmailChange.countDocuments({ user: userId }),
                0,
            );
        });

        it("rejects an email already owned by another user", async () => {
            const response = await requestEmailChange(
                "other-email-change-user@example.com",
            );

            assert.equal(response.status, 409);
            assert.equal(
                await PendingEmailChange.countDocuments({ user: userId }),
                0,
            );
        });

        it("rejects an email pending for another user", async () => {
            await createPendingEmailChange(
                otherUserId,
                "reserved-email@example.com",
            );

            const response = await requestEmailChange(
                "reserved-email@example.com",
            );

            assert.equal(response.status, 409);
            assert.equal(
                await PendingEmailChange.countDocuments({ user: userId }),
                0,
            );
        });

        it("creates a pending email change for a valid new email", async () => {
            const response = await requestEmailChange(
                "new-email-change@example.com",
            );

            assert.equal(response.status, 200);

            const pending = await PendingEmailChange.findOne({
                user: userId,
            }).select("+verificationCodeHash");

            assert.ok(pending);
            assert.equal(pending.email, "new-email-change@example.com");
            assert.ok(pending.verificationCodeHash);
            assert.ok(pending.verificationCodeExpiresAt.getTime() > Date.now());

            const user = await User.findById(userId);
            assert.equal(user?.email, "email-change-user@example.com");
        });

        it("normalizes the requested email before saving it", async () => {
            const response = await requestEmailChange(
                "  NEW-EMAIL-CHANGE@example.com  ",
            );

            assert.equal(response.status, 200);

            const pending = await PendingEmailChange.findOne({ user: userId });
            assert.equal(pending?.email, "new-email-change@example.com");
        });

        it("replaces the user's existing pending email change", async () => {
            await createPendingEmailChange(
                userId,
                "old-pending-email@example.com",
            );

            const response = await requestEmailChange(
                "replacement-email@example.com",
            );

            assert.equal(response.status, 200);

            const pendingChanges = await PendingEmailChange.find({
                user: userId,
            });

            assert.equal(pendingChanges.length, 1);
            assert.equal(
                pendingChanges[0]?.email,
                "replacement-email@example.com",
            );
        });
    });

    describe("POST /me/email-change/verify", () => {
        it("rejects unauthenticated requests", async () => {
            const response = await fetch(
                `${baseUrl}/api/auth/me/email-change/verify`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ code: verificationCode }),
                },
            );

            assert.equal(response.status, 401);
        });

        it("rejects verification when no pending change exists", async () => {
            const response = await verifyEmailChange();

            assert.equal(response.status, 400);
            const user = await User.findById(userId);
            assert.equal(user?.email, "email-change-user@example.com");
        });

        it("rejects an invalid verification code without changing the email", async () => {
            await createPendingEmailChange(
                userId,
                "new-email-change@example.com",
            );

            const response = await verifyEmailChange("000000");

            assert.equal(response.status, 400);

            const user = await User.findById(userId);
            const pending = await PendingEmailChange.findOne({ user: userId });

            assert.equal(user?.email, "email-change-user@example.com");
            assert.ok(pending);
        });

        it("rejects an expired verification code", async () => {
            await createPendingEmailChange(
                userId,
                "new-email-change@example.com",
                verificationCode,
                new Date(Date.now() - 60 * 1000),
            );

            const response = await verifyEmailChange();

            assert.equal(response.status, 400);

            const user = await User.findById(userId);
            assert.equal(user?.email, "email-change-user@example.com");
        });

        it("updates the email and removes the pending change after valid verification", async () => {
            await createPendingEmailChange(
                userId,
                "new-email-change@example.com",
            );

            const response = await verifyEmailChange();

            assert.equal(response.status, 200);

            const user = await User.findById(userId);
            const pending = await PendingEmailChange.findOne({ user: userId });

            assert.equal(user?.email, "new-email-change@example.com");
            assert.equal(pending, null);
        });

        it("rejects a pending email that has since been claimed by another user", async () => {
            await createPendingEmailChange(
                userId,
                "claimed-email@example.com",
            );

            await User.create({
                name: "New Owner",
                email: "claimed-email@example.com",
                passwordHash: "test-password-hash",
            });

            const response = await verifyEmailChange();

            assert.equal(response.status, 409);

            const user = await User.findById(userId);
            const pending = await PendingEmailChange.findOne({ user: userId });

            assert.equal(user?.email, "email-change-user@example.com");
            assert.ok(pending);
        });
    });
});