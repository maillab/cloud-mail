import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import scopeService from '../service/scope-service';

// A relationship belongs to the two CRM records it connects, not just to the
// person who happened to create the link. A link is visible only when both its
// person and organization are visible in the caller's access scope.
async function relationshipScope(c, userId) {
	const scope = await scopeService.resolveScope(c, userId);
	if (scope === 'company') return { clause: '', params: [] };
	const contact = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assignee_id', table: 'c',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});
	const organization = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assigned_to', table: 'o',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});
	return {
		clause: `EXISTS (SELECT 1 FROM crm_contacts c WHERE c.id = r.contact_id AND c.is_del = 0 AND ${contact.clause})
			AND EXISTS (SELECT 1 FROM crm_organizations o WHERE o.id = r.organization_id AND o.is_del = 0 AND ${organization.clause})`,
		params: [...contact.params, ...organization.params]
	};
}

async function canAccessRelationshipTargets(c, userId, contactId, organizationId) {
	const scope = await scopeService.resolveScope(c, userId);
	const contact = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assignee_id', table: 'c',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});
	const organization = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assigned_to', table: 'o',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});
	const row = await c.env.db.prepare(`
		SELECT 1 FROM crm_contacts c CROSS JOIN crm_organizations o
		WHERE c.id = ? AND c.is_del = 0 AND o.id = ? AND o.is_del = 0
		${contact.clause ? `AND ${contact.clause}` : ''}
		${organization.clause ? `AND ${organization.clause}` : ''}
	`).bind(contactId, organizationId, ...contact.params, ...organization.params).first();
	return !!row;
}

app.get('/crm/contact-organizations', async (c) => {
	const userId = userContext.getUserId(c);
	const { contact_id, organization_id } = c.req.query();

	const filter = await relationshipScope(c, userId);
	const conditions = ['r.is_del = 0'];
	const params = [...filter.params];
	if (filter.clause) conditions.push(filter.clause);

	if (contact_id) {
		conditions.push('r.contact_id = ?');
		params.push(contact_id);
	}
	if (organization_id) {
		conditions.push('r.organization_id = ?');
		params.push(organization_id);
	}

	const sql = `SELECT r.*,
			c.name AS contact_name,
			o.name AS organization_name
		FROM crm_contact_organizations r
		LEFT JOIN crm_contacts c ON c.id = r.contact_id
		LEFT JOIN crm_organizations o ON o.id = r.organization_id
		WHERE ${conditions.join(' AND ')}
		ORDER BY r.update_time DESC`;

	const { results } = await c.env.db.prepare(sql).bind(...params).all();

	return c.json(result.ok(results));
});

app.post('/crm/contact-organizations', async (c) => {
	const userId = userContext.getUserId(c);
	const body = await c.req.json();
	const { contact_id, organization_id, role, is_primary } = body;
	if (!(await canAccessRelationshipTargets(c, userId, contact_id, organization_id))) {
		return c.json(result.fail('Contact or organization not found', 404), 404);
	}

	// "Primary" is a useful promise in the interface only when it is
	// deterministic.  Keep one primary organization per person: choosing a new
	// primary organization promotes it and clears the old one in the same D1
	// batch, rather than leaving two records both labelled primary.
	const setPrimary = Number(is_primary) === 1;
	const insert = c.env.db.prepare(
		`INSERT INTO crm_contact_organizations (user_id, contact_id, organization_id, role, is_primary, update_time) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, contact_id, organization_id, role ?? '', setPrimary ? 1 : 0);
	const statements = setPrimary
		? [
			c.env.db.prepare(`UPDATE crm_contact_organizations SET is_primary = 0, update_time = CURRENT_TIMESTAMP WHERE contact_id = ? AND is_del = 0`).bind(contact_id),
			insert
		]
		: [insert];
	const results = await c.env.db.batch(statements);
	const meta = results[results.length - 1]?.meta;

	return c.json(result.ok({ id: meta.last_row_id }));
});

app.put('/crm/contact-organizations/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');
	const body = await c.req.json();
	const { contact_id, organization_id, role, is_primary } = body;

	const filter = await relationshipScope(c, userId);
	let existsSql = `SELECT r.id, r.contact_id, r.organization_id FROM crm_contact_organizations r WHERE r.id = ? AND r.is_del = 0`;
	if (filter.clause) existsSql += ` AND ${filter.clause}`;
	const existing = await c.env.db.prepare(existsSql).bind(id, ...filter.params).first();
	if (!existing) return c.json(result.fail('Relationship not found', 404), 404);
	if ((contact_id !== undefined || organization_id !== undefined)
		&& !(await canAccessRelationshipTargets(c, userId, contact_id ?? existing.contact_id, organization_id ?? existing.organization_id))) {
		return c.json(result.fail('Contact or organization not found', 404), 404);
	}

	const nextContactId = contact_id ?? existing.contact_id;
	const promotePrimary = is_primary !== undefined && Number(is_primary) === 1;
	const update = c.env.db.prepare(
		`UPDATE crm_contact_organizations SET contact_id = COALESCE(?, contact_id), organization_id = COALESCE(?, organization_id), role = COALESCE(?, role), is_primary = COALESCE(?, is_primary), update_time = CURRENT_TIMESTAMP WHERE id = ? AND is_del = 0`
	).bind(contact_id ?? null, organization_id ?? null, role ?? null, is_primary ?? null, id);
	await c.env.db.batch(promotePrimary
		? [
			c.env.db.prepare(`UPDATE crm_contact_organizations SET is_primary = 0, update_time = CURRENT_TIMESTAMP WHERE contact_id = ? AND is_del = 0 AND id != ?`).bind(nextContactId, id),
			update
		]
		: [update]);

	return c.json(result.ok());
});

app.delete('/crm/contact-organizations/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');

	const filter = await relationshipScope(c, userId);
	let sql = `UPDATE crm_contact_organizations AS r SET is_del = 1 WHERE id = ? AND r.is_del = 0`;
	if (filter.clause) sql += ` AND ${filter.clause}`;
	const changed = await c.env.db.prepare(sql).bind(id, ...filter.params).run();
	if (!changed.meta?.changes) return c.json(result.fail('Relationship not found', 404), 404);

	return c.json(result.ok());
});
