import { describe, expect, it } from "vitest";
import {
  isLegacyBank,
  isLegacyCredential,
  migrateBank,
  migrateCredential,
} from "../src/lib/migrate";
import type { LegacyBank, LegacyCredential } from "../src/types";

describe("legacy detection", () => {
  it("detects a legacy bank", () => {
    const bank: LegacyBank = {
      id: "1",
      name: "Acme",
      website: "acme.test",
      color: "#000",
      notes: "",
      updatedAt: "2024-01-01T00:00:00.000Z",
    };
    expect(isLegacyBank(bank)).toBe(true);
    expect(isLegacyBank({ id: "1", name: "x", createdAt: "now" })).toBe(false);
  });

  it("detects a legacy credential", () => {
    const cred: LegacyCredential = {
      id: "1",
      bankId: "b1",
      label: "Net banking",
      username: "user",
      secret: "pw",
      website: "",
      notes: "",
      updatedAt: "2024-01-01T00:00:00.000Z",
    };
    expect(isLegacyCredential(cred)).toBe(true);
    expect(isLegacyCredential({ id: "1", groupId: "g", fields: [] })).toBe(false);
  });
});

describe("migration (lossless)", () => {
  it("migrates a bank to a group keeping all data", () => {
    const bank: LegacyBank = {
      id: "b1",
      name: "Acme Bank",
      website: "acme.test",
      color: "#0B5D55",
      notes: "primary",
      updatedAt: "2024-05-01T10:00:00.000Z",
    };
    const group = migrateBank(bank);
    expect(group.id).toBe("b1");
    expect(group.name).toBe("Acme Bank");
    expect(group.notes).toBe("primary");
    expect(group.createdAt).toBe(bank.updatedAt);
  });

  it("migrates a login credential into a login item", () => {
    const cred: LegacyCredential = {
      id: "c1",
      bankId: "b1",
      label: "Net banking",
      username: "user123",
      secret: "s3cret",
      website: "acme.test",
      notes: "n",
      updatedAt: "2024-05-01T10:00:00.000Z",
    };
    const item = migrateCredential(cred);
    expect(item.type).toBe("login");
    expect(item.groupId).toBe("b1");
    expect(item.fields).toContainEqual({ key: "Username", value: "user123", secret: false });
    expect(item.fields).toContainEqual({ key: "Password", value: "s3cret", secret: true });
  });

  it("classifies a numeric PIN credential as a pin item", () => {
    const cred: LegacyCredential = {
      id: "c2",
      bankId: "b1",
      label: "ATM PIN",
      username: "",
      secret: "1234",
      website: "",
      notes: "",
      updatedAt: "2024-05-01T10:00:00.000Z",
    };
    const item = migrateCredential(cred);
    expect(item.type).toBe("pin");
    expect(item.fields).toContainEqual({ key: "PIN", value: "1234", secret: true });
  });
});
