import Dexie from "dexie";
import { useUserStore } from "@/store/user";
import { watch, shallowRef, type ShallowRef } from "vue";

const userStore = useUserStore();
const db: ShallowRef<Dexie | null> = shallowRef(null);

function createDB() {
  const email = userStore.user.email;
  if (!email) return;
  const instance = new Dexie(email);
  instance.version(1).stores({ draft: "++draftId,createTime", att: "draftId" });
  db.value = instance;
}

createDB();
watch(() => userStore.user.email, createDB);

export default db;
