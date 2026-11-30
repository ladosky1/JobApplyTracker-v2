import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
    createOpportunitySchema,
} from "../validators/opportunityValidator.js";

describe("Create opportunity validation", () => {
    it("accepts a valid job opportunity", () => {
        const result = createOpportunitySchema.safeParse({
            body: {
                type: "job",
                title: "Frontend Developer",
                status: "applied",
            },
        });

        assert.equal(result.success, true);
    });

    it("rejects an invalid job status", () => {
        const result = createOpportunitySchema.safeParse({
            body: {
                type: "job",
                title: "Frontend Developer",
                status: "completed",
            },
        });

        assert.equal(result.success, false);
    });

    it("rejects a gig-only status for a job opportunity", () => {
        const result = createOpportunitySchema.safeParse({
            body: {
                type: "job",
                title: "Frontend Developer",
                status: "in_progress",
            },
        });

        assert.equal(result.success, false);
    });
});
