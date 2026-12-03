import mongoose, { type Model, type Types } from "mongoose";

export interface IPendingEmailChange {
    user: Types.ObjectId;
    email: string;
    verificationCodeHash: string;
    verificationCodeExpiresAt: Date;
    expiresAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

const pendingEmailChangeSchema = new mongoose.Schema<IPendingEmailChange>(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
            required: true,
            unique: true,
        },
        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },
        verificationCodeHash: {
            type: String,
            required: true,
            select: false,
        },
        verificationCodeExpiresAt: {
            type: Date,
            required: true,
        },
        expiresAt: {
            type: Date,
            required: true,
        },
    },
    { timestamps: true },
);

pendingEmailChangeSchema.index({ email: 1 }, { unique: true });
pendingEmailChangeSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
);

const PendingEmailChange: Model<IPendingEmailChange> =
    mongoose.model<IPendingEmailChange>(
        "PendingEmailChange",
        pendingEmailChangeSchema,
    );

export default PendingEmailChange;