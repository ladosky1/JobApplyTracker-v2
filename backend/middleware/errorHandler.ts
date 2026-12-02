import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { AppError } from "../errors/AppError.js";

type KnownError = {
    name?: unknown;
    type?: unknown;
    code?: unknown;
};

const getKnownError = (err: unknown): KnownError => {
    if (typeof err !== "object" || err === null) {
        return {};
    }
    return err as KnownError;
};

const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    // The client disconnected before the server could respond.
    // There is no usable connection on which to send an error response.
    if (req.aborted || res.destroyed) {
        return;
    }
    // Expected application errors
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            message: err.message,
        });
    }

    // Request validation errors
    if (err instanceof ZodError) {
        return res.status(400).json({
            message: "Validation failed",
            errors: err.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message,
            })),
        });
    }

    const knownError = getKnownError(err);

    // Express/body-parser request errors
    switch (knownError.type) {
        case "entity.too.large":
            return res.status(413).json({
                message: "Request body is too large",
            });

        case "entity.parse.failed":
            return res.status(400).json({
                message: "Malformed JSON request body",
            });

        case "encoding.unsupported":
        case "charset.unsupported":
            return res.status(415).json({
                message: "Unsupported request encoding",
            });

        case "request.aborted":
            // The client closed the request while it was being received.
            // Usually there is no connection left to respond on.
            return;

        default:
            break;
    }

    // Invalid MongoDB document IDs
    if (err instanceof mongoose.Error.CastError) {
        return res.status(400).json({
            message: "Invalid ID format",
        });
    }

    // Mongoose schema validation errors
    if (err instanceof mongoose.Error.ValidationError) {
        return res.status(400).json({
            message: "Invalid data provided",
        });
    }

    // MongoDB duplicate-key errors
    if (knownError.code === 11000) {
        return res.status(409).json({
            message: "A record with this value already exists",
        });
    }

    // Log only controlled metadata. Do not log the full error, request
    // headers, or request body; they may contain sensitive information.
    console.error("Unhandled application error", {
        method: req.method,
        path: req.path,
        errorName:
            typeof knownError.name === "string"
                ? knownError.name
                : "UnknownError",
        errorCode:
            typeof knownError.code === "string" ||
            typeof knownError.code === "number"
                ? knownError.code
                : undefined,
    });

    return res.status(500).json({
        message: "Internal Server Error",
    });
};

export { errorHandler };