import type { input } from "zod";
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import type { userListDto } from "@entity/dto/user";
import type { regKeyUserRow } from "@entity/row/user";

export type UserQuery = input<typeof userListDto>;
export type RegHistory = SelectResultFields<typeof regKeyUserRow>;
