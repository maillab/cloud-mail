import type { ServiceContext } from '../hono/context';
import { drizzle } from 'drizzle-orm/d1';

export default function orm(c: ServiceContext) {
	return drizzle(c.env.db,{logger: c.env.orm_log})
}
