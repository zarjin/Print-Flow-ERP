import argon from "argon2";

export const hashingPassword = async (password: string): Promise<string> => {
  return argon.hash(password, {
    type: argon.argon2id,
  });
};

export const verifyPassword = async (
  hashPassword: string,
  password: string,
): Promise<boolean> => {
  if (!hashPassword) {
    return false;
  }
  try {
    return await argon.verify(hashPassword, password);
  } catch {
    return false;
  }
};
