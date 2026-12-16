import argon from "argon2";

export const hashingPassword = async (password: string) => {
  try {
    return await argon.hash(password);
  } catch (error) {
    console.log("password is not hashing");
  }
};

export const verifyPassword = async (
  hashPassword: string,
  password: string,
) => {
  try {
    return await argon.verify(hashPassword, password);
  } catch (error) {
    console.log("password is not verify");
  }
};
