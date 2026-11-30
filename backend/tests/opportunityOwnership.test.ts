import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import User from "../model/User.js";
import Category from "../model/Category.js";
import Opportunity from "../model/Opportunity.js";

import {
    getOpportunityById,
    updateOpportunity,
    deleteOpportunity,
} from "../services/opportunityService.js";

let mongoServer: MongoMemoryServer;

let userA: InstanceType<typeof User>;
let userB: InstanceType<typeof User>;

let userBOpportunityId: string;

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

        await Category.deleteMany({ user: userB._id });

        const category = await Category.create({
            user: userB._id,
            name: "Development",
            normalizedName: "development",
            type: "job",
        });

        const opportunity = await Opportunity.create({
            user: userB._id,
            type: "job",
            title: "Backend Developer",
            category: category._id,
            status: "applied",
        });

        userBOpportunityId = opportunity._id.toString();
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

    it("allows User B to retrieve their own opportunity", async () => {
        const opportunity = await getOpportunityById(
            userB._id.toString(),
            userBOpportunityId,
        );

        assert.equal(opportunity.title, "Backend Developer");
    });
});
