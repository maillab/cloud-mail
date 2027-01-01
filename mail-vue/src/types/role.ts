import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import type { RoleAddDto } from "@entity/dto/role";
import type { roleOptionRow } from "@entity/row/role";

export type RoleOption = SelectResultFields<typeof roleOptionRow>;

// 权限在提交时从树组件读取，角色 key 由后端补默认值。
export type RoleForm = Omit<RoleAddDto, "key" | "permIds">;
