import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import Category from "../model/Category.js";
import Opportunity from "../model/Opportunity.js";
import { 
    claimDueReminder,
    processDueReminders 
} from "../services/reminderScheduler.js";

let mongoServer: MongoMemoryServer;
let userId: mongoose.Types.ObjectId;
let categoryId: mongoose.Types.ObjectId;

const sendFakeEmail = async () => {};

describe("Reminder scheduler", () => {
    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const user = await User.create({
            name: "Reminder Test",
            email: "reminder@test.com",
            passwordHash: "test-hash",
        });

        const category = await Category.create({
            user: user._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        userId = user._id;
        categoryId = category._id;
    });

    beforeEach(async () => {
        await Opportunity.deleteMany({});
    });

    after(async () => {
        await mongoose.disconnect();
        await mongoServer.stop();
    });

    it("sends a due reminder and records it as sent", async () => {
        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Frontend Developer",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(Date.now() - 60_000),
        });

        let sendCount = 0;

        await processDueReminders(async () => {
            sendCount += 1;
        });

        const updated = await Opportunity.findById(opportunity._id);

        assert.equal(sendCount, 1);
        assert.ok(updated?.followUpEmailSentAt);
        assert.equal(updated?.followUpEmailClaimedAt, null);
        assert.equal(updated?.followUpEmailAttempts, 1);
    });

    it("does not send reminders for terminal opportunities", async () => {
        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Frontend Developer",
            category: categoryId,
            status: "rejected",
            followUpAt: new Date(Date.now() - 60_000),
        });

        let sendCount = 0;

        await processDueReminders(async () => {
            sendCount += 1;
        });

        const updated = await Opportunity.findById(opportunity._id);

        assert.equal(sendCount, 0);
        assert.equal(updated?.followUpEmailSentAt, null);
        assert.equal(updated?.followUpEmailAttempts, 0);
    });

    it("keeps the claim after a send failure so it is not retried immediately", async () => {
        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Frontend Developer",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(Date.now() - 60_000),
        });

        let sendCount = 0;

        await processDueReminders(async () => {
            sendCount += 1;
            throw new Error("Simulated SMTP failure");
        });

        const updated = await Opportunity.findById(opportunity._id);

        assert.equal(sendCount, 1);
        assert.ok(updated?.followUpEmailClaimedAt);
        assert.equal(updated?.followUpEmailSentAt, null);
        assert.equal(updated?.followUpEmailAttempts, 1);
    });

    it("allows only one concurrent worker to claim a reminder", async () => {
        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Concurrent Claim Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(Date.now() - 60_000),
        });

        const now = new Date();
        const oldestAllowedReminder = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const [workerA, workerB] = await Promise.all([
            claimDueReminder(
                opportunity._id.toString(),
                oldestAllowedReminder,
                now,
            ),
            claimDueReminder(
                opportunity._id.toString(),
                oldestAllowedReminder,
                now,
            ),
        ]);

        assert.equal([workerA, workerB].filter(Boolean).length, 1);

        const updated = await Opportunity.findById(opportunity._id);

        assert.equal(updated?.followUpEmailAttempts, 1);
        assert.equal(updated?.followUpEmailClaimedAt?.getTime(), now.getTime());
    });

    it("does not reclaim a reminder while its claim lease is still active", async () => {
        const now = new Date();
        const liveClaim = new Date(now.getTime() - 60_000);

        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Active Lease Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(now.getTime() - 60_000),
            followUpEmailClaimedAt: liveClaim,
            followUpEmailAttempts: 1,
        });

        const result = await claimDueReminder(
            opportunity._id.toString(),
            new Date(now.getTime() - 24 * 60 * 60 * 1000),
            now,
        );

        assert.equal(result, null);

        const updated = await Opportunity.findById(opportunity._id);
        assert.equal(updated?.followUpEmailAttempts, 1);
        assert.equal(updated?.followUpEmailClaimedAt?.getTime(), liveClaim.getTime());
    });

    it("reclaims a reminder after its claim lease expires", async () => {
        const now = new Date();
        const expiredClaim = new Date(now.getTime() - 10 * 60 * 1000);

        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Expired Lease Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(now.getTime() - 60_000),
            followUpEmailClaimedAt: expiredClaim,
            followUpEmailAttempts: 1,
        });

        const result = await claimDueReminder(
            opportunity._id.toString(),
            new Date(now.getTime() - 24 * 60 * 60 * 1000),
            now,
        );

        assert.ok(result);

        const updated = await Opportunity.findById(opportunity._id);
        assert.equal(updated?.followUpEmailAttempts, 2);
        assert.equal(updated?.followUpEmailClaimedAt?.getTime(), now.getTime());
    });

    it("does not claim a reminder after the maximum number of attempts", async () => {
        const now = new Date();

        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Retry Exhaustion Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(now.getTime() - 60_000),
            followUpEmailAttempts: 3,
        });

        const result = await claimDueReminder(
            opportunity._id.toString(),
            new Date(now.getTime() - 24 * 60 * 60 * 1000),
            now,
        );

        assert.equal(result, null);

        const updated = await Opportunity.findById(opportunity._id);
        assert.equal(updated?.followUpEmailAttempts, 3);
        assert.equal(updated?.followUpEmailClaimedAt, null);
    });

    it("does not claim a reminder older than the allowed reminder age", async () => {
        const now = new Date();

        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Stale Reminder Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
        });

        const result = await claimDueReminder(
            opportunity._id.toString(),
            new Date(now.getTime() - 24 * 60 * 60 * 1000),
            now,
        );

        assert.equal(result, null);

        const updated = await Opportunity.findById(opportunity._id);
        assert.equal(updated?.followUpEmailAttempts, 0);
        assert.equal(updated?.followUpEmailClaimedAt, null);
    });

    it("retries a failed reminder after its claim lease expires", async () => {
        const now = new Date();
        const expiredClaim = new Date(now.getTime() - 10 * 60 * 1000);

        const opportunity = await Opportunity.create({
            user: userId,
            type: "job",
            title: "Retry After Lease Test",
            category: categoryId,
            status: "applied",
            followUpAt: new Date(now.getTime() - 60_000),
            followUpEmailClaimedAt: expiredClaim,
            followUpEmailAttempts: 1,
        });

        let sendCount = 0;

        await processDueReminders(async () => {
            sendCount += 1;
        });

        const updated = await Opportunity.findById(opportunity._id);

        assert.equal(sendCount, 1);
        assert.equal(updated?.followUpEmailAttempts, 2);
        assert.ok(updated?.followUpEmailSentAt);
        assert.equal(updated?.followUpEmailClaimedAt, null);
    });
});