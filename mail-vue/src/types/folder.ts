import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import type { folderListRow } from "@entity/row/folder";

export type FolderRow = SelectResultFields<typeof folderListRow>;
