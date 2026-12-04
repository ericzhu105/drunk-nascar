// POST /api/run: a signed token for a school run that's starting. See _lib/leaderboard.js.
import { vercel } from './_lib/leaderboard.js';

export default vercel('/api/run');
