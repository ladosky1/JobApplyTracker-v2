import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import Category from "../model/Category.js";
import Opportunity from "../model/Opportunity.js";

import {
    getOpportunityById,
    createOpportunity,
    updateOpportunity,
    deleteOpportunity,
} from "../services/opportunityService.js";

let mongoServer: MongoMemoryServer;

let userA: InstanceType<typeof User>;
let userB: InstanceType<typeof User>;

let userBOpportunityId: string;
let userAOpportunityId: string;
let userBCategoryId: string;

describe("Opportunity ownership protection", () => {
    before(async () => {
        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri());

        userA = await User.create({
            name: "User A",
            email: "usera@test.com",
            passwordHash: "test-hash-a",
        });

        userB = await User.create({
            name: "User B",
            email: "userb@test.com",
            passwordHash: "test-hash-b",
        });
    });

    beforeEach(async () => {
        await Opportunity.deleteMany({});
        await Category.deleteMany({});

        const userACategory = await Category.create({
            user: userA._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        const userBCategory = await Category.create({
            user: userB._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        const userAOpportunity = await Opportunity.create({
            user: userA._id,
            type: "job",
            title: "Frontend Developer",
            category: userACategory._id,
            status: "applied",
        });

        const userBOpportunity = await Opportunity.create({
            user: userB._id,
            type: "job",
            title: "Backend Developer",
            category: userBCategory._id,
            status: "applied",
        });

        userAOpportunityId = userAOpportunity._id.toString();
        userBOpportunityId = userBOpportunity._id.toString();
        userBCategoryId = userBCategory._id.toString();
    });

    after(async () => {
        await mongoose.disconnect();
        await mongoServer.stop();
    });

    it("prevents User A from retrieving User B's opportunity", async () => {
        await assert.rejects(
            getOpportunityById(userA._id.toString(), userBOpportunityId),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 404);
                return true;
            },
        );
    });

    it("prevents User A from updating User B's opportunity", async () => {
        await assert.rejects(
            updateOpportunity(
                userA._id.toString(),
                userBOpportunityId,
                { title: "Modified by User A" },
            ),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 404);
                return true;
            },
        );

        const opportunity = await Opportunity.findById(
            userBOpportunityId,
        );

        assert.equal(opportunity?.title, "Backend Developer");
    });

    it("prevents User A from deleting User B's opportunity", async () => {
        await assert.rejects(
            deleteOpportunity(
                userA._id.toString(),
                userBOpportunityId,
            ),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 404);
                return true;
            },
        );

        const opportunity = await Opportunity.findById(
            userBOpportunityId,
        );

        assert.notEqual(opportunity, null);
    });

    it("prevents User A from creating an opportunity with User B's category", async () => {
        await assert.rejects(
            createOpportunity(userA._id.toString(), {
                type: "job",
                title: "Fullstack Developer",
                categoryId: userBCategoryId,
            }),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 404);
                return true;
            },
        );
    });

    it("prevents User A from assigning User B's category to their opportunity", async () => {
        await assert.rejects(
            updateOpportunity(
                userA._id.toString(),
                userAOpportunityId,
                { categoryId: userBCategoryId },
            ),
            (error: Error & { statusCode?: number }) => {
                assert.equal(error.statusCode, 404);
                return true;
            },
        );

        const opportunity = await Opportunity.findById(
            userAOpportunityId,
        );

        const userACategory = await Category.findOne({
            user: userA._id,
            normalizedName: "development",
        });

        assert.equal(
            opportunity?.category.toString(),
            userACategory?._id.toString(),
        );
    });

    it("allows User B to retrieve their own opportunity", async () => {
        const opportunity = await getOpportunityById(
            userB._id.toString(),
            userBOpportunityId,
        );

        assert.equal(opportunity.title, "Backend Developer");
    });

    it("records the initial status when creating an opportunity", async () => {
        const opportunity = await createOpportunity(userA._id.toString(), {
            type: "job",
            title: "New Test Opportunity",
        });

        assert.equal(opportunity.status, "saved");
        assert.equal(opportunity.statusHistory.length, 1);
        assert.equal(opportunity.statusHistory[0].fromStatus, null);
        assert.equal(opportunity.statusHistory[0].toStatus, "saved");
        assert.ok(opportunity.statusHistory[0].changedAt instanceof Date);
    });

    it("appends a history entry when the status changes", async () => {
        const beforeUpdate = await Opportunity.findById(userAOpportunityId);
        assert.ok(beforeUpdate);

        const previousHistoryLength = beforeUpdate.statusHistory.length;

        const updated = await updateOpportunity(
            userA._id.toString(),
            userAOpportunityId,
            { status: "interview" },
        );

        assert.equal(updated.status, "interview");
        assert.equal(updated.statusHistory.length, previousHistoryLength + 1);

        const latestEntry = updated.statusHistory.at(-1);
        assert.ok(latestEntry);
        assert.equal(latestEntry.fromStatus, "applied");
        assert.equal(latestEntry.toStatus, "interview");
        assert.ok(latestEntry.changedAt instanceof Date);
    });

    it("does not append history when the status stays the same", async () => {
        const beforeUpdate = await Opportunity.findById(userAOpportunityId);
        assert.ok(beforeUpdate);

        const previousHistoryLength = beforeUpdate.statusHistory.length;

        const updated = await updateOpportunity(
            userA._id.toString(),
            userAOpportunityId,
            { status: "applied" },
        );

        assert.equal(updated.statusHistory.length, previousHistoryLength);
    });

    it("does not append history for an unrelated update", async () => {
        const beforeUpdate = await Opportunity.findById(userAOpportunityId);
        assert.ok(beforeUpdate);

        const previousHistoryLength = beforeUpdate.statusHistory.length;

        const updated = await updateOpportunity(
            userA._id.toString(),
            userAOpportunityId,
            { title: "Updated title only" },
        );

        assert.equal(updated.title, "Updated title only");
        assert.equal(updated.statusHistory.length, previousHistoryLength);
    });
});
