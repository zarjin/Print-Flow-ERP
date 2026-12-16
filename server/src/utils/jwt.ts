import JWT from "jsonwebtoken";

export const generateAccessToken = (payload: any) => {
  try {
    return JWT.sign(payload, process.env.JWT_ACCESS_TOKEN_SECRET as string, {
      expiresIn: "15m",
    });
  } catch (error) {
    console.log("access token generate Error");
  }
};

export const generateRefreshToken = (payload: any) => {
  try {
    return JWT.sign(payload, process.env.JWT_REFRESH_TOKEN_SECRET as string, {
      expiresIn: "7D",
    });
  } catch (error) {
    console.log("refresh token generate Error");
  }
};

export const verifyAccessToken = (token: string) => {
  try {
    return JWT.verify(token, process.env.JWT_ACCESS_TOKEN_SECRET as string);
  } catch (error) {
    console.log("verify access token error");
  }
};

export const verifyRefreshToken = (token: string) => {
  try {
    return JWT.verify(token, process.env.JWT_REFRESH_TOKEN_SECRET as string);
  } catch (error) {
    console.log("verify refresh token error");
  }
};
