import "server-only";
import { prisma } from "@/server/lib/prisma";

type NewUser = { name: string; email: string; passwordHash: string };

export const userRepository = {
  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  },

  create({ name, email, passwordHash }: NewUser) {
    return prisma.user.create({ data: { name, email, passwordHash } });
  },

  // Grava o cliente do Asaas só se ainda não houver um: dois checkouts ao mesmo tempo não se
  // sobrescrevem. Devolve o id que ficou salvo.
  async saveAsaasCustomerIfEmpty(userId: string, asaasCustomerId: string) {
    await prisma.user.updateMany({
      where: { id: userId, asaasCustomerId: null },
      data: { asaasCustomerId },
    });
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { asaasCustomerId: true },
    });
    return user.asaasCustomerId;
  },

  // Cliente que sumiu do Asaas: limpa para o próximo checkout pedir o CPF de novo.
  async clearAsaasCustomer(userId: string, asaasCustomerId: string) {
    await prisma.user.updateMany({
      where: { id: userId, asaasCustomerId },
      data: { asaasCustomerId: null },
    });
  },

  // Troca de senha logado, numa transação: grava o hash novo, encerra as outras sessões (mantém a
  // de quem trocou) e invalida links de redefinição pendentes, que ainda trocariam a senha.
  async changePassword(
    userId: string,
    passwordHash: string,
    keepSessionId: string,
  ) {
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      prisma.session.deleteMany({
        where: { userId, id: { not: keepSessionId } },
      }),
      prisma.emailToken.deleteMany({
        where: { userId, type: "PASSWORD_RESET", usedAt: null },
      }),
    ]);
  },
};
