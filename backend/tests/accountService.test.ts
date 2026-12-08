import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:net";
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
    let smtpServer: Server;
    let appServer: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;

    let userId: string;
    let otherUserId: string;
    let currentSessionId: string;
    let accessToken: string;

    const jwtSecret = "test-only-jwt-secret";
    const authCodeSecret = "test-only-auth-code-secret";
    const verificationCode = "123456";

    const hashToken = (token: string): string =>
        createHash("sha256").update(token).digest("hex");

    // Minimal local SMTP sink for Nodemailer. It accepts test messages and
    // discards them; no real email is sent.
    const startSmtpSink = async (): Promise<Server> => {
        const server = createServer((socket) => {
            socket.setEncoding("utf8");
            socket.write("220 localhost ESMTP test sink\r\n");

            let buffer = "";
            let readingData = false;
            let messageData = "";

            socket.on("data", (chunk: string) => {
                buffer += chunk;

                while (buffer.length > 0) {
                    if (readingData) {
                        const end = buffer.indexOf("\r\n.\r\n");

                        if (end === -1) {
                            messageData += buffer;
                            buffer = "";
                            return;
                        }

                        messageData += buffer.slice(0, end);
                        buffer = buffer.slice(end + 5);
                        readingData = false;
                        messageData = "";
                        socket.write("250 2.0.0 Message accepted\r\n");
                        continue;
                    }

                    const lineEnd = buffer.indexOf("\r\n");
                    if (lineEnd === -1) return;

                    const line = buffer.slice(0, lineEnd);
                    buffer = buffer.slice(lineEnd + 2);

                    const command = line.toUpperCase();

                    if (command.startsWith("EHLO") || command.startsWith("HELO")) {
                        socket.write(
                            "250-localhost\r\n" +
                                "250-AUTH PLAIN LOGIN\r\n" +
                                "250 8BITMIME\r\n",
                        );
                    } else if (command.startsWith("AUTH ")) {
                        socket.write("235 2.7.0 Authentication successful\r\n");
                    } else if (command.startsWith("MAIL FROM:")) {
                        socket.write("250 2.1.0 Sender accepted\r\n");
                    } else if (command.startsWith("RCPT TO:")) {
                        socket.write("250 2.1.5 Recipient accepted\r\n");
                    } else if (command === "DATA") {
                        readingData = true;
                        socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
                    } else if (command === "RSET") {
                        socket.write("250 2.0.0 Reset\r\n");
                    } else if (command === "NOOP") {
                        socket.write("250 2.0.0 OK\r\n");
                    } else if (command === "QUIT") {
                        socket.write("221 2.0.0 Bye\r\n");
                        socket.end();
                    } else {
                        socket.write("250 2.0.0 OK\r\n");
                    }
                }
            });
        });

        await new Promise<void>((resolve, reject) => {
            server.once("error", reject);
            server.listen(0, "127.0.0.1", () => {
                server.removeListener("error", reject);
                resolve();
            });
        });

        const address = server.address();
        if (!address || typeof address === "string") {
            throw new Error("Could not determine test SMTP port");
        }

        process.env.SMTP_HOST = "127.0.0.1";
        process.env.SMTP_PORT = String(address.port);
        process.env.SMTP_SECURE = "false";
        process.env.SMTP_USER = "test-user";
        process.env.SMTP_PASS = "test-password";
        process.env.EMAIL_FROM = "test@example.com";

        return server;
    };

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

    const createSession = async (
        ownerId: string,
        sessionId = new mongoose.Types.ObjectId().toString(),
    ): Promise<string> => {
        await RefreshSession.create({
            _id: sessionId,
            user: ownerId,
            tokenHash: hashToken(`test-refresh-token-${sessionId}`),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        return sessionId;
    };

    const createPendingEmailChange = async (
        ownerId: string,
        email: string,
        code = verificationCode,
        codeExpiresAt = new Date(Date.now() + 15 * 60 * 1000),
    ) =>
        PendingEmailChange.create({
            user: ownerId,
            email,
            verificationCodeHash: hashVerificationCode(code),
            verificationCodeExpiresAt: codeExpiresAt,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

    before(async () => {
        process.env.NODE_ENV = "test";
        process.env.JWT_SECRET = jwtSecret;
        process.env.AUTH_CODE_SECRET = authCodeSecret;

        mongo = await MongoMemoryServer.create();
        await mongoose.connect(mongo.getUri());

        smtpServer = await startSmtpSink();

        const app = express();
        app.use(express.json());
        app.use("/api/auth", authRoutes);
        app.use(errorHandler);

        appServer = app.listen(0);
        await new Promise<void>((resolve) =>
            appServer.once("listening", resolve),
        );

        const address = appServer.address();
        if (!address || typeof address === "string") {
            throw new Error("Could not determine test server port");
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

        // protect() requires a real, active RefreshSession matching the JWT sid.
        currentSessionId = await createSession(userId);

        accessToken = jwt.sign(
            { id: userId, sid: currentSessionId },
            jwtSecret,
            { expiresIn: "15m" },
        );
    });

    after(async () => {
        await new Promise<void>((resolve, reject) => {
            appServer.close((error) => {
                if (error) reject(error);
                else resolve();
            });
        });

        await new Promise<void>((resolve, reject) => {
            smtpServer.close((error) => {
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

        it("creates a pending change and sends the verification email", async () => {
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
            assert.ok(
                pending.verificationCodeExpiresAt.getTime() > Date.now(),
            );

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

        it("rejects an invalid code without changing the email", async () => {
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

        it("updates the email and deletes the pending change after valid verification", async () => {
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

        it("rejects a pending email that has since been claimed", async () => {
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