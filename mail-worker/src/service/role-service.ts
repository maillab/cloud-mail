import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { RunnableQuery } from 'drizzle-orm/runnable-query';
import { roleOptionRow, roleSendRow } from '../entity/row/role';
import type { RoleVo } from '../entity/vo/role';
import type { Role } from '../entity/role';
import type { RoleAddDto, RoleSetDto, RoleIdDto } from '../entity/dto/role';
import type { ServiceContext } from '../hono/context';
import type { BatchItem } from 'drizzle-orm/batch';
import role from '../entity/role';
import orm from '../entity/orm';
import { getTableColumns, eq, asc, inArray, and, exists, or, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import rolePerm from '../entity/role-perm';
import regKey from '../entity/reg-key';
import perm from '../entity/perm';
import { permConst, roleConst } from '../const/entity-const';
import user from '../entity/user';
import verifyUtils from '../utils/verify-utils';
import { t } from '../i18n/i18n.js';
import emailUtils from '../utils/email-utils';

// 角色和权限配置。

// 检查文件夹配额范围。
function validateFolderCount(count?: number): void {
	if (count !== undefined && (!Number.isSafeInteger(count) || count < 0 || count > 99999)) {
		throw new BizError(t('invalidFolderCount'));
	}
}

const roleService = {

	// 新增角色及权限。
	async add(c: ServiceContext, params: RoleAddDto, userId: number): Promise<void> {
		validateFolderCount(params.folderCount);

		const { name, permIds, banEmail, availDomain } = params;

		if (!name) {
			throw new BizError(t('emptyRoleName'));
		}

		let roleRow = await orm(c).select().from(role).where(eq(role.name, name)).get();

		const notEmailIndex = banEmail.findIndex(item => (!verifyUtils.isEmail(item) && !verifyUtils.isDomain(item)) && item !== "*");

		if (notEmailIndex > -1) {
			throw new BizError(t('notEmail'));
		}

		roleRow = await orm(c).insert(role).values({...params, banEmail: banEmail.join(','), availDomain: availDomain.join(','), userId}).returning().get();

		if (permIds.length === 0) {
			return;
		}

		const rolePermList = permIds.map(permId => ({ permId, roleId: roleRow.roleId }));

		await orm(c).insert(rolePerm).values(rolePermList).run();


	},

	// 列出角色及权限。
	async roleList(c: ServiceContext): Promise<RoleVo[]> {

		const roleList = await orm(c).select().from(role).orderBy(asc(role.sort)).all();
		const permList = await orm(c).select({ permId: perm.permId, roleId: rolePerm.roleId }).from(rolePerm)
			.innerJoin(perm, eq(perm.permId, rolePerm.permId))
			.where(eq(perm.type, permConst.type.BUTTON)).all();

		return roleList.map(role => ({
			...role,
			banEmail: role.banEmail.split(',').filter(Boolean),
			availDomain: (role.availDomain ?? '').split(',').filter(Boolean),
			permIds: permList.filter(perm => perm.roleId === role.roleId).map(perm => perm.permId)
		}));
	},

	// 替换角色信息和权限。
	async setRole(c: ServiceContext, params: RoleSetDto): Promise<void> {
		validateFolderCount(params.folderCount);

		const { name, permIds, roleId, banEmail, availDomain, isDefault, ...fields } = params;
		if (!name) {
			throw new BizError(t('emptyRoleName'));
		}
		if (banEmail.some(item => item !== '*' && !verifyUtils.isEmail(item) && !verifyUtils.isDomain(item))) {
			throw new BizError(t('notEmail'));
		}

		const db = orm(c);
		const target = eq(role.roleId, roleId);
		const roleExists = exists(db.select({ id: role.roleId }).from(role).where(target));
		const statements: [RunnableQuery<{ id: number }[], 'sqlite'>, ...BatchItem<"sqlite">[]] = [
			db.update(role).set({
				...fields, name, banEmail: banEmail.join(','), availDomain: availDomain.join(',')
			}).where(target).returning({ id: role.roleId }),
			db.delete(rolePerm).where(and(eq(rolePerm.roleId, roleId), roleExists))
		];

		// 权限列表只绑定一个 JSON 参数。角色已被删除时，不写入孤立权限。
		if (permIds.length) {
			const permissions = sql`SELECT NULL, ${roleId}, value FROM json_each(${JSON.stringify(permIds)}) WHERE ${roleExists}`;
			statements.push(db.insert(rolePerm).select(permissions));
		}

		const [updated] = await db.batch(statements);
		if (!updated.length) {
			throw new BizError(t('roleNotExist'));
		}
	},

	// 删除角色并迁移关联用户。
	async delete(c: ServiceContext, { roleId }: RoleIdDto): Promise<void> {
		const db = orm(c);
		const target = eq(role.roleId, roleId);
		const defaultRole = db.select({ id: role.roleId }).from(role)
			.where(eq(role.isDefault, roleConst.isDefault.OPEN)).limit(1);

		// 在批次内检查目标和默认角色。任一条件不满足，跳过所有写入。
		const removable = and(target, eq(role.isDefault, roleConst.isDefault.CLOSE), exists(defaultRole));
		const canDelete = exists(db.select({ id: role.roleId }).from(role).where(removable));
		const results = await db.batch([
			db.select({ isDefault: role.isDefault }).from(role).where(target),
			db.update(user).set({ type: sql`${defaultRole}` }).where(and(eq(user.type, roleId), canDelete)),
			db.delete(regKey).where(and(eq(regKey.roleId, roleId), canDelete)),
			db.delete(rolePerm).where(and(eq(rolePerm.roleId, roleId), canDelete)),
			db.delete(role).where(removable).returning({ id: role.roleId })
		]);

		const [current] = results[0];
		if (!current) {
			throw new BizError(t('notExist'));
		}
		if (current.isDefault) {
			throw new BizError(t('delDefRole'));
		}
		if (!results[4].length) {
			throw new BizError(t('roleNotExist'));
		}
	},

	// 列出可选角色。
	roleSelectUse(c: ServiceContext): Promise<InferRow<typeof roleOptionRow>[]> {
		return orm(c).select(roleOptionRow).from(role).orderBy(asc(role.sort)).all();
	},

	// 查询默认角色。
	async selectDefaultRole(c: ServiceContext): Promise<Role | undefined> {
		return await orm(c).select().from(role).where(eq(role.isDefault, roleConst.isDefault.OPEN)).get();
	},

	// 切换默认角色。
	async setDefault(c: ServiceContext, { roleId }: RoleIdDto): Promise<void> {
		const db = orm(c);
		const target = eq(role.roleId, roleId);
		const { OPEN, CLOSE } = roleConst.isDefault;

		// 只更新原默认角色和目标角色。目标不存在时保留原默认角色。
		const updated = await db.update(role).set({
			isDefault: sql`CASE WHEN ${target} THEN ${OPEN} ELSE ${CLOSE} END`
		}).where(and(
			or(target, eq(role.isDefault, OPEN)),
			exists(db.select({ id: role.roleId }).from(role).where(target))
		)).returning({ id: role.roleId });

		if (!updated.length) {
			throw new BizError(t('roleNotExist'));
		}
	},

	// 按 ID 查询角色。
	selectById(c: ServiceContext, roleId: number): Promise<Role | undefined> {
		return orm(c).select().from(role).where(eq(role.roleId, roleId)).get();
	},

	// 构建具有指定权限的角色查询。
	rolesWithPermissionQuery(db: ReturnType<typeof orm>, types: number[], permKey: string): RunnableQuery<InferRow<typeof roleSendRow>[], 'sqlite'> {
		return db.select(roleSendRow).from(perm)
			.innerJoin(rolePerm, eq(perm.permId, rolePerm.permId))
			.innerJoin(role, eq(role.roleId, rolePerm.roleId))
			.where(and(eq(perm.permKey, permKey), inArray(role.roleId, types)));
	},

	// 按权限和发件类型查询角色。
	selectByIdsAndSendType(c: ServiceContext, permKey: string, sendType: string): Promise<RoleIdDto[]> {
		return orm(c).select({ roleId: role.roleId }).from(perm)
			.innerJoin(rolePerm, eq(perm.permId, rolePerm.permId))
			.innerJoin(role, eq(role.roleId, rolePerm.roleId))
			.where(and(eq(perm.permKey, permKey), eq(role.sendType, sendType))).all();
	},

	// 查询用户角色。
	selectByUserId(c: ServiceContext, userId: number): Promise<Role | undefined> {
		return orm(c).select(getTableColumns(role)).from(user).innerJoin(role, eq(role.roleId, user.type)).where(eq(user.userId, userId)).get();
	},

	// 检查域名是否可用。
	hasAvailDomainPerm(availDomain: string | null, email: string): boolean {

		const domains = (availDomain ?? '').split(',').filter(item => item !== '');

		if (domains.length === 0) {
			return true
		}

		const availIndex = domains.findIndex(item => {
			const domain = emailUtils.getDomain(email.toLowerCase());
			const availDomainItem = item.toLowerCase();
			return domain === availDomainItem
		})

		return availIndex > -1
	},

	// 按名称查询角色。
	selectByName(c: ServiceContext, roleName: string): Promise<Role | undefined> {
		return orm(c).select().from(role).where(eq(role.name, roleName)).get();
	},

	// 批量查询用户角色。
	selectByUserIds(c: ServiceContext, userIds: number[]): Role[] | Promise<Role[]> {

		if (!userIds || userIds.length === 0) {
			return [];
		}

		return orm(c).select({ ...getTableColumns(role), userId: user.userId }).from(user).innerJoin(role, eq(role.roleId, user.type)).where(inArray(user.userId, userIds)).all();

	},

	// 检查发件地址或域名是否被禁用。
	isBanEmail(banEmail: string, fromEmail: string): boolean {

		const rules = banEmail.split(',').filter(item => item !== '');

		if (rules.includes('*')) {
			return true;
		}

		for (const item of rules) {

			if (verifyUtils.isDomain(item)) {

				const banDomain = item.toLowerCase();
				const receiveDomain = emailUtils.getDomain(fromEmail.toLowerCase());

				if (banDomain === receiveDomain) {
					return true;
				}

			} else {

				if (item.toLowerCase() === fromEmail.toLowerCase()) {

					return true;

				}

			}

		}

		return false;
	}
};

export default roleService;
