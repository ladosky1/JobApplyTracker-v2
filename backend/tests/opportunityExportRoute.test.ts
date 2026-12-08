import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import Category from "../model/Category.js";
import Opportunity from "../model/Opportunity.js";
import RefreshSession from "../model/RefreshSession.js";

import opportunityRoutes from "../routes/opportunityRoutes.js";
import { errorHandler } from "../middleware/errorHandler.js";

describe("Opportunity CSV export route", () => {
    let mongo: MongoMemoryServer;
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let baseUrl: string;

    let userId: string;
    let accessToken: string;

    const jwtSecret = "test-only-jwt-secret";

    const authHeaders = () => ({
        Authorization: `Bearer ${accessToken}`,
    });

    before(async () => {
        process.env.JWT_SECRET = jwtSecret;

        mongo = await MongoMemoryServer.create();
        await mongoose.connect(mongo.getUri());

        const app = express();
        app.use("/api/opportunities", opportunityRoutes);
        app.use(errorHandler);

        server = app.listen(0);
        await new Promise<void>((resolve) =>
            server.once("listening", resolve),
        );

        const address = server.address();

        if (!address || typeof address === "string") {
            throw new Error("Could not determine test server address");
        }

        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    beforeEach(async () => {
        await Opportunity.deleteMany({});
        await Category.deleteMany({});
        await RefreshSession.deleteMany({});
        await User.deleteMany({});

        const user = await User.create({
            name: "Export Test User",
            email: "export-test@example.com",
            passwordHash: "test-password-hash",
        });

        const otherUser = await User.create({
            name: "Other User",
            email: "other-export-test@example.com",
            passwordHash: "test-password-hash",
        });

        userId = user._id.toString();

        const sessionId = new mongoose.Types.ObjectId().toString();

        await RefreshSession.create({
            _id: sessionId,
            user: userId,
            tokenHash: createHash("sha256")
                .update(`test-refresh-token-${sessionId}`)
                .digest("hex"),
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        accessToken = jwt.sign(
            { id: userId, sid: sessionId },
            jwtSecret,
            { expiresIn: "15m" },
        );

        const userCategory = await Category.create({
            user: user._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        const otherUserCategory = await Category.create({
            user: otherUser._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        await Opportunity.create({
            user: user._id,
            type: "job",
            title: "Frontend Developer",
            organizationName: "Example Company",
            category: userCategory._id,
            status: "applied",
        });

        await Opportunity.create({
            user: otherUser._id,
            type: "job",
            title: "Private Other User Opportunity",
            organizationName: "Other Company",
            category: otherUserCategory._id,
            status: "applied",
        });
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

    it("downloads only the authenticated user's opportunities as CSV", async () => {
        const response = await fetch(
            `${baseUrl}/api/opportunities/export`,
            { headers: authHeaders() },
        );

        assert.equal(response.status, 200);
        assert.match(
            response.headers.get("content-type") ?? "",
            /^text\/csv(?:;|$)/i,
        );
        assert.equal(
            response.headers.get("content-disposition"),
            'attachment; filename="opportunities.csv"',
        );

        const csv = await response.text();

        assert.match(csv, /^"Type","Title","Organization"/);
        assert.ok(csv.includes('"Frontend Developer"'));
        assert.ok(csv.includes('"Example Company"'));
        assert.ok(!csv.includes("Private Other User Opportunity"));
        assert.ok(!csv.includes("Other Company"));
    });

    it("rejects requests without authentication", async () => {
        const response = await fetch(
            `${baseUrl}/api/opportunities/export`,
        );

        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), {
            message: "Not Authorized",
        });
    });
});