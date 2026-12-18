import { Schema } from 'mongoose';
import { z } from 'zod';

const emailSchema = z.email();

interface User {
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export const userSchema = new Schema<User>(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      validate: {
        validator: (value: string) => emailSchema.safeParse(value).success,
        message: 'Invalid email',
      },
    },
    displayName: { type: String, required: true, trim: true, maxlength: 80 },
    passwordHash: {
      type: String,
      required: true,
      maxlength: 255,
      select: false,
    },
  },
  {
    collection: 'users',
    timestamps: true,
    strict: 'throw',
    toJSON: {
      transform(_document, value) {
        // A newly saved or explicitly projected document can still hold the hash.
        Reflect.deleteProperty(value, 'passwordHash');
        return value;
      },
    },
  },
);

userSchema.index({ email: 1 }, { unique: true, name: 'unique_email' });
