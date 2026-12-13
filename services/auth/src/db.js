import prisma_pkg from "../generated/client/index.js";

const { PrismaClient } = prisma_pkg;

export const prisma = new PrismaClient();
