import { db } from '../hono/context';
import type { PermVo } from '../entity/vo/role';
import type { BatchItem } from 'drizzle-orm/batch';
import perm from '../entity/perm';
import { eq, ne, and, asc } from 'drizzle-orm';
import rolePerm from '../entity/role-perm';
import user from '../entity/user';
import role from '../entity/role';
import { permConst } from '../const/entity-const';
import { t } from '../i18n/i18n'

// 权限查询。

const permService = {
	// 构建权限树。
	async tree(): Promise<PermVo[]> {
		const pList = await db().select().from(perm).where(eq(perm.pid, 0)).orderBy(asc(perm.sort)).all();
		const cList = await db().select().from(perm).where(ne(perm.pid, 0)).orderBy(asc(perm.sort)).all();

		cList.forEach(cItem => {
			cItem.name = t('perms.' + cItem.name)
		})

		return pList.map(parent => ({
			...parent,
			name: t('perms.' + parent.name),
			children: cList.filter(item => item.pid === parent.permId)
		}));
	},

	// 构建用户权限键查询。
	userPermKeysQuery(userId: number): BatchItem<'sqlite'> & { all(): Promise<{ permKey: string | null }[]> } {
		return db().select({permKey: perm.permKey}).from(user)
			.leftJoin(role, eq(role.roleId,user.type))
			.rightJoin(rolePerm, eq(rolePerm.roleId,role.roleId))
			.leftJoin(perm, eq(rolePerm.permId,perm.permId))
			.where(and(eq(user.userId,userId),eq(perm.type,permConst.type.BUTTON)));
	},

	// 列出用户权限键。
	async userPermKeys(userId: number): Promise<string[]> {
		const userPerms = await this.userPermKeysQuery(userId).all();
		return userPerms.map(perm => perm.permKey).filter(key => key != null);
	}
}

export default permService
