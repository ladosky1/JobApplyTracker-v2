import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import User from "../model/User.js";
import Opportunity from "../model/Opportunity.js";
import Category from "../model/Category.js";
import RefreshSession from "../model/RefreshSession.js";
import PendingEmailChange from "../model/PendingEmailChange.js";
import { deleteAccount } from "../services/accountService.js";
import { AppError } from "../errors/AppError.js";

describe("deleteAccount", () => {
    let mongo: MongoMemoryReplSet;
    let userId: string;
    let otherUserId: string;
    let passwordHash: string;

    before(async () => {
        mongo = await MongoMemoryReplSet.create();
        await mongoose.connect(mongo.getUri());
    });

    beforeEach(async () => {
        await Promise.all([
            User.deleteMany({}),
            Opportunity.deleteMany({}),
            Category.deleteMany({}),
            RefreshSession.deleteMany({}),
            PendingEmailChange.deleteMany({}),
        ]);

        passwordHash = await bcrypt.hash("correct-password", 4);

        const user = await User.create({
            name: "Account Owner",
            email: "owner@example.com",
            passwordHash,
        });

        const otherUser = await User.create({
            name: "Other Owner",
            email: "other@example.com",
            passwordHash,
        });

        userId = user._id.toString();
        otherUserId = otherUser._id.toString();
    });

    after(async () => {
        await mongoose.disconnect();
        await mongo.stop();
    });

    it("deletes the user's account and owned data without affecting another user", async () => {
        const ownedCategory = await Category.create({
            user: userId,
            name: "Applications",
            normalizedName: "applications",
            type: "job",
        });

        const otherCategory = await Category.create({
            user: otherUserId,
            name: "Other Applications",
            normalizedName: "other applications",
            type: "job",
        });

        await Opportunity.create([
            {
                user: userId,
                type: "job",
                title: "Owned opportunity",
                category: ownedCategory._id,
                status: "saved",
            },
            {
                user: otherUserId,
                type: "job",
                title: "Other user's opportunity",
                category: otherCategory._id,
                status: "saved",
            },
        ]);

        await RefreshSession.create({
            user: userId,
            tokenHash: "owned-session-token-hash",
            usedTokenHashes: [],
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            revokedAt: null,
        });

        await PendingEmailChange.create({
            user: userId,
            email: "new-owner@example.com",
            verificationCodeHash: "verification-hash",
            verificationCodeExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        await deleteAccount(userId, "correct-password");

        assert.equal(await User.exists({ _id: userId }), null);
        assert.equal(await Opportunity.countDocuments({ user: userId }), 0);
        assert.equal(await Category.countDocuments({ user: userId }), 0);
        assert.equal(await RefreshSession.countDocuments({ user: userId }), 0);
        assert.equal(
            await PendingEmailChange.countDocuments({ user: userId }),
            0,
        );

        assert.ok(await User.exists({ _id: otherUserId }));
        assert.equal(
            await Opportunity.countDocuments({ user: otherUserId }),
            1,
        );
        assert.equal(
            await Category.countDocuments({ user: otherUserId }),
            1,
        );
    });

    it("rejects an incorrect password and preserves the account and its data", async () => {
        const category = await Category.create({
            user: userId,
            name: "Applications",
            normalizedName: "applications",
            type: "job",
        });

        await Opportunity.create({
            user: userId,
            type: "job",
            title: "Keep this opportunity",
            category: category._id,
            status: "saved",
        });

        await assert.rejects(
            deleteAccount(userId, "wrong-password"),
            (error: unknown) =>
                error instanceof AppError && error.statusCode === 400,
        );

        assert.ok(await User.exists({ _id: userId }));
        assert.equal(await Opportunity.countDocuments({ user: userId }), 1);
        assert.equal(await Category.countDocuments({ user: userId }), 1);
    });
});