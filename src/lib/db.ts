import Dexie, { type Table } from "dexie";
import type { DbBankRecord, DbCredentialRecord, DbSetting } from "../types";

class BankVaultDatabase extends Dexie {
  settings!: Table<DbSetting, string>;
  banks!: Table<DbBankRecord, string>;
  credentials!: Table<DbCredentialRecord, string>;

  constructor() {
    super("bank-vault-db");

    this.version(1).stores({
      settings: "id",
      banks: "id, updatedAt",
      credentials: "id, bankId, updatedAt",
    });
  }
}

export const db = new BankVaultDatabase();
