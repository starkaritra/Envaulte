import Dexie, { type Table } from "dexie";
import type { DbGroupRecord, DbItemRecord, DbSetting } from "../types";

// Physical table names are intentionally preserved from v1 (`banks`,
// `credentials`) and the database name is unchanged so existing vaults open
// with no data loss. The records they hold are now generalized groups/items.
class EnvaulteDatabase extends Dexie {
  settings!: Table<DbSetting, string>;
  groups!: Table<DbGroupRecord, string>;
  items!: Table<DbItemRecord, string>;

  constructor() {
    super("bank-vault-db");

    this.version(1).stores({
      settings: "id",
      banks: "id, updatedAt",
      credentials: "id, bankId, updatedAt",
    });

    // Map friendly property names onto the original physical table names.
    this.groups = this.table("banks");
    this.items = this.table("credentials");
  }
}

export const db = new EnvaulteDatabase();
