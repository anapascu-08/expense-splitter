import { describe, it, expect, vi } from "vitest";
import { leaveDemo, login, register, startDemo } from "@/app/auth-actions";
import { getCurrentUser } from "@/lib/auth";
import {
  DEMO,
  DEMO_TTL_MS,
  MAX_LIVE_DEMOS,
  isDemoEmail,
  purgeExpiredDemos,
} from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { formData, makeGroup, makeUser, signIn, signOut } from "@/test/factories";
import { catchRedirect } from "@/test/next-navigation-errors";

const ageUser = (id: string) =>
  prisma.user.update({
    where: { id },
    data: { createdAt: new Date(Date.now() - DEMO_TTL_MS - 1000) },
  });

describe("startDemo", () => {
  it("signs the visitor in as owner of a pre-filled group", async () => {
    const url = await catchRedirect(startDemo());
    const user = await getCurrentUser();
    expect(isDemoEmail(user!.email)).toBe(true);

    const group = await prisma.group.findFirstOrThrow({
      where: { ownerId: user!.id },
      include: { members: true, expenses: true, payments: true },
    });
    expect(url).toBe(`/groups/${group.id}`);
    expect(group.members).toHaveLength(DEMO.members.length);
    expect(group.members.filter((m) => m.userId === user!.id)).toHaveLength(1);
    expect(group.expenses).toHaveLength(DEMO.expenses.length);
    expect(group.payments).toHaveLength(1);
  });

  it("gives each visitor a separate group", async () => {
    const first = await catchRedirect(startDemo());
    await signOut();
    const second = await catchRedirect(startDemo());
    expect(second).not.toBe(first);
  });

  it("leaves an existing session alone", async () => {
    const { user } = await makeUser();
    await signIn(user.id);
    expect(await catchRedirect(startDemo())).toBe("/");
    expect((await getCurrentUser())!.id).toBe(user.id);
    expect(await prisma.group.count()).toBe(0);
  });

  it("stops at the cap", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: MAX_LIVE_DEMOS }, (_, i) => ({
        email: `${i}@demo.invalid`,
        name: "x",
        passwordHash: "demo",
      })),
    });
    expect(await startDemo()).toHaveProperty("error");
    expect(await getCurrentUser()).toBeNull();
  });

  it("returns a message instead of throwing when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const count = vi
      .spyOn(prisma.user, "count")
      .mockRejectedValueOnce(new Error("Can't reach database server"));
    try {
      expect(await startDemo()).toHaveProperty("error");
      expect(await getCurrentUser()).toBeNull();
    } finally {
      count.mockRestore();
      log.mockRestore();
    }
  });
});

describe("demo accounts", () => {
  it("can't be registered or logged into by hand", async () => {
    expect(
      await register(
        undefined,
        formData({ name: "X", email: "x@demo.invalid", password: "password123" })
      )
    ).toEqual({ error: "Email invalid.", field: "email" });

    await catchRedirect(startDemo());
    const { email } = (await getCurrentUser())!;
    await signOut();
    expect(
      await login(undefined, formData({ email, password: "demo" }))
    ).toHaveProperty("error");
  });

  it("leaveDemo signs out and goes to /register", async () => {
    await catchRedirect(startDemo());
    expect(await catchRedirect(leaveDemo())).toBe("/register");
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("purgeExpiredDemos", () => {
  it("removes expired demos and nothing else", async () => {
    const { user: real } = await makeUser();
    await makeGroup(real.id);
    await ageUser(real.id);

    await catchRedirect(startDemo());
    await ageUser((await getCurrentUser())!.id);
    await signOut();
    await catchRedirect(startDemo());
    const fresh = (await getCurrentUser())!;

    // Starting the second demo already purged the first.
    const users = await prisma.user.findMany({ select: { id: true } });
    expect(users.map((u) => u.id).sort()).toEqual([real.id, fresh.id].sort());
    expect(await prisma.group.count()).toBe(2);
    expect(await purgeExpiredDemos()).toBe(0);
  });
});
