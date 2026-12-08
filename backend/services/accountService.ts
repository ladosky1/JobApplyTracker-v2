import { AppError } from "../errors/AppError.js";
import User from "../model/User.js";
import PendingEmailChange from "../model/PendingEmailChange.js";
import {
    generateVerificationCode,
    hashVerificationCode,
    verifyVerificationCode,
} from "../utils/verificationCode.js";
import {
    sendEmailChangeVerificationEmail,
} from "./emailService.js";
import type {
    RequestEmailChangeInput,
    VerifyEmailChangeInput,
} from "../types/authTypes.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import Opportunity from "../model/Opportunity.js";
import Category from "../model/Category.js";
import RefreshSession from "../model/RefreshSession.js";

const EMAIL_CHANGE_CODE_EXPIRY_MINUTES = 15;
const EMAIL_CHANGE_REQUEST_EXPIRY_HOURS = 24;

const createExpiryDate = (minutes: number): Date =>
    new Date(Date.now() + minutes * 60 * 1000);

const createRequestExpiryDate = (): Date =>
    new Date(
        Date.now() +
            EMAIL_CHANGE_REQUEST_EXPIRY_HOURS * 60 * 60 * 1000,
    );

export const requestEmailChange = async (
    userId: string,
    input: RequestEmailChangeInput,
): Promise<{ message: string }> => {
    const newEmail = input.newEmail.trim().toLowerCase();

    const user = await User.findById(userId);

    if (!user) {
        throw new AppError("User not found.", 404);
    }

    if (newEmail === user.email) {
        throw new AppError(
            "The new email must be different from your current email.",
            400,
        );
    }

    const existingUser = await User.exists({ email: newEmail });

    if (existingUser) {
        throw new AppError(
            "An account with this email already exists.",
            409,
        );
    }

    const pendingForEmail = await PendingEmailChange.exists({
        email: newEmail,
        user: { $ne: userId },
    });

    if (pendingForEmail) {
        throw new AppError(
            "This email address is already pending verification.",
            409,
        );
    }

    const code = generateVerificationCode();

    await PendingEmailChange.findOneAndUpdate(
        { user: userId },
        {
            user: userId,
            email: newEmail,
            verificationCodeHash: hashVerificationCode(code),
            verificationCodeExpiresAt: createExpiryDate(
                EMAIL_CHANGE_CODE_EXPIRY_MINUTES,
            ),
            expiresAt: createRequestExpiryDate(),
        },
        {
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        },
    );

    await sendEmailChangeVerificationEmail(newEmail, user.name, code);

    return {
        message:
            "A verification code has been sent to your new email address.",
    };
};

export const verifyEmailChange = async (
    userId: string,
    input: VerifyEmailChangeInput,
): Promise<{ message: string }> => {
    const pending = await PendingEmailChange.findOne({ user: userId }).select(
        "+verificationCodeHash",
    );

    if (!pending) {
        throw new AppError(
            "No email change is pending. Request a new code.",
            400,
        );
    }

    if (pending.expiresAt.getTime() <= Date.now()) {
        await PendingEmailChange.deleteOne({ _id: pending._id });

        throw new AppError(
            "This email-change request has expired. Request a new code.",
            400,
        );
    }

    if (pending.verificationCodeExpiresAt.getTime() <= Date.now()) {
        throw new AppError(
            "The verification code has expired. Request a new code.",
            400,
        );
    }

    const isValid = verifyVerificationCode(
        input.code,
        pending.verificationCodeHash,
    );

    if (!isValid) {
        throw new AppError("Invalid verification code.", 400);
    }

    const existingUser = await User.exists({
        email: pending.email,
        _id: { $ne: userId },
    });

    if (existingUser) {
        throw new AppError(
            "An account with this email already exists.",
            409,
    );
}

    const updatedUser = await User.findOneAndUpdate(
        { _id: userId, email: { $ne: pending.email } },
        { $set: { email: pending.email } },
        { new: true, runValidators: true },
    );

    if (!updatedUser) {
        throw new AppError("User not found or email is already current.", 404);
    }

    await PendingEmailChange.deleteOne({ _id: pending._id });

    return {
        message: "Email address updated successfully.",
    };
};

export const deleteAccount = async (
    userId: string,
    currentPassword: string,
): Promise<{ message: string }> => {
    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const user = await User.findById(userId)
                .select("+passwordHash")
                .session(session);

            if (!user) {
                throw new AppError("User not found.", 404);
            }

            const isPasswordValid = await bcrypt.compare(
                currentPassword,
                user.passwordHash,
            );

            if (!isPasswordValid) {
                throw new AppError("Current password is incorrect.", 400);
            }

            await Opportunity.deleteMany({ user: userId }).session(session);
            await Category.deleteMany({ user: userId }).session(session);
            await RefreshSession.deleteMany({ user: userId }).session(session);
            await PendingEmailChange.deleteMany({ user: userId }).session(session);

            await User.deleteOne({ _id: userId }).session(session);
        });

        return { message: "Account deleted successfully." };
    } finally {
        await session.endSession();
    }
};