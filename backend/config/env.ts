import "dotenv/config";
import { z } from "zod";

const envSchema = z
    .object({
        MONGO_URI: z.string().trim().min(1),
        JWT_SECRET: z.string().trim().min(1),
        AUTH_CODE_SECRET: z.string().trim().min(1),

        CLIENT_URL: z.string().trim().url(),

        SMTP_HOST: z.string().trim().min(1),
        SMTP_PORT: z.coerce.number().int().min(1).max(65535),
        SMTP_SECURE: z.enum(["true", "false"]).transform((value) => value === "true"),
        SMTP_USER: z.string().trim().min(1),
        SMTP_PASS: z.string().min(1),
        EMAIL_FROM: z.string().trim().min(1).optional(),

        PORT: z.coerce.number().int().min(1).max(65535).default(5000),
        NODE_ENV: z
            .enum(["development", "test", "production"])
            .default("development"),
        APP_TIME_ZONE: z.string().trim().min(1).default("UTC"),
    })
    .superRefine((values, ctx) => {
        try {
            new Intl.DateTimeFormat("en-US", {
                timeZone: values.APP_TIME_ZONE,
            });
        } catch {
            ctx.addIssue({
                code: "custom",
                path: ["APP_TIME_ZONE"],
                message: "Must be a valid IANA time zone",
            });
        }
    });

const result = envSchema.safeParse(process.env);

if (!result.success) {
    const invalidVariables = [
        ...new Set(
            result.error.issues.map((issue) => String(issue.path[0])),
        ),
    ];

    console.error(
        `Invalid environment configuration. Check: ${invalidVariables.join(", ")}`,
    );

    process.exit(1);
}

export const env = result.data;