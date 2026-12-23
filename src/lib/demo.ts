import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { convertToBase } from "@/lib/money";
import type { ExpenseCategory } from "@/lib/categories";

// "Încearcă demo": every visitor gets a throwaway account that owns its own
// pre-filled group, so visitors never see or break each other's data. Demo
// accounts are told apart by their email domain (`.invalid` is reserved by
// RFC 2606, so no real address can match) and purged by the first demo started
// after DEMO_TTL_MS.

const DEMO_EMAIL_SUFFIX = "@demo.invalid";
export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;
// Anyone can press the button, so cap how many demos can be alive at once.
export const MAX_LIVE_DEMOS = 300;
const PURGE_BATCH = 50;

export function isDemoEmail(email: string): boolean {
  return email.endsWith(DEMO_EMAIL_SUFFIX);
}

type DemoExpense = {
  description: string;
  amount: number; // bani, in `currency`
  currency: string;
  rateMicros: number;
  category: ExpenseCategory;
  splitMode: "EQUAL" | "EXACT" | "PERCENT" | "SHARES";
  paidBy: string;
  weights: Record<string, number>;
  hoursAgo: number;
};

const RON = { currency: "RON", rateMicros: 1_000_000 };

// One expense per split mode plus one in a foreign currency, so the demo shows
// everything the app can do. "Alex" is the visitor.
export const DEMO = {
  visitor: "Alex",
  groupName: "Weekend la Brașov",
  members: ["Alex", "Ioana", "Maria", "Radu"],
  expenses: [
    {
      ...RON,
      description: "Cazare, 2 nopți",
      amount: 96000,
      category: "cazare",
      splitMode: "EQUAL",
      paidBy: "Maria",
      weights: { Alex: 1, Ioana: 1, Maria: 1, Radu: 1 },
      hoursAgo: 74,
    },
    {
      ...RON,
      description: "Benzină",
      amount: 24000,
      category: "transport",
      splitMode: "SHARES",
      paidBy: "Radu",
      weights: { Alex: 1, Ioana: 1, Maria: 1, Radu: 2 },
      hoursAgo: 71,
    },
    {
      ...RON,
      description: "Cină în centru",
      amount: 38650,
      category: "mancare",
      splitMode: "EXACT",
      paidBy: "Alex",
      weights: { Alex: 12050, Ioana: 9800, Maria: 8900, Radu: 7900 },
      hoursAgo: 52,
    },
    {
      currency: "EUR",
      rateMicros: 5_090_000,
      description: "Bilete la castel",
      amount: 4800,
      category: "activitati",
      splitMode: "EQUAL",
      paidBy: "Ioana",
      weights: { Alex: 1, Ioana: 1, Maria: 1, Radu: 1 },
      hoursAgo: 28,
    },
    {
      ...RON,
      description: "Cumpărături pentru drum",
      amount: 14230,
      category: "cumparaturi",
      splitMode: "PERCENT",
      paidBy: "Alex",
      weights: { Alex: 4000, Ioana: 2000, Maria: 2000, Radu: 2000 },
      hoursAgo: 26,
    },
  ] satisfies DemoExpense[] as DemoExpense[],
  payment: { from: "Radu", to: "Maria", amount: 15000, hoursAgo: 5 },
};

// The same fixture in the shape computeBalances() takes, with names as ids —
// lets the landing page preview the real calculation without a database.
export function demoLedger() {
  return {
    members: DEMO.members.map((name) => ({ id: name, name })),
    expenses: DEMO.expenses.map((e) => ({
      amount: convertToBase(e.amount, e.rateMicros),
      paidById: e.paidBy,
      splitMode: e.splitMode,
      participants: Object.entries(e.weights).map(([memberId, weight]) => ({
        memberId,
        weight,
      })),
    })),
    payments: [
      {
        fromId: DEMO.payment.from,
        toId: DEMO.payment.to,
        amount: DEMO.payment.amount,
      },
    ],
  };
}

// Creates the visitor's account + group. Returns null when the cap is reached.
export async function createDemo(): Promise<{
  userId: string;
  groupId: string;
} | null> {
  const live = await prisma.user.count({
    where: { email: { endsWith: DEMO_EMAIL_SUFFIX } },
  });
  if (live >= MAX_LIVE_DEMOS) return null;

  const userId = randomUUID();
  const groupId = randomUUID();
  const memberIds = new Map(DEMO.members.map((name) => [name, randomUUID()]));
  const idOf = (name: string) => memberIds.get(name)!;
  const now = Date.now();
  const ago = (hours: number) => new Date(now - hours * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.user.create({
      data: {
        id: userId,
        email: `${userId}${DEMO_EMAIL_SUFFIX}`,
        name: DEMO.visitor,
        // Not a `salt:hash` pair, so verifyPassword() can never accept it.
        passwordHash: "demo",
      },
    }),
    prisma.group.create({
      data: {
        id: groupId,
        name: DEMO.groupName,
        ownerId: userId,
        groupMembers: { create: { userId, role: "owner" } },
      },
    }),
    prisma.member.createMany({
      data: DEMO.members.map((name) => ({
        id: idOf(name),
        name,
        groupId,
        userId: name === DEMO.visitor ? userId : null,
      })),
    }),
    ...DEMO.expenses.map((e) =>
      prisma.expense.create({
        data: {
          description: e.description,
          amount: e.amount,
          currency: e.currency,
          rateMicros: e.rateMicros,
          category: e.category,
          splitMode: e.splitMode,
          createdAt: ago(e.hoursAgo),
          groupId,
          paidById: idOf(e.paidBy),
          createdById: userId,
          participants: {
            create: Object.entries(e.weights).map(([name, weight]) => ({
              memberId: idOf(name),
              weight,
            })),
          },
        },
      })
    ),
    prisma.payment.create({
      data: {
        amount: DEMO.payment.amount,
        createdAt: ago(DEMO.payment.hoursAgo),
        groupId,
        fromId: idOf(DEMO.payment.from),
        toId: idOf(DEMO.payment.to),
        createdById: userId,
      },
    }),
  ]);

  return { userId, groupId };
}

// Runs when a new demo starts, so no cron job is needed. Same delete order as
// deleteGroup(): the Restrict references go first, then the groups, then the
// accounts (which cascade to their sessions and memberships).
export async function purgeExpiredDemos(): Promise<number> {
  const expired = await prisma.user.findMany({
    where: {
      email: { endsWith: DEMO_EMAIL_SUFFIX },
      createdAt: { lt: new Date(Date.now() - DEMO_TTL_MS) },
    },
    orderBy: { createdAt: "asc" },
    take: PURGE_BATCH,
    select: { id: true },
  });
  if (expired.length === 0) return 0;

  const ids = expired.map((u) => u.id);
  const inDemoGroup = { group: { ownerId: { in: ids } } };
  await prisma.$transaction([
    prisma.payment.deleteMany({ where: inDemoGroup }),
    prisma.expense.deleteMany({ where: inDemoGroup }),
    prisma.member.deleteMany({ where: inDemoGroup }),
    prisma.group.deleteMany({ where: { ownerId: { in: ids } } }),
    prisma.user.deleteMany({ where: { id: { in: ids } } }),
  ]);
  return ids.length;
}
