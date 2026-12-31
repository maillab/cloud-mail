import type { Draft, MailForm } from "@/types/email";
import Dexie, { type Table } from "dexie";
import { useUserStore } from "@/store/user";
import { watch, shallowRef, type ShallowRef } from "vue";

const userStore = useUserStore();
type MailDB = Dexie & {
  draft: Table<Draft, number, Omit<Draft, "draftId">>;
  att: Table<{ draftId: number; attachments: MailForm["attachments"] }, number>;
};
const db: ShallowRef<MailDB | null> = shallowRef(null);

function createDB() {
  const email = userStore.user?.email;
  if (!email) {
    db.value = null;
    return;
  }
  const instance = new Dexie(email) as MailDB;
  instance.version(1).stores({ draft: "++draftId,createTime", att: "draftId" });
  db.value = instance;
}

createDB();
watch(() => userStore.user?.email, createDB);

export default db;
