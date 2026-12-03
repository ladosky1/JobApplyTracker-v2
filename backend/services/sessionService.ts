import mongoose from "mongoose";

import RefreshSession from "../model/RefreshSession.js";
import { AppError } from "../errors/AppError.js";

export const listActiveSessions = async (
    userId: string,
    currentSessionId: string,
) => {
    const sessions = await RefreshSession.find({
        user: userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
    })
        .select("_id createdAt expiresAt")
        .sort({ createdAt: -1 })
        .lean();

    return sessions.map((session) => ({
        id: session._id.toString(),
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        isCurrent: session._id.toString() === currentSessionId,
    }));
};

export const revokeUserSession = async (
    userId: string,
    sessionId: string,
): Promise<void> => {
    if (!mongoose.isValidObjectId(sessionId)) {
        throw new AppError("Session not found.", 404);
    }

    const result = await RefreshSession.updateOne(
        {
            _id: sessionId,
            user: userId,
            revokedAt: null,
        },
        {
            $set: { revokedAt: new Date() },
        },
    );

    if (result.matchedCount === 0) {
        throw new AppError("Session not found.", 404);
    }
};

export const revokeAllUserSessions = async (
    userId: string,
): Promise<void> => {
    await RefreshSession.updateMany(
        {
            user: userId,
            revokedAt: null,
        },
        {
            $set: { revokedAt: new Date() },
        },
    );
};